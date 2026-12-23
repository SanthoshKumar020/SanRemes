import assert from "node:assert/strict";
import { test } from "node:test";

import { hashSecret, RateLimiter, RelayCore, RelayStore, type DeviceFrame } from "./core.ts";

const SECRET_A = "device-secret-a-0123456789abcdef";
const SECRET_B = "device-secret-b-0123456789abcdef";

function harness(now = () => 1_000_000) {
  const sent: Array<{ chatId: number; text: string }> = [];
  const store = new RelayStore({ now });
  const core = new RelayCore({
    store,
    now,
    sendTelegram: async (chatId, text) => { sent.push({ chatId, text }); },
  });
  return { sent, store, core };
}

test("pairing is one-time and expires after 3 minutes", () => {
  let now = 1_000_000;
  const { store } = harness(() => now);
  assert.equal(store.register("device-a", SECRET_A, "pair-code-0123456789").ok, true);
  assert.deepEqual(store.consumePair("pair-code-0123456789", 111, "alice"), { deviceId: "device-a", movedFrom: null });
  assert.equal(store.consumePair("pair-code-0123456789", 222, "bob"), null);
  assert.equal(store.deviceForChat(111)?.deviceId, "device-a");

  store.register("device-a", SECRET_A, "pair-code-9876543210");
  now += 3 * 60_000;
  assert.equal(store.consumePair("pair-code-9876543210", 333, "carol"), null);
});

test("device secret is stored hashed and auth rejects a wrong secret", () => {
  const { store } = harness();
  store.register("device-a", SECRET_A, "pair-code-0123456789");
  const record = store.get("device-a")!;
  assert.equal(record.secretHash, hashSecret(SECRET_A));
  assert.notEqual(record.secretHash, SECRET_A);
  assert.equal(JSON.stringify(record).includes(SECRET_A), false);
  assert.equal(store.auth("device-a", SECRET_A), true);
  assert.equal(store.auth("device-a", SECRET_B), false);
  const hijack = store.register("device-a", SECRET_B, "pair-code-abcdefghij");
  assert.equal(hijack.ok, false);
});

test("commands route to the bound device only; unlinked chats are rejected", async () => {
  const { sent, store, core } = harness();
  store.register("device-a", SECRET_A, "pair-code-aaaaaaaaaa");
  store.register("device-b", SECRET_B, "pair-code-bbbbbbbbbb");
  store.consumePair("pair-code-aaaaaaaaaa", 111, "alice");
  store.consumePair("pair-code-bbbbbbbbbb", 222, "bob");
  const framesA: DeviceFrame[] = [];
  const framesB: DeviceFrame[] = [];
  core.attach("device-a", (frame) => framesA.push(frame));
  core.attach("device-b", (frame) => framesB.push(frame));
  framesA.length = 0;
  framesB.length = 0;

  await core.onTelegramMessage({ chatId: 111, username: "alice", text: "/status" });
  assert.equal(framesA.length, 1);
  assert.equal(framesA[0]?.type, "command");
  assert.equal(framesB.length, 0);

  await core.onTelegramMessage({ chatId: 999, username: "mallory", text: "/status" });
  assert.match(sent.at(-1)?.text ?? "", /not linked/);
  assert.equal(framesA.length, 1);
  assert.equal(framesB.length, 0);

  await core.onTelegramMessage({ chatId: 222, username: "bob", text: "/shell ls" });
  assert.match(sent.at(-1)?.text ?? "", /Unknown command/);
  assert.equal(framesB.length, 0);

  assert.equal(await core.onDeviceReply("device-b", "all good"), true);
  assert.deepEqual(sent.at(-1), { chatId: 222, text: "all good" });
});

test("unlink from chat drops the binding and notifies the device", async () => {
  const { store, core } = harness();
  store.register("device-a", SECRET_A, "pair-code-aaaaaaaaaa");
  store.consumePair("pair-code-aaaaaaaaaa", 111, "alice");
  const frames: DeviceFrame[] = [];
  core.attach("device-a", (frame) => frames.push(frame));
  await core.onTelegramMessage({ chatId: 111, username: "alice", text: "/unlink" });
  assert.equal(store.deviceForChat(111), null);
  assert.equal(frames.at(-1)?.type, "unlinked");
});

test("rate limit caps a chat per minute", async () => {
  const sent: Array<{ chatId: number; text: string }> = [];
  const store = new RelayStore();
  const core = new RelayCore({
    store,
    chatLimitPerMinute: 3,
    sendTelegram: async (chatId, text) => { sent.push({ chatId, text }); },
  });
  for (let i = 0; i < 5; i++) await core.onTelegramMessage({ chatId: 111, username: null, text: "/status" });
  assert.match(sent.at(-1)?.text ?? "", /Too many commands/);

  let now = 0;
  const limiter = new RateLimiter(2, 60_000, () => now);
  assert.equal(limiter.allow("k"), true);
  assert.equal(limiter.allow("k"), true);
  assert.equal(limiter.allow("k"), false);
  now += 60_000;
  assert.equal(limiter.allow("k"), true);
});
