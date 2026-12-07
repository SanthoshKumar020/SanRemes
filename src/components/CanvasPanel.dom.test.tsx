// @vitest-environment happy-dom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  state: {
    computerOpen: false, settingsOpen: false, inspectorOpen: false, activityOpen: false, activeView: "chat",
    bots: [] as unknown[], groups: [] as unknown[],
  },
  dispatched: [] as unknown[],
}));
vi.mock("@/state/store", async (original) => ({ ...await original<typeof import("@/state/store")>(), useStore: () => ({ state: fixture.state, dispatch: () => {} }) }));
vi.mock("@/state/store-ref", () => ({ useOptionalStoreRef: () => ({ dispatch: (action: unknown) => fixture.dispatched.push(action), state: () => fixture.state }) }));
vi.mock("@/state/store-select", async (original) => ({ ...await original<typeof import("@/state/store-select")>(), useStoreDispatch: () => (action: unknown) => fixture.dispatched.push(action) }));

const { closeCanvasPanel, closeFilePreview } = await import("@/lib/file-preview");
const { SIDEBAR_AND_PANEL_FIT } = await import("@/lib/use-media-query");
const { CanvasPanelToggle } = await import("./CanvasPanelToggle");
const { FilePreviewPanel } = await import("./FilePreviewPanel");
await import("./MarkdownFilePreview");

const TURN_MESSAGES = [
  { id: "u1", role: "user", kind: "text", text: "write a plan", at: 1, turnId: "turn-1" },
  { id: "m1", role: "bot", kind: "text", text: "here", at: 2, turnId: "turn-1", attachments: [{ kind: "file", path: "/workspace/observing-plan.md", mime: "text/markdown", name: "observing-plan.md" }] },
  { id: "m2", role: "bot", kind: "text", text: "and a page", at: 3, turnId: "turn-1", attachments: [{ kind: "file", path: "/workspace/page.html", mime: "text/html", name: "page.html" }] },
];
const NO_ARTIFACT_MESSAGES = [
  { id: "u1", role: "user", kind: "text", text: "hello", at: 1, turnId: "turn-1" },
  { id: "m1", role: "bot", kind: "text", text: "hi", at: 2, turnId: "turn-1" },
];
let host: HTMLDivElement, root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === SIDEBAR_AND_PANEL_FIT, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("# Observing plan\n\nBring a red flashlight.")));
  fixture.state = {
    computerOpen: false, settingsOpen: false, inspectorOpen: false, activityOpen: false, activeView: "chat",
    bots: [{ id: "b1", threadId: "t1", messages: TURN_MESSAGES }],
    groups: [],
  };
  fixture.dispatched.length = 0;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});

afterEach(async () => {
  await act(async () => { closeCanvasPanel(); closeFilePreview(); root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
});

async function render(messages: unknown[] = TURN_MESSAGES) {
  await act(async () => root.render(createElement(Fragment, null,
    createElement("main", { "data-look": "chat" }, createElement(CanvasPanelToggle, { messages: messages as never, threadId: "t1" })),
    createElement(FilePreviewPanel, { threadId: "t1" }),
  )));
}

const toggle = () => host.querySelector<HTMLButtonElement>("button[aria-label=\"Show this turn's artifacts\"], button[aria-label=\"Hide artifacts\"]");
const pane = () => host.querySelector<HTMLElement>("aside[data-canvas-panel]");

describe("the canvas toggle and panel", () => {
  it("shows no toggle when the turn has no artifacts", async () => {
    await render(NO_ARTIFACT_MESSAGES);
    expect(toggle()).toBeNull();
    expect(pane()).toBeNull();
  });

  it("opens the turn's artifacts and switches between them", async () => {
    await render();
    expect(toggle()?.getAttribute("aria-label")).toBe("Show this turn's artifacts");
    await act(async () => toggle()!.click());
    await vi.waitFor(() => expect(pane()).not.toBeNull());
    expect(pane()?.textContent).toContain("observing-plan.md");
    expect(pane()?.textContent).toContain("page.html");
    await act(async () => host.querySelector<HTMLButtonElement>("button[title=\"observing-plan.md\"]")!.click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("Bring a red flashlight."));
    expect(host.querySelector("aside h2")?.textContent).toBe("observing-plan.md");
    await act(async () => host.querySelector<HTMLButtonElement>("button[title=\"page.html\"]")!.click());
    await vi.waitFor(() => expect(host.querySelector("aside h2")?.textContent).toBe("page.html"));
    await act(async () => host.querySelector<HTMLButtonElement>("button[aria-label=\"Close preview\"]")!.click());
    expect(pane()).toBeNull();
  });

  it("closes the panel from the toggle", async () => {
    await render();
    await act(async () => toggle()!.click());
    await vi.waitFor(() => expect(pane()).not.toBeNull());
    expect(toggle()?.getAttribute("aria-label")).toBe("Hide artifacts");
    await act(async () => toggle()!.click());
    expect(pane()).toBeNull();
  });
});
