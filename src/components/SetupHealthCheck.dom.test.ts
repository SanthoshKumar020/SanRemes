// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { SetupHealthCheck } from "./SetupHealthCheck";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const calls = vi.hoisted(() => [] as Array<{ path: string; init?: unknown }>);
const report = vi.hoisted(() => ({
  counts: { checked: 5, problems: 3, fixed: 0, blocking: 0 },
  groups: [
    { id: "server", checks: [{ id: "folders", title: "Folders", status: "ok", summary: "All folders are present.", fixable: false }] },
    { id: "ai-key", checks: [
      { id: "secret-modes", title: "Secret modes", status: "ok", summary: "No key is stored in a mode it should not be.", fixable: false },
      { id: "provider", title: "Default AI", status: "problem", summary: "No AI is configured: no default model, no provider key and no custom endpoint.", fixable: false, instruction: "Connect an AI in Settings → AI models → Providers — sign in with Copilot, Claude or ChatGPT, or add a Groq API key — then pick it as the default model." },
      { id: "tools", title: "Tools", status: "problem", summary: "notes runs /definitely/not/a/program, which is not installed on this computer.", fixable: false, instruction: "Fix or remove the broken servers in Plugins → MCP servers. A local server's program must be installed on this computer; a remote one needs its URL and sign-in." },
    ] },
    { id: "apps", checks: [{ id: "registry", title: "Registry", status: "problem", summary: "The registry has a duplicate entry.", fixable: true }] },
  ],
}));
vi.mock("@/state/store", () => ({
  api: async (path: string, init?: unknown) => {
    calls.push({ path, init });
    if (path === "/api/setup-health/fix") {
      return { ...report, counts: { checked: 5, problems: 2, fixed: 1, blocking: 0 },
        groups: report.groups.map((group) => ({ ...group, checks: group.checks.map((check) => check.id === "registry"
          ? { ...check, status: "fixed", fixed: "Removed the duplicate entry." } : check) })),
        fixed: { id: "registry", title: "Registry", status: "fixed", summary: "The registry has a duplicate entry.", fixable: false, fixed: "Removed the duplicate entry." } };
    }
    return report;
  },
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  calls.length = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render() {
  await act(async () => root.render(createElement(SetupHealthCheck)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

it("shows the three groups with the problem check's Fix button, and reports the fix", async () => {
  await render();
  expect(host.textContent).toContain("Setup health check");
  expect(host.textContent).toContain("Server");
  expect(host.textContent).toContain("AI key");
  expect(host.textContent).toContain("Apps");
  expect(host.textContent).toContain("3 of 5 checks need attention.");
  const fix = [...host.querySelectorAll("button")].find((button) => button.textContent === "Fix");
  expect(fix).toBeDefined();
  await act(async () => fix!.click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(calls.map((call) => call.path)).toEqual(["/api/setup-health", "/api/setup-health/fix"]);
  expect(host.textContent).toContain("2 of 5 checks need attention.");
  expect(host.textContent).toContain("Fixed: Removed the duplicate entry.");
});

it("shows the unfixable provider and tools problems with their guidance and no Fix button", async () => {
  await render();
  expect(host.textContent).toContain("Default AI");
  expect(host.textContent).toContain("No AI is configured: no default model, no provider key and no custom endpoint.");
  expect(host.textContent).toContain("Connect an AI in Settings → AI models → Providers");
  expect(host.textContent).toContain("Tools");
  expect(host.textContent).toContain("notes runs /definitely/not/a/program, which is not installed on this computer.");
  expect(host.textContent).toContain("Fix or remove the broken servers in Plugins → MCP servers.");
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons).toHaveLength(1);
  expect(buttons[0]!.getAttribute("aria-label")).toBe("Fix Registry");
});
