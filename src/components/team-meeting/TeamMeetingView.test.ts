// @vitest-environment happy-dom
// The team meeting in a real DOM: tiles from live room state, ask routing
// through sendGroup, the status round, and read-aloud of new replies.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, Bot, Group, Message } from "@/state/store";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), speak: vi.fn(() => Promise.resolve()) }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    useStore: () => ({ state: { ...original.initialState, bots: fixtureBots } as AppState, dispatch: fixture.dispatch }),
  };
});
vi.mock("../Avatar", () => ({ BotAvatar: () => null }));
vi.mock("@/lib/tts", () => ({ speaker: { speak: fixture.speak, stop: vi.fn() } }));
vi.mock("@/lib/tts/useSpeech", () => ({ useSpeech: () => ({ status: "idle" as const }) }));

const bot = (id: string, name: string, patch: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-thread`, name, title: "", description: "", color: "green",
  notifications: true, unread: false, busy: false, messages: [], modelSelection: { instanceId: "test", model: "m" },
  ...patch,
});
const fixtureBots = [
  bot("dev", "Dev", { title: "Developer", description: "Writes code" }),
  bot("chief", "Chief", { title: "Chief of staff", chiefOfStaff: true }),
  bot("qa", "Tester", { title: "QA engineer", description: "Tests builds" }),
];

const { TeamMeetingView } = await import("./TeamMeetingView");

const room = (patch: Partial<Group> = {}): Group => ({
  id: "room", threadId: "room-thread", name: "Shop build", memberIds: fixtureBots.map((b) => b.id),
  defaultResponder: { kind: "member", botId: "chief" }, bulletin: "", unread: false, createdAt: 1,
  setupCompletedAt: 1, messages: [], ...patch,
});

let host: HTMLDivElement;
let root: Root;
const render = (group: Group, members: Bot[] = fixtureBots) => flushSync(() => root.render(
  createElement(TeamMeetingView, { group, members }),
));
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>(selector);
const $$ = (selector: string) => [...document.querySelectorAll(selector)];
const click = (element: Element | null) => {
  if (!element) throw new Error("nothing to click");
  flushSync(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
};
const type = (field: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
  flushSync(() => field.dispatchEvent(new Event("input", { bubbles: true })));
};
const sendGroups = () => fixture.dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === "sendGroup");
const textMessage = (id: string, botId: string, name: string, text: string): Message => ({
  id, kind: "text", text, at: Date.now(), role: "bot", from: { botId, name, color: "green" },
});

beforeEach(() => {
  fixture.dispatch.mockReset();
  fixture.speak.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("TeamMeetingView", () => {
  it("shows one tile per bot with live status, plus a host tile", () => {
    render(room({ busyBotId: "dev" }));
    expect($$("[data-meeting-tile]").map((tile) => tile.getAttribute("data-meeting-tile"))).toEqual(
      ["host", "dev", "chief", "qa"],
    );
    expect($('[data-meeting-tile="dev"]')?.textContent).toContain("Working");
    expect($('[data-meeting-tile="qa"]')?.textContent).toContain("Idle");
    expect($('[data-meeting-tile="qa"]')?.textContent).toContain("Voice only");
  });

  it("shows each bot's current task on its tile and can mute read-aloud", () => {
    const members = fixtureBots.map((member) => member.id === "dev"
      ? { ...member, tasks: [{ threadId: "room-thread", title: "Ship the shop", createdAt: 1 }] }
      : member);
    const group = room();
    render(group, members);
    expect($('[data-meeting-tile="dev"]')?.textContent).toContain("Now: Ship the shop");
    click([...$$("button")].find((button) => button.textContent?.includes("Voice on")) ?? null);
    expect(document.body.textContent).toContain("Voice off");
    render({ ...group, messages: [textMessage("m2", "qa", "Tester", "Muted reply.")] }, members);
    expect(fixture.speak).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Muted reply.");
  });

  it("routes a testing question to the QA bot through sendGroup", () => {
    render(room());
    type($("#team-meeting-ask") as HTMLInputElement, "what is the testing status?");
    click($('button[type="submit"]'));
    expect(sendGroups()).toEqual([expect.objectContaining({
      type: "sendGroup",
      groupId: "room",
      text: "@Tester what is the testing status?",
      mentions: ["qa"],
    })]);
  });

  it("starts a status round with the Chief", () => {
    render(room());
    click([...$$("button")].find((button) => button.textContent?.includes("Run a status round")) ?? null);
    const sent = sendGroups();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toMatch(/^@Chief /);
    expect(sent[0]?.mentions).toEqual(["chief"]);
  });

  it("reads a new reply aloud and shows it in the transcript", () => {
    const group = room();
    render(group);
    const reply = textMessage("m1", "qa", "Tester", "All checks pass.");
    render({ ...group, messages: [reply] });
    expect(fixture.speak).toHaveBeenCalledWith("All checks pass.", { botId: "qa", messageId: "m1" });
    expect(document.body.textContent).toContain("All checks pass.");
  });

  it("does not read aloud messages that predate the meeting", () => {
    render(room({ messages: [textMessage("old", "qa", "Tester", "Before the meeting.")] }));
    expect(fixture.speak).not.toHaveBeenCalled();
  });

  it("shows the empty state with no bots", () => {
    render(room({ memberIds: [] }), []);
    expect(document.body.textContent).toContain("No bots in this room yet");
  });

  it("gives this computer to every bot in the room that has none", () => {
    render(room());
    expect(document.body.textContent).toContain("0 of 3 bots can use this computer");
    click([...$$("button")].find((button) => button.textContent?.includes("Give this computer to the team")) ?? null);
    const updates = fixture.dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === "updateBot");
    expect(updates).toEqual([
      { type: "updateBot", botId: "dev", patch: { computer: "local" } },
      { type: "updateBot", botId: "chief", patch: { computer: "local" } },
      { type: "updateBot", botId: "qa", patch: { computer: "local" } },
    ]);
  });

  it("leaves bots with their own computer alone, and disables the grant when nothing is left to give", () => {
    const members = [
      bot("dev", "Dev", { computer: "local" }),
      bot("qa", "Tester", { computer: "off" }),
      bot("chief", "Chief", { computer: "browser", chiefOfStaff: true }),
    ];
    render(room(), members);
    expect(document.body.textContent).toContain("1 of 3 bots can use this computer");
    click([...$$("button")].find((button) => button.textContent?.includes("Give this computer to the team")) ?? null);
    const updates = fixture.dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === "updateBot");
    expect(updates).toEqual([{ type: "updateBot", botId: "chief", patch: { computer: "local" } }]);

    render(room(), members.map((member) => ({ ...member, computer: "local" as const })));
    expect(document.body.textContent).toContain("3 of 3 bots can use this computer");
    const grant = [...$$("button")].find((button) => button.textContent?.includes("Give this computer to the team")) as HTMLButtonElement | undefined;
    expect(grant?.disabled).toBe(true);
  });
});
