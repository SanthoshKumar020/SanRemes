import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  FREE_MCP_TOOLS,
  applyCompanyConnectionRead,
  companyConnections,
  connectFreeMcpTool,
  freeMcpConnected,
  freeMcpTool,
  readCompanyConnections,
  type FreeMcpServer,
} from "./free-mcp";

const github = freeMcpTool("github")!;
const server = (extra: Partial<FreeMcpServer> = {}): FreeMcpServer => ({
  name: "github", type: "http", url: github.url, enabled: true, auth: "signed-in", ...extra,
});

describe("free MCP catalog", () => {
  it("matches the curated free-MCP list and never offers gated Figma", () => {
    const catalog = JSON.parse(readFileSync(new URL("../../server/free-mcp-servers.json", import.meta.url), "utf8")) as {
      servers: Array<{ id: string; url?: string; gated: boolean }>;
    };
    for (const tool of FREE_MCP_TOOLS) {
      const entry = catalog.servers.find((candidate) => candidate.id === tool.serverName);
      expect(entry, tool.slug).toBeDefined();
      expect(entry!.url).toBe(tool.url);
      expect(entry!.gated).toBe(false);
    }
    expect(freeMcpTool("figma")).toBeUndefined();
    expect(freeMcpTool("stripe")).toBeUndefined();
    expect(freeMcpTool("vercel")).toBeUndefined();
  });

  it("marks only the plain sign-in tools unlimited", () => {
    expect(FREE_MCP_TOOLS.filter((tool) => !tool.limited).map((tool) => tool.slug)).toEqual(["github", "notion"]);
    expect(freeMcpTool("googlesheets")!.limited).toBe(true);
    expect(freeMcpTool("slack")!.limited).toBe(true);
  });
});

describe("freeMcpConnected", () => {
  it("counts an enabled server at the official endpoint, any local name, slash or not", () => {
    expect(freeMcpConnected(github, [server()])).toBe(true);
    expect(freeMcpConnected(github, [server({ name: "work", url: "https://api.githubcopilot.com/mcp" })])).toBe(true);
    expect(freeMcpConnected(github, [server({ auth: undefined, headerKeys: ["Authorization"] })])).toBe(true);
  });

  it("does not count a switched-off, signed-out, bot-owned or look-alike server", () => {
    expect(freeMcpConnected(github, [server({ enabled: false })])).toBe(false);
    expect(freeMcpConnected(github, [server({ auth: "needs-sign-in" })])).toBe(false);
    expect(freeMcpConnected(github, [server({ bot: "b1" })])).toBe(false);
    expect(freeMcpConnected(github, [server({ url: "https://api.githubcopilot.com.evil.test/mcp/" })])).toBe(false);
    expect(freeMcpConnected(github, [server({ url: `${github.url}?key=secret` })])).toBe(false);
    expect(freeMcpConnected(github, [server({ type: "sse" })])).toBe(false);
    expect(freeMcpConnected(github, [])).toBe(false);
  });
});

describe("companyConnections", () => {
  const tools = [{ slug: "github" }, { slug: "notion" }, { slug: "stripe" }];

  it("merges both inventories: either route reads Connected", () => {
    expect(companyConnections(tools, {}, [server()])).toEqual({ github: true, notion: false, stripe: false });
    expect(companyConnections(tools, { stripe: { connected: true } }, [])).toEqual({ github: false, notion: false, stripe: true });
  });

  it("uses the Apps account rule, not the bare flag", () => {
    const expired = { connected: true, accounts: [{ id: "a", status: "EXPIRED" }] };
    const active = { connected: false, accounts: [{ id: "a", status: "ACTIVE" }] };
    expect(companyConnections(tools, { stripe: expired, notion: active }, [])).toEqual({ github: false, notion: true, stripe: false });
  });
});

describe("readCompanyConnections", () => {
  const tools = [{ slug: "github" }, { slug: "stripe" }];
  const apps = (services: Record<string, { connected: boolean }>, authoritative = true) =>
    async () => ({ services, authoritative });

  it("reads both inventories as one complete map", async () => {
    const read = await readCompanyConnections(tools, apps({ stripe: { connected: true } }), async () => [server()]);
    expect(read).toEqual({ connected: { github: true, stripe: true }, complete: true });
  });

  it("keeps a free-MCP positive when the Apps inventory cannot be read, as a partial read", async () => {
    const read = await readCompanyConnections(tools, apps({}, false), async () => [server()]);
    expect(read).toEqual({ connected: { github: true, stripe: false }, complete: false });
    expect(applyCompanyConnectionRead({ github: false, stripe: true }, read!)).toEqual({ github: true, stripe: true });
  });

  it("keeps an Apps positive when the MCP list cannot be read, as a partial read", async () => {
    const read = await readCompanyConnections(tools, apps({ stripe: { connected: true } }), async () => { throw new Error("down"); });
    expect(read).toEqual({ connected: { github: false, stripe: true }, complete: false });
    expect(applyCompanyConnectionRead({ github: true, stripe: false }, read!)).toEqual({ github: true, stripe: true });
  });

  it("is null when neither inventory can be read, and a complete read may disconnect", async () => {
    expect(await readCompanyConnections(tools, apps({}, false), async () => { throw new Error("down"); })).toBeNull();
    expect(applyCompanyConnectionRead({ github: true }, { connected: { github: false }, complete: true })).toEqual({ github: false });
  });
});

describe("connectFreeMcpTool", () => {
  function fakeApi(servers: FreeMcpServer[], signIn: "succeeded" | "failed" = "succeeded") {
    const calls: Array<[string, { method?: string; body?: string } | undefined]> = [];
    const api = vi.fn(async (path: string, init?: { method?: string; body?: string }) => {
      calls.push([path, init]);
      if (path === "/api/mcp/servers" && !init?.method) return { servers };
      if (path === "/api/mcp/servers" && init?.method === "POST") {
        const body = JSON.parse(init.body!);
        servers = [...servers, { name: body.name, type: body.type, url: body.url, enabled: false }];
        return { servers };
      }
      if (path.endsWith("/sign-in") && init?.method === "POST") {
        return { auth: { phase: "waiting", flowId: "flow-1", authorizationUrl: "https://github.com/login/oauth/authorize" } };
      }
      if (path.includes("/sign-in/flow-1")) {
        return { auth: { phase: signIn, flowId: "flow-1", authorizationUrl: null, message: signIn === "failed" ? "denied" : undefined } };
      }
      if (path.endsWith("/test")) return { ok: true, tools: [] };
      if (init?.method === "PATCH") return { servers };
      throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
    });
    return { api, calls };
  }

  it("adds the official server switched off, signs in, tests, then switches it on", async () => {
    const { api, calls } = fakeApi([]);
    const open = vi.fn(async () => true);
    await connectFreeMcpTool("github", { api, open });
    expect(open).toHaveBeenCalledWith("https://github.com/login/oauth/authorize");
    expect(calls.map(([path, init]) => `${init?.method ?? "GET"} ${path}`)).toEqual([
      "GET /api/mcp/servers",
      "POST /api/mcp/servers",
      "POST /api/mcp/servers/github/sign-in",
      "GET /api/mcp/servers/github/sign-in/flow-1",
      "POST /api/mcp/servers/github/test",
      "PATCH /api/mcp/servers/github",
    ]);
    expect(JSON.parse(calls[1]![1]!.body!)).toEqual({ name: "github", type: "http", url: github.url, enabled: false });
    expect(JSON.parse(calls.at(-1)![1]!.body!)).toEqual({ enabled: true });
  });

  it("leaves an already-connected server exactly as it is", async () => {
    const { api, calls } = fakeApi([server()]);
    await connectFreeMcpTool("github", { api, open: vi.fn() });
    expect(calls).toHaveLength(1);
  });

  it("signs in an existing switched-off server under its own name", async () => {
    const { api, calls } = fakeApi([server({ name: "work", enabled: false, auth: "needs-sign-in" })]);
    await connectFreeMcpTool("github", { api, open: vi.fn(async () => true) });
    expect(calls.map(([path]) => path)).toContain("/api/mcp/servers/work/sign-in");
    expect(calls.map(([path]) => path)).not.toContain("/api/mcp/servers/github/sign-in");
  });

  it("throws and never switches the server on when sign-in fails", async () => {
    const { api, calls } = fakeApi([], "failed");
    await expect(connectFreeMcpTool("github", { api, open: vi.fn(async () => true) })).rejects.toThrow("denied");
    expect(calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("refuses a tool with no free route", async () => {
    await expect(connectFreeMcpTool("stripe", { api: vi.fn(), open: vi.fn() })).rejects.toThrow("no free connection");
  });
});
