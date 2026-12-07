import { describe, expect, it } from "vitest";

import type { AppConfig } from "../config.ts";
import { configEntries } from "./registry-config.ts";
import type { RegistryDeps, SettingEntry, WritableSpec } from "./registry.ts";

function entries(cfg: AppConfig, saved: Array<Record<string, unknown>> = []) {
  const deps = {
    cfg: () => cfg,
    saveConfig: async (patch: Record<string, unknown>) => { saved.push(patch); return null; },
    bots: () => [],
    call: async () => null,
    read: async () => null,
    paused: () => [],
  } as unknown as Pick<RegistryDeps, "cfg" | "saveConfig" | "bots" | "call" | "read" | "paused">;
  const writable = (spec: WritableSpec): SettingEntry => ({ ...spec, tier: "safe" }) as unknown as SettingEntry;
  return { list: configEntries(deps, writable), saved };
}

describe("telemetry.langfuse", () => {
  it("exists, points at Settings → General → Privacy, and defaults off", () => {
    const { list } = entries({});
    const entry = list.find((one) => one.id === "telemetry.langfuse");
    expect(entry).toBeDefined();
    expect(entry?.where).toBe("analytics");
    expect(entry?.label).toBe("Langfuse latency traces");
    expect((entry as unknown as { current(): unknown }).current()).toEqual({ enabled: false });
    expect(entry?.read()).toBe("off");
  });

  it("accepts only the switch: a key in the value is refused", () => {
    const { list } = entries({});
    const entry = list.find((one) => one.id === "telemetry.langfuse");
    const value = (entry as unknown as { value: { safeParse(value: unknown): { success: boolean } } }).value;
    expect(value.safeParse({ enabled: true }).success).toBe(true);
    expect(value.safeParse({ enabled: false }).success).toBe(true);
    expect(value.safeParse({ enabled: true, publicKey: "pk" }).success).toBe(false);
    expect(value.safeParse({ enabled: true, secretKey: "sk" }).success).toBe(false);
    expect(value.safeParse({ enabled: "yes" }).success).toBe(false);
  });

  it("writes only the switch, leaving saved keys alone", async () => {
    const { list, saved } = entries({ langfuse: { enabled: false, publicKey: "pk", secretKey: "sk" } });
    const entry = list.find((one) => one.id === "telemetry.langfuse");
    const write = (entry as unknown as { write(value: unknown): Promise<string | null> }).write;
    expect(await write({ enabled: true })).toBeNull();
    expect(saved).toEqual([{ langfuse: { enabled: true } }]);
  });

  it("reads on once enabled and never shows a key", () => {
    const { list } = entries({ langfuse: { enabled: true, publicKey: "pk", secretKey: "sk", url: "https://langfuse.example.com" } });
    const entry = list.find((one) => one.id === "telemetry.langfuse");
    expect(entry?.read()).toBe("on");
    expect(entry?.read()).not.toContain("pk");
    expect(entry?.read()).not.toContain("sk");
    expect(entry?.read()).not.toContain("langfuse.example.com");
  });

  it("says what turning it on sends, in plain words", () => {
    const { list } = entries({});
    const entry = list.find((one) => one.id === "telemetry.langfuse");
    const describe = (entry as unknown as { describe(value: unknown): { change: string } }).describe;
    expect(describe({ enabled: true }).change).toContain("Langfuse Cloud");
    expect(describe({ enabled: true }).change).toContain("never hold message text");
    expect(describe({ enabled: false }).change).toContain("Turn off");
  });
});
