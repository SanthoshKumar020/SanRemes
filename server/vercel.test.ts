import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { collectDeployFiles, toProjectName, VercelClient, VercelError } from "./vercel.ts";

function fakeFetch(routes: Record<string, { status: number; body: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = async (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    const key = `${init.method ?? "GET"} ${new URL(url).pathname}`;
    const route = routes[key] ?? routes["*"];
    if (!route) throw new Error(`no fake route for ${key}`);
    return new Response(JSON.stringify(route.body), { status: route.status });
  };
  return { fetchImpl, calls };
}

describe("VercelClient", () => {
  it("validates a token through /v2/user and returns the owner", async () => {
    const { fetchImpl, calls } = fakeFetch({
      "GET /v2/user": { status: 200, body: { user: { id: "u1", username: "santo", name: "Santhoshkumar", email: "s@example.com" } } },
    });
    const user = await new VercelClient("tok-1", fetchImpl).getUser();
    expect(user.username).toBe("santo");
    expect(calls[0]?.init.headers).toMatchObject({ Authorization: "Bearer tok-1" });
  });

  it("rejects a bad token with Vercel's message and never leaks the token", async () => {
    const { fetchImpl } = fakeFetch({
      "GET /v2/user": { status: 401, body: { error: { code: "unauthorized", message: "Invalid token" } } },
    });
    let error: Error | null = null;
    try {
      await new VercelClient("tok-secret-value", fetchImpl).getUser();
    } catch (cause) {
      error = cause as Error;
    }
    expect(error).toBeInstanceOf(VercelError);
    expect((error as VercelError).status).toBe(401);
    expect(error!.message).toBe("Invalid token");
    expect(error!.message).not.toContain("tok-secret-value");
  });

  it("lists projects and deployments, and deploys a file tree for a preview URL", async () => {
    const { fetchImpl, calls } = fakeFetch({
      "GET /v9/projects": { status: 200, body: { projects: [{ id: "prj_1", name: "shop", framework: null, updatedAt: 7 }] } },
      "GET /v6/deployments": { status: 200, body: { deployments: [{ uid: "dpl_1", name: "shop", url: "shop-abc.vercel.app", state: "READY", readyState: "READY" }] } },
      "POST /v13/deployments": { status: 200, body: { id: "dpl_2", name: "shop", url: "shop-def.vercel.app", readyState: "BUILDING", projectId: "prj_1" } },
    });
    const client = new VercelClient("tok-1", fetchImpl);
    const projects = await client.listProjects();
    expect(projects).toEqual([{ id: "prj_1", name: "shop", framework: undefined, updatedAt: 7 }]);
    const deployments = await client.listDeployments();
    expect(deployments[0]?.url).toBe("https://shop-abc.vercel.app");
    const deployed = await client.createDeployment({
      name: "shop",
      files: [{ file: "index.html", data: Buffer.from("<h1>hi</h1>").toString("base64"), encoding: "base64" }],
    });
    expect(deployed.url).toBe("https://shop-def.vercel.app");
    expect(deployed.projectId).toBe("prj_1");
    const posted = JSON.parse(String(calls[2]?.init.body)) as { target: string; files: unknown[] };
    expect(posted.target).toBe("preview");
    expect(posted.files).toHaveLength(1);
  });

  it("refuses an invalid project name and an empty file tree without calling Vercel", async () => {
    const { fetchImpl, calls } = fakeFetch({ "*": { status: 200, body: {} } });
    const client = new VercelClient("tok-1", fetchImpl);
    await expect(client.createDeployment({ name: "Bad Name!", files: [{ file: "a", data: "eA==", encoding: "base64" }] })).rejects.toBeInstanceOf(VercelError);
    await expect(client.createDeployment({ name: "shop", files: [] })).rejects.toBeInstanceOf(VercelError);
    expect(calls).toHaveLength(0);
  });

  it("creates an env var as encrypted and never returns its value", async () => {
    const { fetchImpl, calls } = fakeFetch({
      "POST /v10/projects/prj_1/env": { status: 200, body: { created: { id: "env_1", key: "API_KEY", type: "encrypted", target: ["preview"] } } },
    });
    const created = await new VercelClient("tok-1", fetchImpl).createEnvVar("prj_1", { key: "API_KEY", value: "shh" });
    expect(created.key).toBe("API_KEY");
    expect(JSON.stringify(created)).not.toContain("shh");
    const posted = JSON.parse(String(calls[0]?.init.body)) as { type: string };
    expect(posted.type).toBe("encrypted");
  });
});

describe("toProjectName", () => {
  it("slugifies a company name into Vercel's shape", () => {
    expect(toProjectName("Santo Square Automation")).toBe("santo-square-automation");
    expect(toProjectName("  Café & Sons! ")).toBe("caf-sons");
    expect(toProjectName("!!!")).toBe("company-site");
  });
});

describe("collectDeployFiles", () => {
  it("walks a folder, skips .git and node_modules, and base64-encodes files", async () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-vercel-files-"));
    mkdirSync(join(root, "node_modules", "x"), { recursive: true });
    mkdirSync(join(root, ".git"), { recursive: true });
    writeFileSync(join(root, "index.html"), "<h1>hi</h1>");
    writeFileSync(join(root, "node_modules", "x", "skip.js"), "no");
    writeFileSync(join(root, ".git", "config"), "no");
    const files = await collectDeployFiles(root);
    expect(files.map((file) => file.file)).toEqual(["index.html"]);
    expect(Buffer.from(files[0]!.data, "base64").toString()).toBe("<h1>hi</h1>");
  });
});
