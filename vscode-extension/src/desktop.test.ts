/** Desktop Hub routes (v0.4.0): every new botApi function against a fake
 * HTTP server implementing the :8800 contract. A 404/502 from a new route
 * means "needs a newer desktop server", while the chat message routes keep
 * their own 404 mapping (no_such_bot). No real key is used anywhere. */
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import test from "node:test";
import {
  answerApproval,
  askVision,
  attachSystem,
  authorizeApp,
  BotApiError,
  createBot,
  createGoal,
  deleteBot,
  downloadDesktopFile,
  downloadVisionModel,
  duplicateBot,
  generateImage,
  generateMotion,
  getBotMemory,
  getJobsState,
  getMcpServer,
  getUsage,
  imageFileUrl,
  imageStatus,
  isNeedsNewerServer,
  listApprovals,
  listArtifacts,
  listBotMcpServers,
  listBotPresets,
  listBots,
  listComputers,
  listConnectedApps,
  listConnectorCatalog,
  listGoals,
  listJobRuns,
  listMcpServers,
  listNeedsYou,
  listSavedSteps,
  listSystems,
  motionStatus,
  pauseJobRun,
  resumeJobRun,
  sendMessage,
  setMcpServerEnabled,
  stopJobRun,
  updateBot,
  updateBotModel,
  updateGoal,
  type BotApiConfig,
} from "./botApi";

type Handler = (req: IncomingMessage, res: ServerResponse, body: string) => void;

async function startFake(handler: Handler): Promise<{ server: Server; config: BotApiConfig }> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => handler(req, res, Buffer.concat(chunks).toString("utf8")));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || !address) throw new Error("fake server did not bind");
  return { server, config: { baseUrl: `http://127.0.0.1:${address.port}`, botId: "bot-1", key: "bak_test" } };
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

test("approvals: list and answer post the contract paths and bodies", async () => {
  const seen: Array<{ method?: string; url?: string; body?: unknown }> = [];
  const { server, config } = await startFake((req, res, body) => {
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : undefined });
    if (req.url?.endsWith("/approvals")) return json(res, 200, { approvals: [{ threadId: "th-1", requestId: "rq-1", botId: "bot-1", title: "Run the tests?" }] });
    return json(res, 200, { ok: true, outcome: "allowed" });
  });
  try {
    const approvals = await listApprovals(config);
    assert.equal(approvals.length, 1);
    assert.equal(approvals[0].title, "Run the tests?");
    const outcome = await answerApproval(config, "rq-1", { behavior: "allow", message: "go ahead", always: true });
    assert.equal(outcome.outcome, "allowed");
    assert.deepEqual(seen[0], { method: "GET", url: "/hooks/api/bots/bot-1/approvals", body: undefined });
    assert.equal(seen[1].url, "/hooks/api/bots/bot-1/approvals/rq-1");
    assert.deepEqual(seen[1].body, { behavior: "allow", message: "go ahead", always: true });
  } finally {
    server.close();
  }
});

test("new routes: a 404 or 502 means needs_newer_server, never a crash", async () => {
  for (const status of [404, 502]) {
    const { server, config } = await startFake((_req, res) => json(res, status, { error: "not found" }));
    try {
      await assert.rejects(listApprovals(config), (error: unknown) => isNeedsNewerServer(error) && error instanceof BotApiError && error.code === "needs_newer_server");
    } finally {
      server.close();
    }
  }
});

test("new routes: a 401 is still an invalid key, not a server-version problem", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 401, { error: "bad key" }));
  try {
    await assert.rejects(listApprovals(config), (error: unknown) => error instanceof BotApiError && error.code === "invalid_key");
  } finally {
    server.close();
  }
});

test("message routes keep their own 404 mapping (no_such_bot)", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 404, { error: "no such bot" }));
  try {
    await assert.rejects(sendMessage(config, "Hi"), (error: unknown) => error instanceof BotApiError && error.code === "no_such_bot");
  } finally {
    server.close();
  }
});

test("systems and presets list, and attach posts the system id", async () => {
  let attached: unknown;
  const { server, config } = await startFake((req, res, body) => {
    if (req.url === "/hooks/api/systems") return json(res, 200, { systems: [{ id: "sys-1", name: "Support", objective: "Answer customers" }] });
    if (req.url === "/hooks/api/bot-presets") return json(res, 200, { presets: [{ id: "pre-1", name: "Helper" }] });
    attached = JSON.parse(body);
    return json(res, 200, { ok: true });
  });
  try {
    assert.equal((await listSystems(config))[0].objective, "Answer customers");
    assert.equal((await listBotPresets(config))[0].name, "Helper");
    await attachSystem(config, "sys-1");
    assert.deepEqual(attached, { systemId: "sys-1" });
  } finally {
    server.close();
  }
});

test("needs-you and connected apps read their contract shapes", async () => {
  const { server, config } = await startFake((req, res) => {
    if (req.url?.includes("needs-you")) return json(res, 200, { items: [{ kind: "approval", id: "rq-1", at: "2026-11-29T10:00:00Z", botId: "bot-1", text: "Approve?" }] });
    if (req.url?.includes("connected")) return json(res, 200, { services: { gmail: { connected: true, accounts: ["a@b.c"] } } });
    if (req.url?.includes("catalog")) return json(res, 200, { cards: [{ slug: "gmail", name: "Gmail" }] });
    if (req.url?.includes("authorize")) return json(res, 200, { url: "https://accounts.example/authorize" });
    return json(res, 404, {});
  });
  try {
    assert.equal((await listNeedsYou(config))[0].kind, "approval");
    assert.equal((await listConnectedApps(config)).gmail.connected, true);
    assert.equal((((await listConnectorCatalog(config)).cards ?? [])[0] as { slug: string }).slug, "gmail");
    assert.equal(await authorizeApp(config, "gmail"), "https://accounts.example/authorize");
  } finally {
    server.close();
  }
});

test("image: status, a 200 generate, and a 409 needs-download", async () => {
  const { server, config } = await startFake((req, res, body) => {
    if (req.url?.includes("images/status")) return json(res, 200, { hardware: "cpu", selected: "local", models: [{ id: "m-1", name: "Model One" }] });
    if (JSON.parse(body).prompt === "missing model") return json(res, 409, { error: "model not downloaded", model: "m-1", downloadUrl: "https://example/dl", needsDownload: true });
    return json(res, 200, { file: "img-1.png", engine: "local", model: "m-1", ms: 1200, width: 512, height: 512 });
  });
  try {
    const status = await imageStatus(config);
    assert.equal(status.hardware, "cpu");
    assert.equal(status.models?.[0].id, "m-1");
    const made = await generateImage(config, { prompt: "a cat" });
    assert.equal((made as { file: string }).file, "img-1.png");
    const missing = await generateImage(config, { prompt: "missing model" });
    assert.equal((missing as { needsDownload: boolean }).needsDownload, true);
    assert.equal((missing as { downloadUrl?: string }).downloadUrl, "https://example/dl");
    assert.equal(imageFileUrl(config, "img-1.png"), `${config.baseUrl}/hooks/api/bots/bot-1/images/img-1.png`);
  } finally {
    server.close();
  }
});

test("image file download sends the key in the header, not the URL", async () => {
  let auth: string | undefined;
  const { server, config } = await startFake((req, res) => {
    auth = req.headers.authorization;
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(Buffer.from([0x89, 0x50]));
  });
  try {
    const bytes = await downloadDesktopFile(config, `${config.baseUrl}/hooks/api/bots/bot-1/images/img-1.png`);
    assert.equal(auth, "Bearer bak_test");
    assert.equal(bytes.length, 2);
  } finally {
    server.close();
  }
});

test("bot management: list, create, edit, model, duplicate, delete", async () => {
  const seen: Array<{ method?: string; url?: string; body?: unknown }> = [];
  const { server, config } = await startFake((req, res, body) => {
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : undefined });
    if (req.method === "GET") return json(res, 200, { bots: [{ id: "bot-1", name: "Scout", model: "m-1" }] });
    if (req.method === "POST" && req.url === "/hooks/api/bots") return json(res, 200, { id: "bot-2", name: "New" });
    if (req.method === "POST") return json(res, 200, { id: "bot-3", name: "Scout (copy)" });
    if (req.method === "DELETE") return json(res, 200, { ok: true });
    return json(res, 200, { id: "bot-1", name: "Scout" });
  });
  try {
    assert.equal((await listBots(config))[0].name, "Scout");
    assert.equal((await createBot(config, { name: "New", preset: "pre-1" })).id, "bot-2");
    await updateBot(config, "bot-1", { name: "Scout 2" });
    await updateBotModel(config, "bot-1", "m-2");
    assert.equal((await duplicateBot(config, "bot-1")).name, "Scout (copy)");
    await deleteBot(config, "bot-1");
    assert.ok(seen.some((entry) => entry.method === "PATCH" && entry.url === "/hooks/api/bots/bot-1/model" && JSON.stringify(entry.body) === JSON.stringify({ model: "m-2" })));
    assert.ok(seen.some((entry) => entry.method === "DELETE" && entry.url === "/hooks/api/bots/bot-1"));
  } finally {
    server.close();
  }
});

test("memory, goals and artifacts follow the contract", async () => {
  const { server, config } = await startFake((req, res, _body) => {
    if (req.url?.endsWith("/memory")) return json(res, 200, { bot: "bot-1", notes: ["likes tea"] });
    if (req.url?.endsWith("/goals") && req.method === "GET") return json(res, 200, { goals: [{ id: "g-1", title: "Ship v1", status: "active" }] });
    if (req.url?.endsWith("/goals")) return json(res, 200, { id: "g-2", title: "Learn dbt", status: "active" });
    if (req.url?.includes("/goals/")) return json(res, 200, { id: "g-1", title: "Ship v1", status: "done" });
    if (req.url?.endsWith("/artifacts")) return json(res, 200, { artifacts: [{ name: "report.pdf", url: "https://example/report.pdf", mime: "application/pdf", bytes: 1024 }] });
    return json(res, 404, {});
  });
  try {
    assert.deepEqual(await getBotMemory(config), { bot: "bot-1", notes: ["likes tea"] });
    assert.equal((await listGoals(config))[0].title, "Ship v1");
    assert.equal((await createGoal(config, { title: "Learn dbt" })).id, "g-2");
    assert.equal((await updateGoal(config, "g-1", { status: "done" })).status, "done");
    assert.equal((await listArtifacts(config))[0].mime, "application/pdf");
  } finally {
    server.close();
  }
});

test("usage passes from/to/groupBy through, including channel", async () => {
  let seenUrl: string | undefined;
  const { server, config } = await startFake((req, res) => {
    seenUrl = req.url;
    return json(res, 200, { rows: [{ channel: "unknown", cost: 1 }] });
  });
  try {
    const usage = await getUsage(config, { from: "2026-10-30", to: "2026-11-29", groupBy: "channel" });
    assert.ok(seenUrl?.includes("from=2026-10-30") && seenUrl?.includes("groupBy=channel"), seenUrl);
    assert.equal((usage as { rows: Array<{ channel: string }> }).rows[0].channel, "unknown");
  } finally {
    server.close();
  }
});

test("vision asks and the model download posts", async () => {
  const seen: string[] = [];
  const { server, config } = await startFake((req, res) => {
    seen.push(req.url ?? "");
    if (req.url?.endsWith("/vision/download")) return json(res, 200, { ok: true, already: false });
    return json(res, 200, { ok: true, text: "A cat on a mat.", ms: 900 });
  });
  try {
    const answer = await askVision(config, { imageBase64: "aGVsbG8=", mime: "image/png", prompt: "What is this?" });
    assert.equal(answer.text, "A cat on a mat.");
    assert.equal((await downloadVisionModel(config)).already, false);
    assert.ok(seen[0].endsWith("/vision") && seen[1].endsWith("/vision/download"));
  } finally {
    server.close();
  }
});

test("motion status and generate follow the contract", async () => {
  const { server, config } = await startFake((req, res) => {
    if (req.url?.endsWith("/motion/status")) return json(res, 200, { paidEnabled: false, provider: "local", ready: true });
    return json(res, 200, { file: "vid-1.mp4", provider: "local" });
  });
  try {
    const status = await motionStatus(config);
    assert.equal(status.ready, true);
    assert.equal((await generateMotion(config, { prompt: "a cat walks" })).file, "vid-1.mp4");
  } finally {
    server.close();
  }
});

test("jobs: state, runs, and pause/resume/stop", async () => {
  const seen: string[] = [];
  const { server, config } = await startFake((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    if (req.url === "/hooks/api/jobs") return json(res, 200, { profile: {}, jobs: [], queue: [], runs: [{ id: "run-1" }], settings: {}, appliedToday: 3 });
    if (req.url === "/hooks/api/jobs/runs") return json(res, 200, { runs: [{ id: "run-1", status: "running" }] });
    return json(res, 200, { ok: true });
  });
  try {
    assert.equal((await getJobsState(config)).appliedToday, 3);
    assert.equal(((await listJobRuns(config)) as Array<{ id: string }>)[0].id, "run-1");
    await pauseJobRun(config, "run-1");
    await resumeJobRun(config, "run-1");
    await stopJobRun(config, "run-1");
    assert.ok(seen.includes("POST /hooks/api/jobs/runs/run-1/pause"));
    assert.ok(seen.includes("POST /hooks/api/jobs/runs/run-1/resume"));
    assert.ok(seen.includes("POST /hooks/api/jobs/runs/run-1/stop"));
  } finally {
    server.close();
  }
});

test("computer use: saved steps and frames are read-only lists", async () => {
  const { server, config } = await startFake((req, res) => {
    if (req.url?.includes("saved-steps")) return json(res, 200, { recipes: [{ id: "r-1", name: "Open inbox", steps: [{}, {}] }] });
    return json(res, 200, { computers: [{ id: "c-1", kind: "vm", name: "Cloud desktop", state: "idle", frame: "data:image/png;base64,AAA" }] });
  });
  try {
    assert.equal((await listSavedSteps(config))[0].steps?.length, 2);
    const computers = await listComputers(config);
    assert.equal(computers[0].name, "Cloud desktop");
    assert.ok(computers[0].frame?.startsWith("data:image/png"));
  } finally {
    server.close();
  }
});

test("mcp: list, per-bot list, detail from the list, and enable/disable by PATCH", async () => {
  const seen: Array<{ method?: string; url?: string; body?: unknown }> = [];
  const { server, config } = await startFake((req, res, body) => {
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : undefined });
    if (req.url === "/hooks/api/mcp/servers" && req.method === "GET") {
      return json(res, 200, { servers: [{ name: "github", enabled: true, scope: "team" }, { name: "notes", enabled: false, scope: "person" }] });
    }
    if (req.url === "/hooks/api/bots/bot-1/mcp-servers") {
      return json(res, 200, { servers: [{ name: "github", enabled: true, on: true }, { name: "notes", enabled: false, on: false }] });
    }
    if (req.method === "PATCH") {
      return json(res, 200, { servers: [{ name: "github", enabled: true, scope: "team" }, { name: "notes", enabled: true, scope: "person" }] });
    }
    return json(res, 404, {});
  });
  try {
    const servers = await listMcpServers(config);
    assert.equal(servers.length, 2);
    assert.equal(servers[0].name, "github");
    assert.equal(servers[1].scope, "person");
    const forBot = await listBotMcpServers(config);
    assert.equal(forBot[0].on, true);
    assert.equal(forBot[1].on, false);
    assert.equal((await getMcpServer(config, "notes"))?.enabled, false);
    assert.equal(await getMcpServer(config, "missing"), null);
    const enabled = await setMcpServerEnabled(config, "notes", true);
    assert.equal(enabled?.enabled, true);
    assert.deepEqual(seen[4], { method: "PATCH", url: "/hooks/api/mcp/servers/notes", body: { enabled: true } });
  } finally {
    server.close();
  }
});

test("mcp: a missing door route means needs_newer_server, never a crash", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 404, { error: "not found" }));
  try {
    await assert.rejects(listMcpServers(config), (error: unknown) => isNeedsNewerServer(error));
    await assert.rejects(setMcpServerEnabled(config, "github", false), (error: unknown) => isNeedsNewerServer(error));
  } finally {
    server.close();
  }
});
