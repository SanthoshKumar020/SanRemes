import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { GitRunner } from "../parallel-sessions.ts";
import { RoomBranchStore } from "../room-branch.ts";
import { dispatchRoutes } from "./table.ts";
import { createRoomBranchRoutes } from "./room-branch.ts";
import { removeTempDir } from "../testing/cleanup.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const REPO = "/home/person/work/demo";

function fakeGit(refs: Set<string>): GitRunner {
  return {
    run: async (_cwd, args) => {
      if (args[0] === "rev-parse" && args[1] === "--show-toplevel") return { code: 0, stdout: `${REPO}\n`, stderr: "" };
      if (args[0] === "rev-parse" && args[1] === "--abbrev-ref") return { code: 0, stdout: "main\n", stderr: "" };
      if (args[0] === "show-ref") return { code: refs.has(args[3]!) ? 0 : 1, stdout: "", stderr: "" };
      if (args[0] === "branch") {
        refs.add(`refs/heads/${args[1]}`);
        return { code: 0, stdout: "", stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    },
  };
}

async function serve(cwd: string | null) {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-room-branch-routes-"));
  scratch.push(dataDir);
  const store = new RoomBranchStore({ dataDir });
  const routes = [createRoomBranchRoutes({
    store,
    git: fakeGit(new Set(["refs/heads/main"])),
    groupExists: (id) => id === "room-1",
    groupCwd: (id) => (id === "room-1" ? cwd : null),
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
    return { status: res.status, body: await res.json() as Record<string, any> };
  };
  return { api, store };
}

it("reads no branch before one is made, then records the branch it creates", async () => {
  const { api } = await serve(REPO);
  expect((await api("/api/groups/room-1/branch")).body).toEqual({ branch: null, created: false });
  const created = await api("/api/groups/room-1/branch", { method: "POST", body: JSON.stringify({}) });
  expect(created.status).toBe(200);
  expect(created.body).toEqual({ branch: "sanremes/room/room-1", created: true });
  expect((await api("/api/groups/room-1/branch")).body).toEqual({ branch: "sanremes/room/room-1", created: false });
});

it("reports no branch for a room with no folder, and 404 for an unknown room", async () => {
  const { api } = await serve(null);
  const created = await api("/api/groups/room-1/branch", { method: "POST", body: JSON.stringify({}) });
  expect(created.body).toEqual({ branch: null, created: false, reason: "no-folder" });
  expect((await api("/api/groups/missing/branch")).status).toBe(404);
  expect((await api("/api/groups/missing/branch", { method: "POST", body: JSON.stringify({}) })).status).toBe(404);
});
