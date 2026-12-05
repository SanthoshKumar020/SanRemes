// @vitest-environment happy-dom
// The busy model menu in a real DOM: the model switch it offers while a turn runs.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Bot, InstanceInfo } from "@/state/store";

const fixture = vi.hoisted(() => ({
  instances: [] as InstanceInfo[],
  dispatch: vi.fn(),
  switchThreadModel: vi.fn(async (..._args: unknown[]) => ({ applied: "live", selection: { instanceId: "claude", model: "claude-sonnet-5-5" }, effortDropped: false })),
}));
vi.mock("@/state/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/state/store")>()),
  useStore: () => ({
    state: { instances: fixture.instances, bots: [], modelVariantSessions: {}, config: {} },
    dispatch: fixture.dispatch,
    refreshInstances: () => Promise.resolve(),
    refreshModels: () => Promise.resolve(),
  }),
}));
vi.mock("@/lib/model-switch", () => ({ switchThreadModel: (...args: unknown[]) => fixture.switchThreadModel(...args) }));
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => false, setPowerMode: () => {} }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("./Avatar", () => ({ BotAvatar: () => null }));

const { BusyModelMenu } = await import("./ModelPickerBusyMenu");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Option = InstanceInfo["models"]["options"][number];
const claude = (options: Option[]): InstanceInfo => ({
  instanceId: "claude", driverKind: "claudeAgent", displayName: "Claude", access: "subscription",
  snapshot: { state: "available", version: "2.1.300", authenticated: true },
  models: { default: options[0]!.id, options },
  capabilities: { effortLevels: ["low", "medium", "high"] },
});
const three: Option[] = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
];
const scout = (model = "claude-opus-5-5"): Bot => ({
  id: "scout", threadId: "thread-scout", name: "Scout", title: "", description: "", notifications: true,
  color: "green", unread: false, messages: [],
  modelSelection: { instanceId: "claude", model },
  tasks: [{ threadId: "thread-scout", title: "Work", createdAt: 1, modelSelection: { instanceId: "claude", model }, followsBotModel: false }],
} as unknown as Bot);

let host: HTMLDivElement;
let root: Root;
const render = (bot = scout()) => flushSync(() => root.render(createElement(BusyModelMenu, { bot, threadId: bot.threadId, updateBotDefault: false, variants: false })));
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const modelSelect = () => host.querySelector<HTMLSelectElement>('select[aria-label="Model"]')!;
const changeSelect = (select: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
  flushSync(() => select.dispatchEvent(new Event("change", { bubbles: true })));
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  fixture.instances = [claude(three)];
  fixture.dispatch.mockReset();
  fixture.switchThreadModel.mockReset();
  fixture.switchThreadModel.mockImplementation(async () => ({ applied: "live", selection: { instanceId: "claude", model: "claude-sonnet-5-5" }, effortDropped: false }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  const { act } = await import("react");
  await act(async () => root.unmount());
  host.remove();
});

describe("BusyModelMenu", () => {
  it("lists the running engine's models and notes the switch is live", () => {
    render();
    expect(modelSelect().value).toBe("claude-opus-5-5");
    expect([...modelSelect().options].map((option) => option.textContent)).toEqual(["Claude Opus 5.5", "Claude Sonnet 5.5", "Claude Haiku 5.5"]);
    expect(host.textContent).toContain("Switches the running turn to this model.");
  });

  it("switches the running turn and patches the thread locally", async () => {
    render();
    changeSelect(modelSelect(), "claude-sonnet-5-5");
    await settle();
    expect(fixture.switchThreadModel).toHaveBeenCalledWith("scout", "thread-scout", { instanceId: "claude", model: "claude-sonnet-5-5" });
    const patched = fixture.dispatch.mock.calls.map(([action]) => action).find((action) => action.type === "botPatched");
    expect(patched?.bot.tasks).toEqual([
      expect.objectContaining({ threadId: "thread-scout", modelSelection: { instanceId: "claude", model: "claude-sonnet-5-5" }, followsBotModel: false }),
    ]);
  });

  it("shows a failed switch instead of patching", async () => {
    fixture.switchThreadModel.mockRejectedValueOnce(new Error("Confirm switching this model with Ask permissions first (resetApprovalToAsk)"));
    render();
    changeSelect(modelSelect(), "claude-sonnet-5-5");
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Confirm switching this model with Ask permissions first");
    expect(fixture.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "botPatched" }));
  });
});
