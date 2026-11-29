// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const opened = vi.hoisted(() => ({ props: null as null | { readyBotId?: string; onClose?: () => void; onCreated?: (bot: { id: string }) => void }, dispatch: vi.fn(), state: { config: null, bots: [] } as { config: { botLimit?: number } | null; bots: object[] } }));
vi.mock("./lazy-screens", () => ({
  NewBotDialog: (props: NonNullable<typeof opened.props>) => { opened.props = props; return null; },
}));
vi.mock("@/state/store", () => ({ useStore: () => ({ dispatch: opened.dispatch, state: opened.state }) }));

const { ReadyBotGallery } = await import("./ReadyBotGallery");
const { READY_BOTS, readyBotDivision } = await import("@/lib/ready-bots");

let root: Root;
let host: HTMLElement;
const onDialog = vi.fn();
const onAdded = vi.fn();

function render(search = "", focusBotId?: string | null) {
  flushSync(() => root.render(createElement(ReadyBotGallery, { search, focusBotId, onDialog, onAdded })));
}
const cards = () => [...host.querySelectorAll("[data-ready-bot]")].map((card) => card.getAttribute("data-ready-bot"));
const button = (name: string) => [...host.querySelectorAll("button")].find((candidate) =>
  candidate.textContent === name || candidate.getAttribute("aria-label") === name)!;
const chip = (label: string) => [...host.querySelectorAll("button")].find((candidate) =>
  candidate.textContent?.startsWith(label))!;
const describeTask = (value: string) => {
  const input = host.querySelector("#ready-bots-describe") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  flushSync(() => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  opened.props = null;
  opened.state = { config: null, bots: [] };
  opened.dispatch.mockReset();
  onDialog.mockClear();
  onAdded.mockClear();
  localStorage.clear();
});
afterEach(() => { flushSync(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("ready-made bots gallery", () => {
  it("shows the first page of ready-made bots, with a count and a way to see more", () => {
    render();
    expect(cards()).toHaveLength(24);
    expect(cards()).toEqual(READY_BOTS.slice(0, 24).map((bot) => bot.id));
    expect(host.textContent).toContain("Showing 24 of 301");
    const labels = [...host.querySelectorAll("button[aria-label^='Add ']")].map((add) => add.getAttribute("aria-label"));
    expect(new Set(labels).size).toBe(24);
    flushSync(() => button("Show more").click());
    expect(cards()).toHaveLength(48);
    expect(host.textContent).toContain("Showing 48 of 301");
    let more = [...host.querySelectorAll("button")].find((candidate) => candidate.textContent === "Show more") ?? null;
    while (more) {
      flushSync(() => more!.click());
      more = [...host.querySelectorAll("button")].find((candidate) => candidate.textContent === "Show more") ?? null;
    }
    expect(cards()).toEqual(READY_BOTS.map((bot) => bot.id));
    expect(host.textContent).toContain("Try: “Add my monstera: living room, bright indirect light”");
    expect(host.textContent).toContain("Includes a paused routine");
  });

  it("says on each card of the checked-work pair which bot it works with", () => {
    render();
    flushSync(() => button("Writing").click());
    const card = (id: string) => host.querySelector(`[data-ready-bot="${id}"]`)!.textContent;
    expect(card("editor")).toContain("Pairs with Vera, Checker");
    expect(card("checker")).toContain("Pairs with Nib, Writer and editor");
    expect(card("writer")).not.toContain("Pairs with");
  });

  it("narrows to a category and back to all", () => {
    render();
    flushSync(() => button("Design").click());
    expect(cards()).toEqual(["agency-ui-designer", "agency-ux-architect", "agency-brand-guardian", "agency-visual-storyteller", "agency-short-video-editing-coach", "agency-image-prompt-engineer", "agency-inclusive-visuals-specialist", "agency-persona-walkthrough", "agency-ui-finish-gate-reviewer", "agency-ux-researcher", "agency-whimsy-injector", "agency-godot-shader-developer", "agency-level-designer", "agency-narrative-designer", "agency-roblox-avatar-creator", "agency-roblox-experience-designer", "agency-technical-artist", "agency-unity-shader-graph-artist", "agency-unreal-technical-artist", "agency-unreal-world-builder", "agency-gis-cartography-designer", "agency-xr-cockpit-interaction-specialist", "agency-xr-interface-architect", "design-critic"]);
    expect(button("Design").getAttribute("aria-pressed")).toBe("true");
    flushSync(() => button("All").click());
    expect(cards()).toHaveLength(24);
    expect(host.textContent).toContain("Showing 24 of 301");
    flushSync(() => button("Show more").click());
    expect(cards()).toHaveLength(48);
  });

  it("follows the Templates search and hides itself when nothing matches", () => {
    render("plant");
    expect(cards()).toEqual(["plant-care"]);
    render("no bot is called this");
    expect(host.querySelector("section")).toBeNull();
  });

  it("opens New bot filled in with the chosen bot, and tells Templates to step aside", () => {
    render("plant");
    flushSync(() => button("Add Fern, Plant care log").click());
    expect(opened.props?.readyBotId).toBe("plant-care");
    expect(onDialog).toHaveBeenLastCalledWith(true);
    opened.props!.onCreated!({ id: "new-bot" });
    expect(onAdded).toHaveBeenCalledWith({ id: "new-bot" });
    expect(onDialog).toHaveBeenLastCalledWith(false);
  });

  it("suggests bots from a described task, with the matched words", () => {
    render();
    describeTask("clean up a CSV and load it into a data warehouse");
    expect(host.textContent).toContain("Suggested bots");
    expect(host.textContent).toContain("Data Engineer");
    expect(host.textContent).toContain("Matches: clean, csv, load, data");
  });

  it("says plainly when no bot matches the description", () => {
    render();
    describeTask("zxqv jklm");
    expect(host.textContent).toContain("No bot looks like a match — try different words.");
    expect(host.textContent).not.toContain("Suggested bots");
  });

  it("suggested bots open New bot filled in, like the grid", () => {
    render();
    describeTask("clean up a CSV and load it into a data warehouse");
    flushSync(() => button("Add Data Engineer, Data engineer").click());
    expect(opened.props?.readyBotId).toBe("agency-data-engineer");
    expect(onDialog).toHaveBeenLastCalledWith(true);
  });

  it("on a paired device, which cannot read the host's defaults, makes the bot at once", () => {
    vi.stubGlobal("ogb", { remoteClient: { active: true } });
    render("plant");
    flushSync(() => button("Add Fern, Plant care log").click());
    expect(opened.props).toBeNull();
    expect(opened.dispatch).toHaveBeenCalledWith({ type: "newBot", onCreated: onAdded });
  });

  it("gives Templates its keys back when New bot is closed without creating", () => {
    render();
    flushSync(() => button("Writing").click());
    flushSync(() => button("Add Echo, Humanizer").click());
    flushSync(() => opened.props!.onClose!());
    expect(onDialog).toHaveBeenLastCalledWith(false);
    expect(onAdded).not.toHaveBeenCalled();
  });

  it("at Starter's limit opens the upgrade popup instead of a form to fill in", async () => {
    const { botLimitShown, closeBotLimit } = await import("@/lib/bot-limit");
    opened.state = { config: { botLimit: 5 }, bots: Array.from({ length: 5 }, () => ({})) };
    render("plant");
    flushSync(() => button("Add Fern, Plant care log").click());
    expect(opened.props).toBeNull();
    expect(onDialog).not.toHaveBeenCalled();
    expect(botLimitShown()).toBe(true);
    closeBotLimit();
  });

  it("shows what each bot is best for, and what it needs, before first use", () => {
    render("plant");
    const card = host.querySelector('[data-ready-bot="plant-care"]')!.textContent;
    expect(card).toContain("Best for: keeping a journal of your houseplants");
    expect(card).toContain("Try: “Add my monstera: living room, bright indirect light”");
    render("data engineer");
    const engineer = host.querySelector('[data-ready-bot="agency-data-engineer"]')!.textContent;
    expect(engineer).toContain("Best for: Design a medallion lakehouse for our orders data");
    expect(engineer).not.toContain("Try:");
    render("inbox");
    const inbox = host.querySelector('[data-ready-bot="inbox"]')!.textContent;
    expect(inbox).toContain("Works best with Gmail");
  });

  it("narrows to a specialty inside a category, with a count on each chip", () => {
    render();
    flushSync(() => chip("Engineering ·").click());
    const engineering = READY_BOTS.filter((bot) => readyBotDivision(bot) === "engineering");
    expect(cards()).toEqual(engineering.slice(0, 24).map((bot) => bot.id));
    expect(host.textContent).toContain(`Showing 24 of ${engineering.length}`);
    expect(cards()).toContain("agency-data-engineer");
    expect(cards()).not.toContain("agency-ui-designer");
    const allChips = [...host.querySelectorAll("button")].filter((candidate) => candidate.textContent === "All");
    flushSync(() => allChips[1]!.click());
    expect(cards()).toEqual(READY_BOTS.slice(0, 24).map((bot) => bot.id));
  });

  it("recommends the bots whose apps are already connected", () => {
    opened.state = { config: { gmail: { configured: true } } as never, bots: [] };
    render();
    expect(host.textContent).toContain("Recommended for you");
    expect(host.textContent).toContain("Uses Gmail you already connected");
    expect(host.textContent).toContain("Inbox");
  });

  it("shows the bots recently opened to review, with when", () => {
    localStorage.setItem("sanremes:recent-ready-bots", JSON.stringify([{ id: "plant-care", at: Date.now() }]));
    render();
    expect(host.textContent).toContain("Recently viewed");
    expect(host.textContent).toContain("Viewed just now");
    expect(host.textContent).toContain("Fern");
  });

  it("landing on one bot from the palette clears the filters so its card is on the page", () => {
    render();
    flushSync(() => button("Design").click());
    expect(cards()).not.toContain("plant-care");
    render("plant", "plant-care");
    expect(cards()).toEqual(["plant-care"]);
  });
});
