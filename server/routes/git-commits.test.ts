import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createGitCommitsRoutes } from "./git-commits.ts";
import { dispatchRoutes } from "./table.ts";

const testEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=T", "-c", "commit.gpgsign=false",
    "-c", "init.defaultBranch=main", "-c", "core.hooksPath=/dev/null", ...args],
  { cwd, env: testEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

let servers: Server[] = [];
let dirs: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((one) => new Promise<void>((done) => one.close(() => done()))));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

function fixtureRepo(): string {
  const dir = join(mkdtempSync(join(tmpdir(), "gc-")), "repo");
  dirs.push(join(dir, ".."));
  mkdirSync(dir);
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), "one\ntwo\nthree\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "first");
  writeFileSync(join(dir, "a.txt"), "one\ntwo\nthree\nfour\n");
  git(dir, "add", "a.txt");
  git(dir, "commit", "-qm", "add a line");
  return dir;
}

async function serve(folders: Record<string, string | null>, visibleThreads: string[]) {
  const routes = [createGitCommitsRoutes({
    store: { botByThread: (threadId: string) => threadId === "t1" ? { id: "bot-1" } as never : null },
    cwd: (botId: string, threadId: string) => folders[`${botId}:${threadId}`] ?? null,
    visible: () => ({ thread: (threadId: string) => visibleThreads.includes(threadId) }),
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    get: async (path: string) => {
      const res = await fetch(`${base}${path}`);
      return { status: res.status, body: await res.json() as Record<string, unknown> };
    },
  };
}

describe("GET /api/git/recent-commits", () => {
  it("lists the folder's commits newest first, with per-file line counts", async () => {
    const repo = fixtureRepo();
    const { get } = await serve({ "bot-1:t1": repo }, ["t1"]);
    const { status, body } = await get("/api/git/recent-commits?threadId=t1");
    expect(status).toBe(200);
    expect(body.state).toBe("ok");
    expect(body.folder).toBe(repo);
    const commits = body.commits as Array<Record<string, unknown>>;
    expect(commits.map((c) => c.message)).toEqual(["add a line", "first"]);
    expect(commits[0]).toMatchObject({ files: [{ path: "a.txt", added: 1, removed: 0 }], added: 1, removed: 0 });
    expect(commits[1]).toMatchObject({ files: [{ path: "a.txt", added: 3, removed: 0 }], added: 3, removed: 0 });
  });

  it("caps the list at the requested limit", async () => {
    const repo = fixtureRepo();
    const { get } = await serve({ "bot-1:t1": repo }, ["t1"]);
    const { body } = await get("/api/git/recent-commits?threadId=t1&limit=1");
    expect((body.commits as unknown[])).toHaveLength(1);
  });

  it("answers a folder with no repository as not-a-repo, and a chat with no folder as no-folder", async () => {
    const plain = mkdtempSync(join(tmpdir(), "gc-plain-"));
    dirs.push(plain);
    const { get } = await serve({ "bot-1:t1": plain }, ["t1"]);
    expect((await get("/api/git/recent-commits?threadId=t1")).body.state).toBe("not-a-repo");
    const noFolder = await serve({}, ["t1"]);
    expect((await noFolder.get("/api/git/recent-commits?threadId=t1")).body).toEqual({ state: "no-folder" });
  });

  it("keeps out threads the caller cannot see, and asks for a threadId", async () => {
    const repo = fixtureRepo();
    const { get } = await serve({ "bot-1:t1": repo }, []);
    expect((await get("/api/git/recent-commits?threadId=t1")).status).toBe(404);
    const visible = await serve({ "bot-1:t1": repo }, ["t1"]);
    expect((await visible.get("/api/git/recent-commits")).status).toBe(400);
  });

  it("passes other paths through", async () => {
    const { get } = await serve({}, ["t1"]);
    expect((await get("/api/other")).status).toBe(404);
  });
});
