import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createFleetControl, parseFleetCommand, type FleetBot } from "./fleet-control.ts";

const BOTS: FleetBot[] = [
  { id: "bot-1", name: "Atlas", model: "model-a" },
  { id: "bot-2", name: "Bee", model: "model-a" },
];
const CATALOG = ["model-a", "model-b", "model-c"];

function setup(setModel: (botId: string, model: string) => boolean = () => true) {
  const dir = mkdtempSync(join(tmpdir(), "fleet-"));
  const applied: { botId: string; model: string }[] = [];
  const sent: { chatId: string; text: string }[] = [];
  const control = createFleetControl({
    listBots: () => BOTS.map((bot) => ({ ...bot, model: applied.find((one) => one.botId === bot.id)?.model ?? bot.model })),
    catalog: CATALOG,
    setModel: (botId, model) => {
      const ok = setModel(botId, model);
      if (ok) applied.push({ botId, model });
      return ok;
    },
    notify: async (chatId, text) => { sent.push({ chatId, text }); },
    dataDir: dir,
    now: () => 1_000_000,
  });
  return { control, dir, applied, sent };
}

describe("fleet-control", () => {
  it("parses the four commands and refuses anything else", () => {
    expect(parseFleetCommand("/model Atlas model-b")).toEqual({ kind: "set-model", bot: "Atlas", model: "model-b" });
    expect(parseFleetCommand("/models")).toEqual({ kind: "list-models" });
    expect(parseFleetCommand("/fleet")).toEqual({ kind: "list-fleet" });
    expect(parseFleetCommand("/help")).toEqual({ kind: "help" });
    expect(parseFleetCommand("/model Atlas")).toEqual({ kind: "unknown", text: "/model Atlas" });
    expect(parseFleetCommand("hello")).toEqual({ kind: "unknown", text: "hello" });
  });

  it("changes a bot's model and confirms back over Telegram", async () => {
    const { control, applied, sent } = setup();
    const result = await control.handleText("/model Atlas model-b", "chat-1");
    expect(result.reply).toBe("Atlas is now on model-b.");
    expect(applied).toEqual([{ botId: "bot-1", model: "model-b" }]);
    expect(sent).toEqual([{ chatId: "chat-1", text: "Atlas is now on model-b." }]);
    expect(result.change).toMatchObject({ botId: "bot-1", botName: "Atlas", model: "model-b", status: "applied" });
  });

  it("matches a bot by case-insensitive name or unique prefix", async () => {
    const { control, applied } = setup();
    await control.handleText("/model atlas model-b", "chat-1");
    await control.handleText("/model Be model-c", "chat-1");
    expect(applied).toEqual([{ botId: "bot-1", model: "model-b" }, { botId: "bot-2", model: "model-c" }]);
  });

  it("refuses an unknown bot and an unknown model without applying", async () => {
    const { control, applied, sent } = setup();
    const unknownBot = await control.handleText("/model Nope model-b", "chat-1");
    expect(unknownBot.change?.status).toBe("refused");
    const unknownModel = await control.handleText("/model Atlas model-z", "chat-1");
    expect(unknownModel.change?.status).toBe("refused");
    expect(unknownModel.reply).toContain("I do not know the model model-z");
    expect(applied).toEqual([]);
    expect(sent).toHaveLength(2);
  });

  it("refuses an ambiguous bot name and lists the matches", async () => {
    const bots: FleetBot[] = [
      { id: "bot-1", name: "Atlas", model: "model-a" },
      { id: "bot-2", name: "Atlas Two", model: "model-a" },
    ];
    const applied: { botId: string; model: string }[] = [];
    const both = createFleetControl({
      listBots: () => bots,
      catalog: CATALOG,
      setModel: (botId, model) => {
        applied.push({ botId, model });
        return true;
      },
      notify: async () => {},
      dataDir: mkdtempSync(join(tmpdir(), "fleet-")),
      now: () => 1_000_000,
    });
    const result = await both.handleText("/model Atla model-b", "chat-1");
    expect(result.reply).toContain("matches more than one bot: Atlas, Atlas Two");
    expect(result.change?.status).toBe("refused");
    expect(applied).toEqual([]);
  });

  it("records a pending change when the applier cannot apply, and applies it later", async () => {
    const { control } = setup(() => false);
    const result = await control.handleText("/model Atlas model-b", "chat-1");
    expect(result.change?.status).toBe("pending");
    expect(result.reply).toContain("Change it in the app's model picker");
    expect(control.changes()).toHaveLength(1);
    expect(control.applyPending(result.change!.id)?.status).toBe("pending");
  });

  it("applies a pending change once an applier is wired", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fleet-"));
    let wired = false;
    const control = createFleetControl({
      listBots: () => BOTS,
      catalog: CATALOG,
      setModel: () => wired,
      notify: async () => {},
      dataDir: dir,
      now: () => 1_000_000,
    });
    const result = await control.handleText("/model Atlas model-b", "chat-1");
    expect(result.change?.status).toBe("pending");
    wired = true;
    const applied = control.applyPending(result.change!.id);
    expect(applied?.status).toBe("applied");
    expect(control.changes()[0]?.status).toBe("applied");
  });

  it("lists the fleet and the catalog over Telegram", async () => {
    const { control, sent } = setup();
    await control.handleText("/fleet", "chat-1");
    expect(sent[0]?.text).toBe("Fleet:\n- Atlas: model-a\n- Bee: model-a");
    await control.handleText("/models", "chat-1");
    expect(sent[1]?.text).toBe("Models I know:\n- model-a\n- model-b\n- model-c");
    await control.handleText("hello", "chat-1");
    expect(sent[2]?.text).toContain("I did not understand that.");
  });

  it("persists the change log to disk", async () => {
    const { control, dir } = setup();
    await control.handleText("/model Atlas model-b", "chat-1");
    const stored = JSON.parse(readFileSync(join(dir, "fleet-control-changes.json"), "utf8")) as { changes: { status: string }[] };
    expect(stored.changes).toHaveLength(1);
    expect(stored.changes[0]?.status).toBe("applied");
  });

  it("never throws when the Telegram confirmation fails", async () => {
    const control = createFleetControl({
      listBots: () => BOTS,
      catalog: CATALOG,
      setModel: () => true,
      notify: async () => { throw new Error("telegram down"); },
      dataDir: mkdtempSync(join(tmpdir(), "fleet-")),
      now: () => 1_000_000,
    });
    const result = await control.handleText("/model Atlas model-b", "chat-1");
    expect(result.change?.status).toBe("applied");
  });
});
