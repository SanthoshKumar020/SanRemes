// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { GovernanceDecisionRow } from "@/lib/governance";
import { SettingsLook } from "./SettingsPrimitives";
import { GovernanceAuditSettings } from "./GovernanceAuditSettings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROWS: GovernanceDecisionRow[] = [
  { at: "2026-12-02T10:00:00.000Z", threadId: "t1", requestId: "r1", botId: "b1", botName: "Scout", tool: "Bash",
    summary: "Ran the inbox triage", decision: "user-approved", source: "user", intent: "Triage the inbox",
    model: "claude-sonnet-4-5", provider: "anthropic", promptTokens: 1200, completionTokens: 300 },
  { at: "2026-12-02T09:00:00.000Z", threadId: "t1", requestId: "r2", botId: "b1", botName: "Scout", tool: "Write",
    summary: "Wrote outside the folder", decision: "auto-denied", source: "level", rule: "no-write-outside-folder" },
  { at: "2026-12-02T08:00:00.000Z", threadId: "t2", requestId: "r3", botId: "b2", botName: "Archivist", tool: "WebFetch",
    summary: "Fetched a page", decision: "card-shown", source: "question" },
];

let host: HTMLDivElement;
let root: Root;
let verify: { verified: boolean; entriesChecked: number; firstBadIndex: number | null };

beforeEach(() => {
  setLocale("en");
  verify = { verified: true, entriesChecked: 42, firstBadIndex: null };
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(String(input), "http://127.0.0.1");
    if (url.pathname === "/api/decisions") return Response.json({ decisions: ROWS, total: 3 });
    if (url.pathname === "/api/governance/audit-verify") return Response.json(verify);
    return Response.json({ error: "no route" }, { status: 404 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const settle = async () => { for (let i = 0; i < 12; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const $ = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T & HTMLElement>(selector);
const change = async (element: HTMLElement | null, value: string) => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")!.set!;
    setter.call(element, value);
    element!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

async function render() {
  await act(async () => {
    root.render(createElement(SettingsLook.Provider, { value: true }, createElement(GovernanceAuditSettings)));
  });
  await settle();
}

describe("GovernanceAuditSettings", () => {
  it("shows the hash-chain status, every decision, and the model, tokens and intent behind a turn", async () => {
    await render();
    const block = $("[data-settings-block=governance-audit]")!;
    expect(block.textContent).toContain("Governance audit");
    expect(block.textContent).toContain("Verified · 42 entries checked");
    expect(block.textContent).toContain("Ran the inbox triage");
    expect(block.textContent).toContain("claude-sonnet-4-5 · anthropic");
    expect(block.textContent).toContain("1200 tokens in · 300 out");
    expect(block.textContent).toContain("Intent: Triage the inbox");
    expect(block.textContent).toContain("Wrote outside the folder");
    expect(block.querySelectorAll("[data-audit-entry]").length).toBe(3);
  });

  it("filters by bot and by decision", async () => {
    await render();
    await change($("select[aria-label='Bot']"), "b2");
    expect(document.body.querySelectorAll("[data-audit-entry]").length).toBe(1);
    expect(document.body.textContent).toContain("Fetched a page");
    await change($("select[aria-label='Bot']"), "");
    await change($("select[aria-label='Decision']"), "denied");
    expect(document.body.querySelectorAll("[data-audit-entry]").length).toBe(1);
    expect(document.body.textContent).toContain("Wrote outside the folder");
  });

  it("says where the hash chain broke", async () => {
    verify = { verified: false, entriesChecked: 42, firstBadIndex: 7 };
    await render();
    expect(document.body.textContent).toContain("Broken at entry 7");
  });
});
