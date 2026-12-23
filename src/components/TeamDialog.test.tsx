// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { initialState, StoreProvider, type Bot } from "@/state/store";
import { TeamDialog } from "./TeamDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (id: string, extra: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-thread`, name: id, title: "", description: "", notifications: true,
  color: "green", unread: false, modelSelection: { instanceId: "fake", model: "m" }, messages: [], ...extra,
});

const WARNING = "Moving changes who they can work with and which shared instructions they read. Their chats stay with them.";

let host: HTMLDivElement, root: Root | null = null;
async function show(props: { section?: string; rename?: boolean }) {
  root = createRoot(host);
  await act(async () => { root!.render(createElement(StoreProvider, null, createElement(TeamDialog, { ...props, onClose: () => {} }))); });
  return document.querySelector('[role="dialog"]') as HTMLElement;
}
const toggle = async (dialog: HTMLElement, name: string) => {
  const row = dialog.querySelector(`[role="checkbox"][aria-label="${name}"]`) as HTMLElement;
  await act(async () => { row.click(); });
};

beforeEach(() => {
  setLocale("en");
  initialState.bots = [bot("atlas"), bot("bea", { section: "Sales" })];
  host = document.createElement("div"); document.body.append(host);
});
afterEach(async () => {
  await act(async () => root?.unmount()); root = null; host.remove();
  initialState.bots = [];
});

describe("the department dialog's move warning", () => {
  it("stays out of an empty create, and appears once a bot is picked to move in", async () => {
    const dialog = await show({});
    expect(dialog.textContent).toContain("Start empty, or choose existing bots to move here.");
    expect(dialog.textContent).not.toContain(WARNING);
    await toggle(dialog, "atlas");
    expect(dialog.textContent).toContain(WARNING);
  });

  it("stays out of managing until a bot is added or removed", async () => {
    const dialog = await show({ section: "Sales" });
    expect(dialog.textContent).toContain("Checked bots belong to this department. Uncheck a bot to move it to General.");
    expect(dialog.textContent).not.toContain(WARNING);
    await toggle(dialog, "bea");
    expect(dialog.textContent).toContain(WARNING);
  });

  it("stays out of moving to General until a bot is picked", async () => {
    const dialog = await show({ section: "" });
    expect(dialog.textContent).toContain("Choose existing bots to move here.");
    expect(dialog.textContent).not.toContain(WARNING);
    await toggle(dialog, "bea");
    expect(dialog.textContent).toContain(WARNING);
  });
});
