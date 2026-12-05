// Switching the model of a live ACP turn, against the scripted ACP peer.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureDirs } from "../../config.ts";
import type { ProviderInstance } from "../../contracts.ts";
import { removeTempDir } from "../../testing/cleanup.ts";
import { recordEvents, type EventRecorder } from "../../testing/events.ts";
import { createAcpDriver, type AcpSupport } from "./core.ts";

const FAKE_CLI = join(dirname(fileURLToPath(import.meta.url)), "../../testing/fake-acp-cli.ts");

const SUPPORT: AcpSupport = {
  driverKind: "liveSwitchTest",
  displayName: "Live Switch Test",
  models: { default: "m-one", options: [{ id: "m-one", label: "One" }, { id: "m-two", label: "Two" }] },
  defaultCli: "fake-live-switch",
  nativeSource: "test.acp",
  loginNote: "never reached",
  selectModel: { configId: "model" },
  spawnArgs: () => [],
  pickAuthMethod: () => null,
  authFailure: "continue",
  isAuthenticated: () => true,
};
const Driver = createAcpDriver(SUPPORT);

let scratch: string;
let instance: ProviderInstance | undefined;
let recorder: EventRecorder | undefined;

const gate = () => join(scratch, "finish.gate");
const started = () => join(scratch, "started");
const dump = () => join(scratch, "dump");

beforeEach(() => {
  ensureDirs();
  scratch = mkdtempSync(join(tmpdir(), "sanremes-acp-switch-"));
  process.env.FAKE_ACP_MODE = "echo-gated";
  process.env.FAKE_ACP_MODELS = "m-one,m-two";
  process.env.FAKE_ACP_GATE_FILE = gate();
  process.env.FAKE_ACP_STARTED_FILE = started();
  process.env.FAKE_ACP_DUMP = dump();
});

afterEach(async () => {
  recorder?.stop();
  await instance?.dispose();
  instance = undefined;
  recorder = undefined;
  for (const name of ["FAKE_ACP_MODE", "FAKE_ACP_MODELS", "FAKE_ACP_GATE_FILE", "FAKE_ACP_STARTED_FILE", "FAKE_ACP_DUMP", "FAKE_ACP_MODEL_STICKS"]) delete process.env[name];
  await removeTempDir(scratch);
});

const start = async () => {
  instance = await Driver.create({
    instanceId: "live-switch-test",
    displayName: "Live Switch Test",
    environment: {},
    enabled: true,
    config: { cli: FAKE_CLI, fullAuto: false },
  });
  recorder = recordEvents(instance.adapter);
  return instance;
};

const threadId = "switch-thread";

const liveTurn = async () => {
  const { turnId } = await instance!.adapter.sendTurn({ threadId, text: "Build the report.", cwd: scratch });
  await vi.waitFor(() => expect(existsSync(started())).toBe(true), { timeout: 10_000 });
  return turnId;
};

const finishTurn = async (turnId: string) => {
  writeFileSync(gate(), "finish");
  return recorder!.until((event) => event.turnId === turnId && event.type === "turn.completed");
};

const configCalls = (): Array<{ method: string; params: Record<string, unknown> }> => existsSync(`${dump()}.config.json`)
  ? JSON.parse(readFileSync(`${dump()}.config.json`, "utf8")) as Array<{ method: string; params: Record<string, unknown> }>
  : [];

describe("ACP mid-turn model switch (fake CLI)", () => {
  it("switches the live session to the new model and the turn finishes on it", async () => {
    await start();
    const turnId = await liveTurn();
    await expect(instance!.adapter.switchModel!("switch-thread", "m-two")).resolves.toBe("switched");
    expect(configCalls()).toContainEqual({ method: "session/set_config_option",
      params: expect.objectContaining({ configId: "model", value: "m-two" }) });
    const done = await finishTurn(turnId);
    expect(done).toMatchObject({ ok: true });
  }, 20_000);

  it("refuses when the agent keeps the old model", async () => {
    process.env.FAKE_ACP_MODEL_STICKS = "1";
    await start();
    const turnId = await liveTurn();
    await expect(instance!.adapter.switchModel!("switch-thread", "m-two")).resolves.toBe("refused");
    const done = await finishTurn(turnId);
    expect(done).toMatchObject({ ok: true });
  }, 20_000);

  it("refuses once the turn has settled", async () => {
    await start();
    const turnId = await liveTurn();
    const done = await finishTurn(turnId);
    expect(done).toMatchObject({ ok: true });
    await expect(instance!.adapter.switchModel!("switch-thread", "m-two")).resolves.toBe("refused");
  }, 20_000);
});
