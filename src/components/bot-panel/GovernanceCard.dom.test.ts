// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Bot } from "@/state/store";
import type { ScopeManifest } from "@/lib/governance";
import { GovernanceCard } from "./GovernanceCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BOT = { id: "b1", name: "Scout", color: "green", threadId: "t1", messages: [] } as unknown as Bot;

const MANIFEST: ScopeManifest = {
  botId: "b1",
  version: 1,
  intent: "Triage the inbox",
  classes: { shell: "deny", "file-write": "ask", "file-delete": "deny", "computer-use": "ask", send: "ask", network: "ask", read: "allow", other: "ask" },
  labels: { "/tmp/inbox": "internal" },
  updatedAt: "2026-12-02T10:00:00.000Z",
};

let host: HTMLDivElement;
let root: Root;
let calls: { method: string; path: string; body?: unknown }[];

beforeEach(() => {
  setLocale("en");
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(String(input), "http://127.0.0.1");
    calls.push({ method: init?.method ?? "GET", path: url.pathname + url.search, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.pathname === "/api/governance/scope" && (init?.method ?? "GET") === "PUT") {
      const body = JSON.parse(String(init?.body)) as { manifest: ScopeManifest };
      return Response.json({ manifest: { ...body.manifest, updatedAt: "2026-12-02T11:00:00.000Z" } });
    }
    if (url.pathname === "/api/governance/scope") return Response.json({ manifest: MANIFEST });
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
const click = async (element: HTMLElement | null) => { await act(async () => { element!.click(); }); await settle(); };

async function render() {
  await act(async () => { root.render(createElement(GovernanceCard, { bot: BOT })); });
  await settle();
}

describe("GovernanceCard", () => {
  it("loads the bot's scope: each class verdict, the intent and the data labels", async () => {
    await render();
    expect($("[data-panel-card=governance]")?.textContent).toContain("Governance");
    expect($("[data-governance-class-shell=deny]")?.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-governance-class-read=allow]")?.getAttribute("aria-pressed")).toBe("true");
    expect(($("input[aria-label='Session intent']") as HTMLInputElement)?.value).toBe("Triage the inbox");
    expect($("[data-governance-label='/tmp/inbox']")?.textContent).toContain("internal");
    expect(($("[data-panel-action=governance-save]") as HTMLButtonElement)?.disabled).toBe(true);
  });

  it("asks for one explicit confirm before saving a more permissive verdict, then saves it", async () => {
    await render();
    await click($("[data-governance-class-shell=allow]"));
    expect(($("[data-panel-action=governance-save]") as HTMLButtonElement)?.disabled).toBe(false);
    await click($("[data-panel-action=governance-save]"));
    expect(document.body.textContent).toContain("This loosens what Scout may do");
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    await click([...document.body.querySelectorAll("button")].find((button) => button.textContent === "Save anyway") ?? null);
    const put = calls.find((call) => call.method === "PUT");
    expect(put).toBeDefined();
    expect(put?.path).toBe("/api/governance/scope");
    expect((put!.body as { manifest: ScopeManifest }).manifest.classes.shell).toBe("allow");
    expect(document.body.textContent).toContain("Saved");
  });

  it("saves a stricter verdict at once, with no confirm step", async () => {
    await render();
    await click($("[data-governance-class-read=deny]"));
    await click($("[data-panel-action=governance-save]"));
    expect(document.body.textContent).not.toContain("This loosens what Scout may do");
    const put = calls.find((call) => call.method === "PUT");
    expect(put).toBeDefined();
    expect((put!.body as { manifest: ScopeManifest }).manifest.classes.read).toBe("deny");
  });
});
