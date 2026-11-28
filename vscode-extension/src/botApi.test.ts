import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import test from "node:test";
import {
  BotApiError,
  messagesEndpoint,
  pollThread,
  probe,
  sendMessage,
  waitForReply,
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

test("endpoint trims a trailing slash and encodes the bot id", () => {
  assert.equal(
    messagesEndpoint({ baseUrl: "http://127.0.0.1:8800/", botId: "my bot", key: "k" }),
    "http://127.0.0.1:8800/hooks/api/bots/my%20bot/messages",
  );
});

test("probe: a 404 with no thread means the server is up and the key is good", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 404, { error: "no such thread" }));
  try {
    assert.deepEqual(await probe(config), { reachable: true, auth: "ok", httpStatus: 404 });
  } finally {
    server.close();
  }
});

test("probe: 401 means the key was rejected", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 401, { error: "Invalid key" }));
  try {
    assert.deepEqual(await probe(config), { reachable: true, auth: "invalid_key", httpStatus: 401 });
  } finally {
    server.close();
  }
});

test("probe: a refused connection means SanRemes is not running", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 200, {}));
  const port = (server.address() as { port: number }).port;
  server.close();
  assert.deepEqual(await probe({ ...config, baseUrl: `http://127.0.0.1:${port}` }), { reachable: false });
});

test("sendMessage posts the message, thread and wait, and returns the reply", async () => {
  let seen: { url?: string; auth?: string; body?: unknown } = {};
  const { server, config } = await startFake((req, res, body) => {
    seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
    json(res, 200, { reply: "Hello from the bot.", thread: "th-1" });
  });
  try {
    const result = await sendMessage(config, "Hi", { thread: "th-0", waitSeconds: 5 });
    assert.deepEqual(result, { kind: "reply", reply: "Hello from the bot.", thread: "th-1" });
    assert.equal(seen.url, "/hooks/api/bots/bot-1/messages");
    assert.equal(seen.auth, "Bearer bak_test");
    assert.deepEqual(seen.body, { message: "Hi", wait: 5, thread: "th-0" });
  } finally {
    server.close();
  }
});

test("sendMessage maps 409 busy, 429 rate limit and 403 API-off to codes", async () => {
  const cases: Array<[number, unknown, string]> = [
    [409, { error: "The bot is busy" }, "busy"],
    [429, { error: "Too many calls" }, "rate_limited"],
    [403, { error: "The Bot API is off for this bot" }, "api_off"],
  ];
  for (const [status, body, code] of cases) {
    const { server, config } = await startFake((_req, res) => json(res, status, body));
    try {
      await assert.rejects(sendMessage(config, "Hi"), (error: unknown) => error instanceof BotApiError && error.code === code);
    } finally {
      server.close();
    }
  }
});

test("waitForReply polls a working thread until it answers", async () => {
  let polls = 0;
  const { server, config } = await startFake((req, res) => {
    if (req.method === "POST") return json(res, 202, { thread: "th-9", status: "working" });
    polls += 1;
    if (polls < 3) return json(res, 202, { thread: "th-9", status: "working" });
    return json(res, 200, { reply: "Done after working.", thread: "th-9" });
  });
  try {
    const first = await sendMessage(config, "Do a thing");
    assert.equal(first.kind, "working");
    const followed = await waitForReply(config, "th-9", { pollIntervalMs: 5, timeoutMs: 5_000 });
    assert.deepEqual(followed, { kind: "reply", reply: "Done after working.", thread: "th-9" });
    assert.ok(polls >= 3);
  } finally {
    server.close();
  }
});

test("waitForReply reports needs_approval instead of waiting", async () => {
  const { server, config } = await startFake((req, res) => {
    if (req.method === "POST") return json(res, 202, { thread: "th-2", status: "needs_approval" });
    return json(res, 202, { thread: "th-2", status: "needs_approval" });
  });
  try {
    const first = await sendMessage(config, "Do a risky thing");
    assert.equal(first.kind, "needs_approval");
    assert.deepEqual(await waitForReply(config, "th-2", { pollIntervalMs: 5 }), { kind: "needs_approval", thread: "th-2" });
  } finally {
    server.close();
  }
});

test("waitForReply gives up as still_working after the timeout", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 202, { thread: "th-3", status: "working" }));
  try {
    assert.deepEqual(await waitForReply(config, "th-3", { pollIntervalMs: 5, timeoutMs: 30 }), { kind: "still_working", thread: "th-3" });
  } finally {
    server.close();
  }
});

test("pollThread maps a missing thread to no_such_thread", async () => {
  const { server, config } = await startFake((_req, res) => json(res, 404, { error: "no such thread" }));
  try {
    await assert.rejects(pollThread(config, "gone"), (error: unknown) => error instanceof BotApiError && error.code === "no_such_thread");
  } finally {
    server.close();
  }
});
