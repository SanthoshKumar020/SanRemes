import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  };
}

let local: ReturnType<typeof memoryStorage>;

// The module keeps a per-session choice, so each case loads a fresh copy over the same storage, as a relaunch would.
async function fresh() {
  vi.resetModules();
  return import("./interface-mode");
}

beforeEach(() => {
  local = memoryStorage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("window", new EventTarget());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Power mode", () => {
  it("defaults a fresh install to off and stores that once", async () => {
    const { readPowerMode, settlePowerMode, POWER_MODE_KEY } = await fresh();
    expect(readPowerMode()).toBe(false);
    settlePowerMode();
    expect(local.getItem(POWER_MODE_KEY)).toBe("0");
    expect((await fresh()).readPowerMode()).toBe(false);
  });

  it("turns on, and stays on across a relaunch", async () => {
    const { readPowerMode, setPowerMode, POWER_MODE_KEY } = await fresh();
    expect(readPowerMode()).toBe(false);
    setPowerMode(true);
    expect(readPowerMode()).toBe(true);
    expect(local.getItem(POWER_MODE_KEY)).toBe("1");
    expect((await fresh()).readPowerMode(), "after a relaunch").toBe(true);
  });

  it("keeps an explicit choice over the existing-install default", async () => {
    local.setItem("sanremes-skin", "midnight");
    (await fresh()).setPowerMode(false);
    expect((await fresh()).readPowerMode()).toBe(false);
  });

  it("still switches for the session when storage throws", async () => {
    const { setPowerMode, readPowerMode } = await fresh();
    local.setItem.mockImplementation(() => {
      throw new Error("quota");
    });
    setPowerMode(true);
    expect(readPowerMode()).toBe(true);
  });

  it("falls back to off when storage cannot be read at all", async () => {
    local.getItem.mockImplementation(() => {
      throw new Error("blocked");
    });
    const { readPowerMode, settlePowerMode } = await fresh();
    expect(() => settlePowerMode()).not.toThrow();
    expect(readPowerMode()).toBe(false);
  });
});

describe("migration from the retired mode", () => {
  it("maps a prior run with no stored mode to Power on, so an update hides nothing", async () => {
    local.setItem("sanremes-skin", "lagoon");
    const { readPowerMode, settlePowerMode, POWER_MODE_KEY } = await fresh();
    expect(readPowerMode()).toBe(true);
    settlePowerMode();
    expect(local.getItem(POWER_MODE_KEY)).toBe("1");
  });

  it("maps a stored Advanced on to Power on and removes the retired keys", async () => {
    local.setItem("sanremes-advanced-mode", "1");
    local.setItem("sanremes-new-look", "seen");
    local.setItem("sanremes-advanced-back", "due");
    const { readPowerMode, settlePowerMode, POWER_MODE_KEY, LEGACY_ADVANCED_MODE_KEY, LEGACY_NEW_LOOK_KEY, LEGACY_ADVANCED_BACK_KEY } = await fresh();
    expect(readPowerMode()).toBe(true);
    settlePowerMode();
    expect(local.getItem(POWER_MODE_KEY)).toBe("1");
    expect(local.getItem(LEGACY_ADVANCED_MODE_KEY)).toBe(null);
    expect(local.getItem(LEGACY_NEW_LOOK_KEY)).toBe(null);
    expect(local.getItem(LEGACY_ADVANCED_BACK_KEY)).toBe(null);
  });

  it("maps a stored Advanced off to Power off", async () => {
    local.setItem("sanremes-advanced-mode", "0");
    const { readPowerMode, settlePowerMode, POWER_MODE_KEY } = await fresh();
    expect(readPowerMode()).toBe(false);
    settlePowerMode();
    expect(local.getItem(POWER_MODE_KEY)).toBe("0");
  });

  it("maps the retired look notice's states: due or seen was Advanced, none was not", async () => {
    for (const [look, power] of [["due", true], ["seen", true], ["none", false]] as const) {
      vi.resetModules();
      local.clear();
      local.setItem("sanremes-new-look", look);
      expect((await fresh()).readPowerMode(), look).toBe(power);
    }
  });

  it("lets an explicit Power choice win over the retired key", async () => {
    local.setItem("sanremes-power-mode", "0");
    local.setItem("sanremes-advanced-mode", "1");
    expect((await fresh()).readPowerMode()).toBe(false);
  });

  it("never resets the device settings the retired mode could change", async () => {
    local.setItem("sanremes-advanced-mode", "1");
    for (const [key, value] of Object.entries({
      "sanremes-font": "geist", "sanremes-chat-width": "wide", "sanremes-show-threads": "1",
      "sanremes-show-run-card": "1", "sanremes-web-panels": "[]",
      "sanremes.sidebarToolsLayout": "toolbar", "sanremes.pinnedCircles": "1", "sanremes.universalPins": "1",
    })) local.setItem(key, value);
    (await fresh()).settlePowerMode();
    for (const key of ["sanremes-font", "sanremes-chat-width", "sanremes-show-threads", "sanremes-show-run-card",
      "sanremes-web-panels", "sanremes.sidebarToolsLayout", "sanremes.pinnedCircles", "sanremes.universalPins"]) {
      expect(local.getItem(key), key).not.toBe(null);
    }
  });
});
