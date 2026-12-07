// @vitest-environment happy-dom
// The Create panel: five creation types, Craft Studio, the template library and the
// Creative Suite, each starting the bot's existing flow in the open chat's composer.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";

const leadComposerDraft = vi.hoisted(() => vi.fn());
const draftState = vi.hoisted(() => ({
  state: {
    activeView: "chat",
    selectedId: "b1",
    groups: [],
    bots: [{ id: "b1", threadId: "t1" }],
  },
}));

vi.mock("@/lib/drafts", () => ({ leadComposerDraft }));
vi.mock("@/state/store", () => ({ useStore: () => ({ state: draftState.state }) }));
vi.mock("@/lib/mcp-servers", () => ({ useMcpServers: () => ({ servers: [], error: false, refresh: async () => [] }) }));

const { CreatePanel, openCreatePanel } = await import("./CreatePanel");

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  leadComposerDraft.mockClear();
  draftState.state = { activeView: "chat", selectedId: "b1", groups: [], bots: [{ id: "b1", threadId: "t1" }] };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => root.render(createElement(CreatePanel)));
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes(label));
const click = (label: string) => {
  const target = button(label);
  expect(target, `button ${label}`).toBeDefined();
  flushSync(() => target!.click());
};
const typeInto = (selector: string, value: string) => {
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  expect(field, selector).toBeDefined();
  const proto = field!.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
  flushSync(() => field!.dispatchEvent(new Event("input", { bubbles: true })));
};
const open = (view?: "create" | "craft" | "templates" | "suite") => {
  flushSync(() => openCreatePanel(view ? { view } : {}));
};

describe("Create view", () => {
  it("lists all five creation types", () => {
    open();
    for (const label of ["Image", "Video", "Document", "Spreadsheet", "Whiteboard"]) {
      expect(text()).toContain(label);
    }
  });

  it("starts image generation in the open chat's composer", () => {
    open();
    typeInto("#clarity-prompt", "a red kite over the sea");
    click("Start in chat");
    expect(leadComposerDraft).toHaveBeenCalledWith("bot:b1:t1", "Generate an image: a red kite over the sea");
    expect(text()).not.toContain("What should it be about?");
  });

  it("prefills the pitch preset: slides template, title and deck outline", () => {
    open();
    click("Pitch deck");
    expect(text()).toContain("Template: Slides");
    expect((host.querySelector("#clarity-title") as HTMLInputElement).value).toBe("Pitch");
    expect((host.querySelector("#clarity-prompt") as HTMLTextAreaElement).value).toContain("short pitch deck");
    click("Start in chat");
    expect(leadComposerDraft).toHaveBeenCalledWith(
      "bot:b1:t1",
      'Make a presentation titled "Pitch". A short pitch deck: the problem, the idea, why now, and what happens next.',
    );
  });

  it("prefills the social preset as an image with no title field", () => {
    open();
    click("Social post");
    expect((host.querySelector("#clarity-prompt") as HTMLTextAreaElement).value).toContain("square image for a social post");
    expect(host.querySelector("#clarity-title")).toBeNull();
  });

  it("asks for an open chat instead of starting", () => {
    draftState.state = { activeView: "home", selectedId: "", groups: [], bots: [] };
    open();
    expect(text()).toContain("Open a chat first");
    expect(button("Start in chat")?.disabled).toBe(true);
  });
});

describe("Craft Studio view", () => {
  it("shows the four craft entries and the plain MCP status", () => {
    open("craft");
    for (const label of ["Image consistency", "Film timeline", "Photo edit", "Effects and keyframes"]) {
      expect(text()).toContain(label);
    }
    expect(text()).toContain("Not set up yet");
    expect(text()).toContain("Rust 1.97");
  });

  it("starts a photo edit in the chat", () => {
    open("craft");
    click("Photo edit");
    typeInto("#clarity-prompt", "warmer, less contrast");
    click("Start in chat");
    expect(leadComposerDraft).toHaveBeenCalledWith("bot:b1:t1", "Edit the image in this chat: warmer, less contrast");
  });

  it("opens on the craft kind the caller asked for", () => {
    flushSync(() => openCreatePanel({ view: "craft", craftKind: "film" }));
    typeInto("#clarity-prompt", "clips in order");
    click("Start in chat");
    expect(leadComposerDraft).toHaveBeenCalledWith("bot:b1:t1", "Build a video timeline from these clips: clips in order");
  });
});

describe("Templates view", () => {
  it("lists only the templates that exist, and using one starts the create form with it", () => {
    open("templates");
    for (const label of ["Document", "Slides", "Hero page", "Pricing page", "Portfolio page", "Dashboard page", "Signup page"]) {
      expect(text()).toContain(label);
    }
    const useButtons = [...host.querySelectorAll("button")].filter((entry) => entry.textContent?.includes("Use this template"));
    expect(useButtons).toHaveLength(7);
    flushSync(() => useButtons[1]!.click());
    expect(text()).toContain("Template: Slides");
    typeInto("#clarity-title", "Quarter review");
    typeInto("#clarity-prompt", "wins first");
    click("Start in chat");
    expect(leadComposerDraft).toHaveBeenCalledWith("bot:b1:t1", 'Make a presentation titled "Quarter review". wins first');
  });
});

describe("Creative Suite view", () => {
  it("says plainly what runs offline and what needs a download first", () => {
    open("suite");
    expect(text()).toContain("Everything here runs on this computer.");
    expect(text()).toContain("Needs a model downloaded first.");
    expect(text()).toContain("Needs ffmpeg and a font on this machine.");
    expect(text()).toContain("Nothing to download.");
  });
});
