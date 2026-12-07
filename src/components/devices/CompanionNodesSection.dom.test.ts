// @vitest-environment happy-dom
// The companion nodes section over a stubbed fetch: what it lists, what its
// approve button calls, and what adding a paired phone as a node calls.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { CompanionNode } from "../../../packages/phone-protocol/src/companion-node.ts";
import { CompanionNodesSection } from "./CompanionNodesSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let requests: string[];

const NOW = Date.now();
const NODES: CompanionNode[] = [
  { id: "sess-1", label: "Pixel", registeredAt: NOW - 3_600_000, enabled: true, lastSeenAt: NOW - 60_000, lastReport: { online: true, batteryLevel: 0.61, reportedAt: NOW - 60_000 } },
];
const ACTIONS = [
  { id: "act-1", nodeId: "sess-1", kind: "notify", status: "awaiting-approval", detail: "Dinner is ready", requestedAt: NOW - 30_000, requestedBy: "owner" },
];
const SESSIONS = [
  { id: "sess-1", label: "Pixel", scopes: ["client"], lastSeenAt: NOW - 60_000 },
  { id: "sess-2", label: "Galaxy S24", scopes: ["client"], lastSeenAt: NOW - 120_000 },
];

beforeEach(() => {
  setLocale("en");
  requests = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input, "http://127.0.0.1").pathname;
    requests.push(`${init?.method ?? "GET"} ${path}`);
    if (path === "/api/companion-nodes") return Response.json({ nodes: NODES });
    if (path === "/api/companion-nodes/sess-1") return Response.json({ node: NODES[0], actions: ACTIONS });
    if (path === "/api/companion-nodes/sess-2") return Response.json({ node: null, actions: [] });
    if (path === "/api/auth/sessions") return Response.json({ sessions: SESSIONS, current: null });
    if (path === "/api/companion-nodes/sess-1/actions/act-1/approve" && init?.method === "POST") {
      ACTIONS[0]!.status = "approved";
      return Response.json({ action: ACTIONS[0] });
    }
    if (path === "/api/companion-nodes/sess-2/register" && init?.method === "POST") {
      NODES.push({ id: "sess-2", label: "Galaxy S24", registeredAt: NOW, enabled: true, lastSeenAt: null, lastReport: null });
      return Response.json({ node: NODES[1] });
    }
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
  ACTIONS[0]!.status = "awaiting-approval";
  NODES.splice(1);
  vi.unstubAllGlobals();
});

const settle = async () => { for (let i = 0; i < 12; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const $ = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T & HTMLElement>(selector);

describe("CompanionNodesSection", () => {
  it("lists the node with its report, the awaiting action, and the phone that is not a node yet", async () => {
    await act(async () => { root.render(createElement(CompanionNodesSection)); });
    await settle();
    expect(document.body.textContent).toContain("Companion nodes");
    expect(document.body.textContent).toContain("Pixel");
    expect(document.body.textContent).toContain("Battery 61%");
    expect(document.body.textContent).toContain("Dinner is ready");
    expect(document.body.textContent).toContain("Galaxy S24");
    expect(document.body.textContent).toContain("Use as a node");
    expect(requests).toContain("GET /api/companion-nodes");
    expect(requests).toContain("GET /api/companion-nodes/sess-1");
  });

  it("approves the awaiting action from its button", async () => {
    await act(async () => { root.render(createElement(CompanionNodesSection)); });
    await settle();
    const node = $("[data-companion-node=\"sess-1\"]")!;
    const approve = [...node.querySelectorAll("button")].find((button) => button.textContent === "Approve");
    expect(approve).toBeDefined();
    await act(async () => { approve!.click(); });
    await settle();
    expect(requests).toContain("POST /api/companion-nodes/sess-1/actions/act-1/approve");
  });

  it("registers the unregistered phone as a node from its button", async () => {
    await act(async () => { root.render(createElement(CompanionNodesSection)); });
    await settle();
    const use = [...document.body.querySelectorAll("button")].find((button) => button.textContent === "Use as a node");
    expect(use).toBeDefined();
    await act(async () => { use!.click(); });
    await settle();
    expect(requests).toContain("POST /api/companion-nodes/sess-2/register");
  });
});
