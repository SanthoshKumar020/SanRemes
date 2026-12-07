// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EngineLimit } from "../../shared/limit-reset";
import type { Bot, InstanceInfo } from "@/state/store";

const fixture = vi.hoisted(() => ({
  dispatch: vi.fn(), openBotSettings: vi.fn(), api: vi.fn(async (..._args: unknown[]) => ({})),
  state: { instances: [] as InstanceInfo[], bots: [] as Bot[] },
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, useStore: () => ({ dispatch: fixture.dispatch, state: fixture.state }), api: (...args: unknown[]) => fixture.api(...args) };
});
vi.mock("./bot-panel/panel-link", () => ({ openBotSettings: (...args: unknown[]) => fixture.openBotSettings(...args) }));

const { setLocale } = await import("@/lib/i18n");
const limits = await import("@/lib/limit-resets");
const { ComposerLimitWarning } = await import("./ComposerLimitWarning");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.now();
const RESET = NOW + 5 * 3_600_000;
const engine = (used: number | null, blocked = false, id = "claude"): EngineLimit =>
  ({ engine: id, name: "Claude", driver: "claude", window: "5-hour", usedPercent: used, resetsAt: RESET, blocked });
const copilot = (over: Partial<InstanceInfo> = {}): InstanceInfo => ({
  instanceId: "githubCopilot", driverKind: "copilotAgent", displayName: "Copilot",
  snapshot: { state: "available", authenticated: true },
  models: { default: "gpt-5", options: [{ id: "gpt-5", label: "GPT-5" }] },
  ...over,
} as unknown as InstanceInfo);
const botFixture = (over: Partial<Bot> = {}): Bot => ({
  id: "bot-1", threadId: "t1", modelSelection: { instanceId: "claude", model: "claude-opus" }, tasks: [],
  ...over,
} as unknown as Bot);
const setModel = { type: "setModel", botId: "bot-1", threadId: "t1", updateBotDefault: true,
  selection: { instanceId: "githubCopilot", model: "gpt-5" } };

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
function render(engineId: string | undefined, botId = "bot-1", threadId = "t1") {
  flushSync(() => root.render(createElement(ComposerLimitWarning, { engine: engineId, botId, threadId })));
}

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  fixture.dispatch.mockReset();
  fixture.openBotSettings.mockReset();
  fixture.api.mockReset();
  fixture.api.mockResolvedValue({});
  fixture.state.instances = [copilot()];
  fixture.state.bots = [botFixture()];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  const { act } = await import("react");
  await act(async () => root.unmount());
  host.remove();
});

describe("ComposerLimitWarning", () => {
  it("warns before the limit, with the reset time and a one-click switch to Copilot Free", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("claude");
    expect(text()).toContain("Claude: 92% used");
    expect(text()).toContain(limits.resetTime(RESET));
    click(button("Switch AI"));
    expect(fixture.dispatch).toHaveBeenCalledWith(setModel);
    expect(fixture.openBotSettings).not.toHaveBeenCalled();
  });

  it("opens model settings and says why when Copilot Free isn't set up", () => {
    fixture.state.instances = [];
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("claude");
    click(button("Switch AI"));
    expect(fixture.dispatch).not.toHaveBeenCalledWith(setModel);
    expect(fixture.openBotSettings).toHaveBeenCalledWith(fixture.dispatch, "model");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "notice", notice: { kind: "note", botName: null,
      text: "Copilot Free isn't set up — pick another AI in model settings." } });
  });

  it("opens model settings instead of switching when the bot already runs on Copilot Free", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92, false, "githubCopilot")] });
    render("githubCopilot");
    click(button("Switch AI"));
    expect(fixture.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "setModel" }));
    expect(fixture.openBotSettings).toHaveBeenCalledWith(fixture.dispatch, "model");
  });

  it("opens model settings instead of switching when the switch needs confirmation", () => {
    fixture.state.bots = [botFixture({ approvalMode: "custom" })];
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("claude");
    click(button("Switch AI"));
    expect(fixture.dispatch).not.toHaveBeenCalledWith(setModel);
    expect(fixture.openBotSettings).toHaveBeenCalledWith(fixture.dispatch, "model");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "notice", notice: { kind: "note", botName: null,
      text: "Switching this bot needs confirmation — pick Copilot Free in model settings." } });
  });

  it("warns at the limit instead of the percent", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(100, true)] });
    render("claude");
    expect(text()).toContain("Claude: at its limit");
    expect(text()).toContain(limits.resetTime(RESET));
    expect(button("Switch AI")).not.toBeNull();
  });

  it("stays silent while there is plenty left, when the AI reports no usage, and for another engine", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(40)] });
    render("claude");
    expect(text()).toBe("");
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(null)] });
    render("claude");
    expect(text()).toBe("");
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("codex");
    expect(text()).toBe("");
    render(undefined);
    expect(text()).toBe("");
  });
});
