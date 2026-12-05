import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { BotApiPairing, PAIRING_CODE_TTL_MS, PAIRING_MAX_PENDING_PER_CHANNEL, pairingMessage } from "./bot-api-pairing.ts";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function harness() {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-bot-api-pairing-"));
  dirs.push(dir);
  const file = join(dir, "bot-api-pairing.json");
  let now = new Date("2026-11-02T10:00:00.000Z").getTime();
  const pairing = new BotApiPairing({ file, now: () => now });
  return { file, pairing, tick: (ms: number) => { now += ms; }, reopen: () => new BotApiPairing({ file, now: () => now }) };
}

const sender = (id: string, channel = "telegram") => ({ channel, senderId: id });

describe("pairing codes", () => {
  it("are eight characters with no 0, O, 1 or I, and differ between senders", () => {
    const { pairing } = harness();
    const first = pairing.requestCode("b1", sender("111"));
    const second = pairing.requestCode("b1", sender("222"));
    expect(first?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(second?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(first?.code).not.toBe(second?.code);
    expect(first?.created).toBe(true);
  });

  it("are minted once per sender per hour: the same sender gets the same code again", () => {
    const { pairing, tick } = harness();
    const first = pairing.requestCode("b1", sender("111"));
    tick(30 * 60_000);
    const second = pairing.requestCode("b1", sender("111"));
    expect(second?.code).toBe(first?.code);
    expect(second?.created).toBe(false);
    expect(pairing.listPending("b1")).toHaveLength(1);
  });

  it("expire after one hour, and an expired sender gets a fresh code", () => {
    const { pairing, tick } = harness();
    const first = pairing.requestCode("b1", sender("111"));
    tick(PAIRING_CODE_TTL_MS + 1);
    expect(pairing.listPending("b1")).toHaveLength(0);
    const second = pairing.requestCode("b1", sender("111"));
    expect(second?.created).toBe(true);
    expect(second?.code).not.toBe(first?.code);
  });
});

describe("pending requests", () => {
  it("are capped per bot and channel: further senders are ignored until one clears", () => {
    const { pairing } = harness();
    for (let i = 0; i < PAIRING_MAX_PENDING_PER_CHANNEL; i++) expect(pairing.requestCode("b1", sender(`s${i}`))).not.toBeNull();
    expect(pairing.requestCode("b1", sender("late"))).toBeNull();
    // Another bot, and another channel on the same bot, each have their own room.
    expect(pairing.requestCode("b2", sender("late"))).not.toBeNull();
    expect(pairing.requestCode("b1", sender("late", "whatsapp"))).not.toBeNull();
  });

  it("free a slot when one is approved", () => {
    const { pairing } = harness();
    const codes: string[] = [];
    for (let i = 0; i < PAIRING_MAX_PENDING_PER_CHANNEL; i++) codes.push(pairing.requestCode("b1", sender(`s${i}`))!.code);
    expect(pairing.requestCode("b1", sender("late"))).toBeNull();
    expect(pairing.approve("b1", codes[0]!)).not.toBeNull();
    expect(pairing.requestCode("b1", sender("late"))).not.toBeNull();
  });
});

describe("approval", () => {
  it("pairs the sender, consumes the request, and forgives code case and spaces", () => {
    const { pairing } = harness();
    const { code } = pairing.requestCode("b1", sender("111", "telegram"))!;
    expect(pairing.isPaired("b1", "telegram", "111")).toBe(false);
    const paired = pairing.approve("b1", `  ${code.toLowerCase()} `);
    expect(paired).toMatchObject({ botId: "b1", channel: "telegram", senderId: "111" });
    expect(pairing.isPaired("b1", "telegram", "111")).toBe(true);
    expect(pairing.listPending("b1")).toHaveLength(0);
    expect(pairing.approve("b1", code)).toBeNull();
  });

  it("refuses an unknown or expired code", () => {
    const { pairing, tick } = harness();
    const { code } = pairing.requestCode("b1", sender("111"))!;
    expect(pairing.approve("b1", "ZZZZZZZZ")).toBeNull();
    tick(PAIRING_CODE_TTL_MS + 1);
    expect(pairing.approve("b1", code)).toBeNull();
    expect(pairing.isPaired("b1", "telegram", "111")).toBe(false);
  });

  it("is per bot: a code for one bot pairs nobody on another", () => {
    const { pairing } = harness();
    const { code } = pairing.requestCode("b1", sender("111"))!;
    expect(pairing.approve("b2", code)).toBeNull();
    expect(pairing.isPaired("b2", "telegram", "111")).toBe(false);
  });
});

describe("paired senders", () => {
  it("can be revoked, and revoking an unknown sender is false", () => {
    const { pairing } = harness();
    const { code } = pairing.requestCode("b1", sender("111"))!;
    pairing.approve("b1", code);
    expect(pairing.revoke("b1", "telegram", "999")).toBe(false);
    expect(pairing.revoke("b1", "telegram", "111")).toBe(true);
    expect(pairing.isPaired("b1", "telegram", "111")).toBe(false);
  });

  it("stay paired across a restart, with the pairing switch and pending requests", () => {
    const { pairing, reopen } = harness();
    pairing.setEnabled("b1", true);
    const { code } = pairing.requestCode("b1", sender("111"))!;
    pairing.requestCode("b1", sender("222"));
    pairing.approve("b1", code);
    pairing.flush();
    const again = reopen();
    expect(again.enabled("b1")).toBe(true);
    expect(again.isPaired("b1", "telegram", "111")).toBe(true);
    expect(again.listPending("b1")).toHaveLength(1);
    expect(again.listPending("b1")[0]?.senderId).toBe("222");
  });

  it("go away with the bot", () => {
    const { pairing } = harness();
    pairing.setEnabled("b1", true);
    const { code } = pairing.requestCode("b1", sender("111"))!;
    pairing.approve("b1", code);
    pairing.removeForBot("b1");
    expect(pairing.enabled("b1")).toBe(false);
    expect(pairing.isPaired("b1", "telegram", "111")).toBe(false);
    expect(pairing.listPending("b1")).toHaveLength(0);
  });
});

describe("the pairing switch", () => {
  it("is off by default and toggles", () => {
    const { pairing } = harness();
    expect(pairing.enabled("b1")).toBe(false);
    pairing.setEnabled("b1", true);
    expect(pairing.enabled("b1")).toBe(true);
    pairing.setEnabled("b1", false);
    expect(pairing.enabled("b1")).toBe(false);
  });

  it("refuses to change an unreadable file", () => {
    const { file } = harness();
    writeFileSync(file, "{not json");
    const broken = new BotApiPairing({ file });
    expect(() => broken.setEnabled("b1", true)).toThrow(/could not be read/);
  });

  it("keeps the pairing state in its own file, not the key file", () => {
    const { pairing, file } = harness();
    pairing.setEnabled("b1", true);
    pairing.requestCode("b1", sender("111"));
    pairing.flush();
    expect(readFileSync(file, "utf8")).toContain("\"senderId\": \"111\"");
    expect(readFileSync(file, "utf8")).not.toContain("keyHash");
  });
});

describe("the pairing message", () => {
  it("names the code and says what to do with it", () => {
    const message = pairingMessage("K7QX2MPB");
    expect(message).toContain("K7QX2MPB");
    expect(message).toContain("pair");
  });
});
