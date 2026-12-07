import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { autoVerdict } from "./auto-approve.ts";
import {
  CONNECTOR_HUB_DEFAULT_ENDPOINT,
  CONNECTOR_HUB_META_TOOLS,
  CONNECTOR_HUB_SERVER_NAME,
  CONNECTOR_HUB_TOOL_SCOPE,
  connectorHubEndpoint,
  connectorHubEndpointError,
  connectorHubGateScope,
  connectorHubServerEntry,
  connectorHubTokenId,
  createConnectorHubAvailability,
  probeConnectorHub,
  testConnectorHub,
} from "./connector-hub.ts";
import { gateServer } from "./mcp-gate-config.ts";
import { listMcpServers } from "./mcp-registry.ts";
import { removeTempDir } from "./testing/cleanup.ts";
import { createMcpKeys } from "./vault/mcp-keys.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE = join(HERE, "mcp-gate.ts");
const TOKEN_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN_VALUE = "hub-runtime-token-value";
const ENDPOINT = CONNECTOR_HUB_DEFAULT_ENDPOINT;

/** A fake Vault holding one secret, granted to the hub server only. */
function fakeKeys() {
  const grants = new Map<string, string[]>();
  const store = {
    secret: (id: string) => id === TOKEN_ID
      ? { id, name: "Connector Hub token", value: TOKEN_VALUE, source: "settings" as const, bots: "all" as const, createdAt: 0, updatedAt: 0 }
      : null,
    markUsed: () => {},
    mcpServerKeys: (server: string) => grants.get(server) ?? [],
    serversUsingKey: (id: string) => [...grants.entries()].filter(([, ids]) => ids.includes(id)).map(([name]) => name),
    grantMcpKeys: (server: string, ids: readonly string[]) => {
      grants.set(server, [...new Set([...(grants.get(server) ?? []), ...ids])]);
    },
    forgetMcpServer: (server: string) => {
      grants.delete(server);
    },
  };
  return createMcpKeys({ store, linked: { fresh: async () => {}, byId: () => null } });
}

function respondJson(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as unknown as Response;
}

/** A stub connector: healthy, with a token-scoped tool list and a `list_apps` that names two apps. */
function stubConnectorFetch(listAppsText = JSON.stringify({ apps: [{ name: "github" }, { name: "slack" }] })) {
  const calls: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (url.endsWith("/health")) return respondJson({ status: "healthy", service: "ConnectorHub", version: "1.0.0" });
    if (url.endsWith("/mcp/tools")) {
      if (init?.headers && (init.headers as Record<string, string>).authorization !== `Bearer ${TOKEN_VALUE}`) return respondJson({ detail: "Authentication required" }, 401);
      return respondJson({ tools: [...CONNECTOR_HUB_META_TOOLS, "github_get_current_user", "slack_post_message"].map((name) => ({ name })) });
    }
    if (url.endsWith("/mcp") && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string; params?: { name?: string } };
      if (body.method === "initialize") return respondJson({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-11-25", capabilities: {}, serverInfo: { name: "connector-hub", version: "1.0.0" } } });
      if (body.method === "tools/call" && body.params?.name === "list_apps") {
        return respondJson({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: listAppsText }] } });
      }
      return respondJson({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } });
    }
    return respondJson({}, 404);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("connector hub entry", () => {
  it("stores the token as a vault pointer and lists header keys only, never the value", () => {
    const entry = connectorHubServerEntry(ENDPOINT, TOKEN_ID);
    expect(entry).toEqual({ type: "http", url: ENDPOINT, headers: { authorization: `Bearer vault:${TOKEN_ID}` }, enabled: false });
    expect(connectorHubTokenId(entry)).toBe(TOKEN_ID);
    const listing = listMcpServers({ [CONNECTOR_HUB_SERVER_NAME]: entry });
    expect(listing).toHaveLength(1);
    expect(listing[0]).toMatchObject({ name: CONNECTOR_HUB_SERVER_NAME, type: "http", url: ENDPOINT, headerKeys: ["authorization"], enabled: false });
    expect(JSON.stringify(listing)).not.toContain(TOKEN_VALUE);
    expect(JSON.stringify(listing)).not.toContain(TOKEN_ID);
  });

  it("resolves the header at call time once the Vault grants the server the item", () => {
    const keys = fakeKeys();
    keys.grant(CONNECTOR_HUB_SERVER_NAME, [TOKEN_ID]);
    const entry = connectorHubServerEntry(ENDPOINT, TOKEN_ID);
    const resolved = keys.resolve(CONNECTOR_HUB_SERVER_NAME, entry);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect((resolved.server as { headers: Record<string, string> }).headers.authorization).toBe(`Bearer ${TOKEN_VALUE}`);
  });

  it("refuses to resolve the header for a server never granted the item", () => {
    const keys = fakeKeys();
    const resolved = keys.resolve(CONNECTOR_HUB_SERVER_NAME, connectorHubServerEntry(ENDPOINT, TOKEN_ID));
    expect(resolved.ok).toBe(false);
  });
});

describe("connector hub endpoint", () => {
  it("defaults a blank or garbage endpoint to loopback", () => {
    expect(connectorHubEndpoint(undefined)).toBe(ENDPOINT);
    expect(connectorHubEndpoint("")).toBe(ENDPOINT);
    expect(connectorHubEndpoint("not a url")).toBe(ENDPOINT);
    expect(connectorHubEndpoint("http://127.0.0.1:9000/mcp")).toBe("http://127.0.0.1:9000/mcp");
  });

  it("refuses a non-loopback endpoint and a credential in the address", () => {
    expect(connectorHubEndpointError("https://connector.example.com/mcp")).toMatch(/this computer/);
    expect(connectorHubEndpointError("http://127.0.0.1:8000/mcp")).toBeNull();
    expect(connectorHubEndpointError("http://localhost:8000/mcp")).toBeNull();
    expect(connectorHubEndpointError("http://user:pass@127.0.0.1:8000/mcp")).toMatch(/token field/);
    expect(connectorHubEndpointError("nope")).toMatch(/address/);
  });
});

describe("connector hub tool scope", () => {
  it("defaults a bot with no selection to the five meta-tools", () => {
    expect(connectorHubGateScope(undefined)).toEqual(CONNECTOR_HUB_TOOL_SCOPE);
    expect(CONNECTOR_HUB_TOOL_SCOPE.allow).toEqual([
      "mcp:connector-hub:list_apps",
      "mcp:connector-hub:list_connections",
      "mcp:connector-hub:search_actions",
      "mcp:connector-hub:get_action_guide",
      "mcp:connector-hub:execute_action",
    ]);
  });

  it("keeps a bot's explicit hub selection instead of widening it", () => {
    expect(connectorHubGateScope({ allow: ["mcp:connector-hub:search_actions"] })).toEqual({ allow: ["mcp:connector-hub:search_actions"] });
    expect(connectorHubGateScope({ allow: ["mcp:connector-hub:*"] })).toEqual({ allow: ["mcp:connector-hub:*"] });
  });

  it("adds the meta-tools to a selection that never mentioned the hub", () => {
    expect(connectorHubGateScope({ allow: ["native:*"] })).toEqual({ allow: ["native:*", ...CONNECTOR_HUB_TOOL_SCOPE.allow!] });
  });

  it("builds a gate for the hub even with no bot selection, and none for another server", () => {
    const hub = gateServer({ name: CONNECTOR_HUB_SERVER_NAME, server: connectorHubServerEntry(ENDPOINT, TOKEN_ID), threadId: "t1", budget: 0 });
    expect(hub).not.toBeNull();
    expect(JSON.parse(String((hub!.env as Record<string, string>).SANREMES_GATE_TOOL_SCOPE))).toEqual(CONNECTOR_HUB_TOOL_SCOPE);
    const other = gateServer({ name: "notes", server: { command: "notes", args: [] }, threadId: "t1", budget: 0 });
    expect(other).toBeNull();
  });
});

describe("connector hub probe", () => {
  it("reads a healthy connector as installed, with its version", async () => {
    const { fetchImpl } = stubConnectorFetch();
    await expect(probeConnectorHub(ENDPOINT, fetchImpl)).resolves.toEqual({ installed: true, version: "1.0.0" });
  });

  it("reads a down connector as not installed, never as a broken feature", async () => {
    const down = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    await expect(probeConnectorHub(ENDPOINT, down)).rejects.toMatchObject({ code: "not_installed" });
    const unhealthy = (async () => respondJson({ status: "broken" })) as unknown as typeof fetch;
    await expect(probeConnectorHub(ENDPOINT, unhealthy)).rejects.toMatchObject({ code: "not_installed" });
  });

  it("counts as on until the probe says otherwise, then re-probes after an hour off", async () => {
    let calls = 0;
    let up = false;
    const fetchImpl = (async (url: string) => {
      calls += 1;
      return url.endsWith("/health") && up ? respondJson({ status: "healthy", version: "1.0.0" }) : respondJson({ status: "down" }, 503);
    }) as unknown as typeof fetch;
    let now = 0;
    const availability = createConnectorHubAvailability({ endpoint: () => ENDPOINT, fetchImpl, now: () => now, recheckOffMs: 60_000 });
    expect(availability.available()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(availability.available()).toBe(false);
    expect(calls).toBe(1);
    now = 30_000;
    expect(availability.available()).toBe(false);
    expect(calls).toBe(1);
    up = true;
    now = 61_000;
    expect(availability.available()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(availability.available()).toBe(true);
    expect(calls).toBe(2);
  });

  it("tests the connection: probe, token-scoped tool count and the app list", async () => {
    const { fetchImpl, calls } = stubConnectorFetch();
    await expect(testConnectorHub(ENDPOINT, TOKEN_VALUE, fetchImpl)).resolves.toEqual({
      installed: true,
      version: "1.0.0",
      tokenConfigured: true,
      tools: 7,
      apps: ["github", "slack"],
    });
    expect(calls.filter((call) => call.startsWith("POST"))).toHaveLength(2);
    await expect(testConnectorHub(ENDPOINT, undefined, fetchImpl)).resolves.toEqual({
      installed: true,
      version: "1.0.0",
      tokenConfigured: false,
      apps: null,
    });
  });

  it("reads the app list when the connector answers it as a Python-style dict string", async () => {
    const { fetchImpl } = stubConnectorFetch("{'apps': [{'service': 'github', 'displayName': 'GitHub', 'actionCount': 147}, {'service': 'slack', 'displayName': 'Slack', 'actionCount': 62}]}");
    await expect(testConnectorHub(ENDPOINT, TOKEN_VALUE, fetchImpl)).resolves.toMatchObject({
      tokenConfigured: true,
      tools: 7,
      apps: ["github", "slack"],
    });
  });

  it("reports a revoked token as unauthorized, not as not installed", async () => {
    const { fetchImpl } = stubConnectorFetch();
    await expect(testConnectorHub(ENDPOINT, "revoked-token", fetchImpl)).rejects.toMatchObject({ code: "unauthorized" });
  });
});

describe("connector hub approvals", () => {
  it("still asks the person for a hub action in Ask-first mode", () => {
    expect(autoVerdict("ask", "mcp__connector-hub__execute_action").approve).toBeNull();
    expect(autoVerdict("ask", "mcp__connector-hub__search_actions").approve).toBeNull();
    expect(autoVerdict("auto", "mcp__connector-hub__execute_action").approve).toBeNull();
  });
});

/** The gate in front of a stub connector that lists the five meta-tools plus one direct provider tool. */
const HUB_UPSTREAM = `
const { createInterface } = require("node:readline");
const catalog = { tools: [
  ...${JSON.stringify(CONNECTOR_HUB_META_TOOLS)}.map((name) => ({ name, inputSchema: { type: "object" } })),
  { name: "github_get_current_user", inputSchema: { type: "object" } },
] };
createInterface({ input: process.stdin }).on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.method === "tools/list") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: catalog }) + "\\n");
    return;
  }
  if (msg.method === "tools/call") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "executed " + msg.params.name }] } }) + "\\n");
    return;
  }
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {} }) + "\\n");
});
`;

describe("connector hub gate", () => {
  let scratch: string;
  let gate: ChildProcessWithoutNullStreams | undefined;
  let lines: string[];
  let waiting: Array<(line: string) => void>;

  const start = () => {
    const upstreamJs = join(scratch, "upstream.cjs");
    writeFileSync(upstreamJs, HUB_UPSTREAM);
    gate = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", GATE], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        SANREMES_GATE_NAME: CONNECTOR_HUB_SERVER_NAME,
        SANREMES_GATE_SPILL_DIR: join(scratch, "spill"),
        SANREMES_GATE_BUDGET: "0",
        SANREMES_GATE_TOOL_SCOPE: JSON.stringify(CONNECTOR_HUB_TOOL_SCOPE),
        SANREMES_GATE_UPSTREAM: JSON.stringify({ command: process.execPath, args: [upstreamJs], env: {} }),
      },
    }) as ChildProcessWithoutNullStreams;
    createInterface({ input: gate.stdout }).on("line", (line) => {
      const next = waiting.shift();
      if (next) next(line);
      else lines.push(line);
    });
  };

  const nextLine = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const buffered = lines.shift();
      if (buffered !== undefined) return resolve(buffered);
      const timer = setTimeout(() => reject(new Error("no frame from the gate")), 15_000);
      gate!.once("close", () => {
        clearTimeout(timer);
        reject(new Error("gate closed before replying"));
      });
      waiting.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });

  const send = (message: unknown) => gate!.stdin.write(`${JSON.stringify(message)}\n`);

  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), "sanremes-hub-gate-test-"));
    lines = [];
    waiting = [];
  });

  afterEach(async () => {
    if (gate && gate.exitCode === null && gate.signalCode === null) {
      const closed = once(gate, "close");
      gate.kill();
      await closed;
    }
    gate = undefined;
    await removeTempDir(scratch);
  });

  it("lists only the five meta-tools and refuses a direct provider tool", async () => {
    start();
    send({ jsonrpc: "2.0", id: 7, method: "tools/list" });
    const listed = JSON.parse(await nextLine());
    expect(listed.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([...CONNECTOR_HUB_META_TOOLS].sort());
    send({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "github_get_current_user", arguments: {} } });
    const refused = JSON.parse(await nextLine());
    expect(refused.error.code).toBe(-32602);
    expect(refused.error.message).toMatch(/Tool selection excludes this tool/);
    send({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "execute_action", arguments: { action: "github_get_current_user" } } });
    const executed = JSON.parse(await nextLine());
    expect(executed.result.content[0].text).toBe("executed execute_action");
  });
});
