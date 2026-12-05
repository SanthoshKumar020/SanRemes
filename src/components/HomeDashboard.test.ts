// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { EMPTY_ONBOARDING } from "@/lib/onboarding";
import type { Action, AppState, Bot, InstanceInfo, Message } from "@/state/store";
import type { TeamPeople } from "@/state/team-people";
import type { InboxView } from "../../shared/inbox";
import type { NeedsYouItem } from "../../shared/today";

let state: AppState;
let dispatched: Action[] = [];
const openBotMock = vi.fn();
const openThreadMock = vi.fn();
const openInboxMock = vi.fn();
const apiMock = vi.fn(async (..._args: unknown[]) => ({}));
let teamPeople: TeamPeople | null = null;
let inboxView: InboxView | null = null;
let inboxSupport: "unknown" | "yes" | "no" = "unknown";

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: (...args: Parameters<typeof actual.openBot>) => openBotMock(...args),
    openThread: (...args: Parameters<typeof actual.openThread>) => openThreadMock(...args),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});
vi.mock("@/state/team-people", () => ({ useTeamPeople: () => teamPeople, refreshNeedsYou: () => {} }));
vi.mock("@/state/inbox", async (original) => {
  const actual = await original<typeof import("@/state/inbox")>();
  return { ...actual, useInboxView: () => inboxView, useInboxSupport: () => inboxSupport, openInbox: (...args: Parameters<typeof actual.openInbox>) => openInboxMock(...args) };
});
vi.mock("./lazy-screens", () => ({
  TeamLibraryPanel: (props: { onClose: () => void }) =>
    createElement("div", { "data-team-library": "" },
      createElement("button", { onClick: props.onClose }, "Close templates")),
}));
const attachThreadMock = vi.fn(async (..._args: unknown[]) => {});
let mockSystems: Array<{ id: string; name: string; description: string; builtin: boolean }> = [];
vi.mock("@/lib/systems", () => ({
  attachThread: (...args: unknown[]) => attachThreadMock(...args),
  useSystems: () => ({
    systems: mockSystems, botDefaults: {}, threadAttachments: {}, loading: false, error: false,
    refresh: async () => ({ systems: mockSystems, botDefaults: {}, threadAttachments: {} }),
  }),
}));

const { HomeDashboard, recentConversations, guideSteps, briefCompletedToday, homeGuideDismissed, homeGuideComputerOpened } = await import("./HomeDashboard");
const { initialState } = await import("@/state/store");
const { consumeRequestedTeamView } = await import("@/lib/team-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SYSTEM = (id: string, name: string, description: string) => ({ id, name, description, builtin: true });

const makeMessage = (over: Record<string, unknown> = {}): Message => ({
  id: "m1", role: "user", kind: "text", text: "Hello", at: 1000, ...over,
}) as unknown as Message;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

const makeInstance = (status: string): InstanceInfo =>
  ({ snapshot: { state: status } }) as unknown as InstanceInfo;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  dispatched = [];
  openBotMock.mockClear();
  openThreadMock.mockClear();
  openInboxMock.mockClear();
  apiMock.mockClear();
  apiMock.mockImplementation(async (..._args: unknown[]) => ({}));
  attachThreadMock.mockClear();
  mockSystems = [
    SYSTEM("system-game-dev-team", "Game Dev Team", "Game dev crew: one vertical slice at a time."),
    SYSTEM("system-tamil-reel-script", "Tamil Reel Script", "Simple, emotional Tamil stories."),
    SYSTEM("system-100x-marketing", "100x Marketing", "Four-agent growth crew."),
    SYSTEM("system-code-review", "Code Review", "Review for correctness, security and the repo's own rules."),
  ];
  teamPeople = null;
  inboxView = null;
  inboxSupport = "unknown";
  state = { ...initialState, connected: true, hydrated: true };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

function render() {
  flushSync(() => root.render(createElement(HomeDashboard)));
}

describe("recentConversations", () => {
  it("orders newest first and caps at five", () => {
    const bots = [makeBot({
      id: "bot-1", messages: [makeMessage({ at: 3000, text: "Third" })],
      tasks: [
        { threadId: "task-1", title: "First", createdAt: 1000 },
        { threadId: "task-2", title: "Second", createdAt: 2000 },
        { threadId: "task-3", title: "Fourth", createdAt: 4000 },
        { threadId: "task-4", title: "Fifth", createdAt: 5000 },
        { threadId: "task-5", title: "Sixth", createdAt: 6000 },
      ],
    })];
    const rows = recentConversations(bots);
    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.title)).toEqual(["Sixth", "Fifth", "Fourth", "Ada", "Second"]);
  });

  it("skips hidden bots, archived threads and a main thread with no messages", () => {
    const bots = [
      makeBot({ id: "hidden", hidden: true, messages: [makeMessage()] }),
      makeBot({
        id: "bot-1", messages: [],
        tasks: [{ threadId: "task-1", title: "Archived", createdAt: 1000, archivedAt: 2000 }],
      }),
    ];
    expect(recentConversations(bots)).toEqual([]);
  });

  it("shows the main thread from its last message", () => {
    const rows = recentConversations([makeBot({ messages: [makeMessage({ text: "Hi\nthere", at: 7000 })] })]);
    expect(rows).toEqual([{ botId: "bot-1", threadId: "thread-1", title: "Ada", detail: "Hi", at: 7000 }]);
  });
});

describe("guideSteps", () => {
  it("reads bot, model, first message and computer from existing state", () => {
    expect(guideSteps([], [])).toEqual({ bot: false, model: false, message: false, computer: false });
    expect(guideSteps(
      [makeBot({ messages: [makeMessage()] })],
      [makeInstance("available")],
      true,
    )).toEqual({ bot: true, model: true, message: true, computer: true });
    expect(guideSteps([makeBot()], [makeInstance("offline")])).toEqual({ bot: true, model: false, message: false, computer: false });
  });
});

describe("HomeDashboard", () => {
  it("greets and leads with what to achieve", () => {
    render();
    expect(text()).toMatch(/Good (morning|afternoon|evening)/);
    expect(text()).toContain("What do you want to achieve?");
    expect(text()).not.toContain("What do you want to do?");
  });

  it("quick actions trigger the existing surfaces", () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    click(button("New chat"));
    expect(dispatched).toContainEqual({ type: "newTask", botId: "bot-1" });
    click(button("Create bot"));
    expect(dispatched).toContainEqual({ type: "newBot" });
    click(button("Open computer"));
    expect(dispatched).toContainEqual({ type: "toggleComputer", open: true, botId: "bot-1" });
    click(button("Check approvals"));
    expect(openInboxMock).toHaveBeenCalledExactlyOnceWith();
  });

  it("find a bot opens the templates gallery, and closing it returns focus to Home", () => {
    render();
    expect(host.querySelector("[data-team-library]")).toBeNull();
    click(button("Find a bot"));
    expect(host.querySelector("[data-team-library]")).not.toBeNull();
    click([...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Close templates") ?? null);
    expect(host.querySelector("[data-team-library]")).toBeNull();
  });

  it("new chat creates a bot when there is none", () => {
    render();
    click(button("New chat"));
    expect(dispatched).toContainEqual({ type: "newBot" });
  });

  it("open computer is disabled with no bot", () => {
    render();
    expect(button("Open computer")?.disabled).toBe(true);
  });

  it("check approvals stays hidden when the server has no inbox", () => {
    inboxSupport = "no";
    render();
    expect(button("Check approvals")).toBeNull();
  });

  it("recent rows open their conversation", () => {
    const bot = makeBot({
      messages: [makeMessage({ text: "Hello" })],
      tasks: [{ threadId: "task-1", title: "Errands", createdAt: 2000 }],
    });
    state = { ...state, bots: [bot], selectedId: "bot-1" };
    render();
    expect(text()).toContain("Recent conversations");
    expect(text()).toContain("Errands");
    click([...host.querySelectorAll("button")].find((one) => one.textContent?.includes("Errands")) ?? null);
    expect(openThreadMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(), { botId: "bot-1", threadId: "task-1" }, state, expect.anything(),
    );
    click([...host.querySelectorAll("button")].find((one) => one.textContent?.includes("Hello")) ?? null);
    expect(openBotMock).toHaveBeenCalledWith(expect.anything(), bot, expect.anything());
  });

  it("empty recent list is one line and one action", () => {
    render();
    expect(text()).toContain("No conversations yet.");
    click(button("New chat"));
    expect(dispatched).toContainEqual({ type: "newBot" });
  });

  it("active bots show their status, never a count", () => {
    state = { ...state, bots: [makeBot({ activity: "working" }), makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo", activity: "waiting-on-you" })] };
    render();
    expect(text()).toContain("Active bots");
    expect(text()).toContain("Working");
    expect(text()).toContain("Needs you");
    expect(text()).not.toMatch(/\d+ waiting/);
  });

  it("empty bot list is one line and one action", () => {
    render();
    expect(text()).toContain("No bots yet.");
    click(button("Create bot"));
    expect(dispatched).toContainEqual({ type: "newBot" });
  });

  it("needs-you card stays hidden with nothing to decide", () => {
    render();
    expect(host.querySelector('[data-home-section="attention"]')).toBeNull();
  });

  it("needs-you card shows one item with a status mark and opens its conversation", () => {
    const item = { kind: "question", id: "n1", at: 1, botId: "bot-1", threadId: "thread-1", text: "Which model?" } as unknown as NeedsYouItem;
    teamPeople = { people: [], me: null, admin: false, needsYou: [item] } as unknown as TeamPeople;
    state = { ...state, bots: [makeBot()] };
    render();
    const card = host.querySelector('[data-home-section="attention"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("Ada is asking you");
    expect(card?.textContent).toContain("Which model?");
    expect(card?.querySelector('[class*="bg-warning"]')).not.toBeNull();
    click(button("Open conversation"));
    expect(openThreadMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(), { botId: "bot-1", threadId: "thread-1" }, state, expect.anything(),
    );
  });

  it("needs-you card's action is the primary button while something needs deciding", () => {
    const item = { kind: "question", id: "n1", at: 1, botId: "bot-1", threadId: "thread-1", text: "Which model?" } as unknown as NeedsYouItem;
    teamPeople = { people: [], me: null, admin: false, needsYou: [item] } as unknown as TeamPeople;
    state = { ...state, bots: [makeBot()] };
    render();
    const action = button("Open conversation");
    expect(action).not.toBeNull();
    expect(action?.className).toContain("ui-button-primary");
  });

  it("a bot waiting on you reads in warning, not the same quiet grey as idle", () => {
    state = { ...state, bots: [makeBot({ activity: "waiting-on-you" }), makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo", activity: "idle" })] };
    render();
    const rows = [...host.querySelectorAll('[data-home-section="bots"] li')];
    expect(rows.length).toBe(2);
    expect(rows[0]?.textContent).toContain("Needs you");
    expect(rows[0]?.querySelector(".text-warning")).not.toBeNull();
    expect(rows[1]?.querySelector(".text-warning")).toBeNull();
  });

  it("an undecided inbox row opens the inbox on its line", () => {
    inboxView = {
      botId: "bot-1", threadId: "thread-1",
      rows: [{ id: "row-1", kind: "approval", tab: "needs-you", from: {}, text: "Send the email?", at: 1, unread: true }],
    } as unknown as InboxView;
    render();
    expect(host.querySelector('[data-home-section="attention"]')?.textContent).toContain("Send the email?");
    click(button("Open inbox"));
    expect(openInboxMock).toHaveBeenCalledExactlyOnceWith({ reading: "row-1" });
  });

  it("needs-you card comes first on Home, ahead of the outcome box and the actions", () => {
    const item = { kind: "question", id: "n1", at: 1, botId: "bot-1", threadId: "thread-1", text: "Which model?" } as unknown as NeedsYouItem;
    teamPeople = { people: [], me: null, admin: false, needsYou: [item] } as unknown as TeamPeople;
    state = { ...state, bots: [makeBot()] };
    render();
    const sections = [...host.querySelectorAll("main [data-home-section]")].map((section) => section.getAttribute("data-home-section"));
    expect(sections.indexOf("attention")).toBeGreaterThanOrEqual(0);
    expect(sections.indexOf("attention")).toBeLessThan(sections.indexOf("recommender"));
    expect(sections.indexOf("attention")).toBeLessThan(sections.indexOf("actions"));
  });

  it("the outcome box comes first, ahead of the secondary actions", () => {
    render();
    const sections = [...host.querySelectorAll("main [data-home-section]")].map((section) => section.getAttribute("data-home-section"));
    expect(sections.indexOf("recommender")).toBeGreaterThanOrEqual(0);
    expect(sections.indexOf("recommender")).toBeLessThan(sections.indexOf("actions"));
  });

  it("one primary action lives in the flagship, the rest smaller and grouped under More actions", () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    const sections = [...host.querySelectorAll("main [data-home-section]")].map((section) => section.getAttribute("data-home-section"));
    expect(sections.indexOf("flagship")).toBeGreaterThanOrEqual(0);
    expect(sections.indexOf("flagship")).toBeLessThan(sections.indexOf("recommender"));
    expect(sections.indexOf("flagship")).toBeLessThan(sections.indexOf("actions"));
    const primary = host.querySelectorAll(".ui-button-primary");
    expect(primary).toHaveLength(1);
    expect(primary[0]?.textContent).toContain("Start a company");
    expect(primary[0]?.closest('[data-home-section="flagship"]')).not.toBeNull();
    const flagship = host.querySelector('[data-home-section="flagship"]')!;
    expect(flagship.textContent).toContain("Hire your team, connect their tools, put them to work, then meet the team.");
    const recommender = host.querySelector('[data-home-section="recommender"]')!;
    expect(recommender.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    const actions = host.querySelector('[data-home-section="actions"]')!;
    expect(actions.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    expect(actions.getAttribute("aria-label")).toBe("More actions");
    expect(actions.querySelectorAll(".ui-button-sm")).toHaveLength(7);
    expect(actions.textContent).toContain("New chat");
    expect(actions.textContent).toContain("Find a bot");
    expect(actions.textContent).toContain("Install a team");
    expect(actions.textContent).toContain("Check approvals");
    expect(actions.textContent).not.toContain("Start a company");
  });

  it("the flagship Start a company opens the company wizard", () => {
    render();
    click(button("Start a company"));
    expect(document.body.textContent).toContain("What should this company do?");
  });

  it("explains the product in one line under the greeting", () => {
    render();
    expect(text()).toContain("A team of AI bots that does the work and checks with you first.");
  });

  it("install a team lands on the Team page's ready-teams gallery", () => {
    render();
    click(button("Install a team"));
    expect(dispatched).toContainEqual({ type: "showTeam" });
    expect(consumeRequestedTeamView()).toBe("systems");
  });

  it("create something sends a first message to the main bot and opens its chat", () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    click(button("Create something"));
    expect(dispatched).toContainEqual({ type: "send", botId: "bot-1", text: "I want to create something. Help me start.", threadId: "thread-1" });
    expect(openBotMock).toHaveBeenCalled();
  });

  it("open computer opens the first bot's computer when none is selected", () => {
    state = {
      ...state,
      bots: [makeBot({ messages: [makeMessage()] })],
      instances: [makeInstance("available")],
    };
    render();
    expect(button("Open computer")?.disabled).toBe(false);
    click(button("Open computer"));
    expect(dispatched).toContainEqual({ type: "toggleComputer", open: true, botId: "bot-1" });
    expect(homeGuideComputerOpened()).toBe(true);
  });

  it("getting-started lists four numbered steps above the shortcuts, and dismisses forever", () => {
    render();
    const guide = host.querySelector('[data-home-section="guide"]');
    expect(guide).not.toBeNull();
    expect(guide?.textContent).toContain("What do you want to achieve today?");
    expect(guide?.textContent).toContain("0 of 4 done");
    for (const step of ["Create your first bot", "Connect a model", "Send your first message", "Open your computer"]) {
      expect(guide?.textContent).toContain(step);
    }
    for (const choice of ["Get help with code", "Organize my work", "Create something", "Set up a team"]) {
      expect(guide?.textContent).toContain(choice);
    }
    const steps = [...(guide?.querySelectorAll("[data-guide-step]") ?? [])].map((one) => one.getAttribute("data-guide-step"));
    expect(steps).toEqual(["bot", "model", "message", "computer"]);
    expect((guide?.textContent ?? "").indexOf("Create your first bot")).toBeLessThan((guide?.textContent ?? "").indexOf("Get help with code"));
    click(host.querySelector('[data-home-section="guide"] button[aria-label="Dismiss"]'));
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
    expect(homeGuideDismissed()).toBe(true);
    render();
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
  });

  it("checklist counts live progress and locks each step until the one before it is done", () => {
    state = {
      ...state,
      bots: [makeBot()],
      instances: [makeInstance("available")],
    };
    render();
    const guide = host.querySelector('[data-home-section="guide"]');
    expect(guide?.textContent).toContain("2 of 4 done");
    const step = (key: string) => guide?.querySelector(`[data-guide-step="${key}"]`);
    expect(step("bot")?.textContent).toContain("Done");
    expect(step("model")?.textContent).toContain("Done");
    expect((step("message") as HTMLButtonElement | null)?.disabled).toBe(false);
    expect((step("computer") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(step("computer")?.textContent).toContain("Send a message first.");
  });

  it("a locked step says which step comes first instead of acting", () => {
    render();
    const guide = host.querySelector('[data-home-section="guide"]');
    const step = (key: string) => guide?.querySelector(`[data-guide-step="${key}"]`);
    expect((step("bot") as HTMLButtonElement | null)?.disabled).toBe(false);
    expect((step("model") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(step("model")?.textContent).toContain("Create a bot first.");
    expect((step("message") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(step("message")?.textContent).toContain("Connect a model first.");
    expect((step("computer") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(step("computer")?.textContent).toContain("Send a message first.");
    click(step("model") ?? null);
    expect(dispatched).toEqual([]);
    expect(openBotMock).not.toHaveBeenCalled();
  });

  it("the first step creates a bot, and the second opens the model settings", () => {
    render();
    const guide = host.querySelector('[data-home-section="guide"]');
    click(guide?.querySelector('[data-guide-step="bot"]') ?? null);
    expect(dispatched).toContainEqual({ type: "newBot" });

    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    click(host.querySelector('[data-home-section="guide"] [data-guide-step="model"]') ?? null);
    expect(dispatched).toContainEqual({ type: "toggleAppSettings", open: true, section: "engines" });
  });

  it("the send-a-message step opens the chat without sending anything", () => {
    state = {
      ...state,
      bots: [makeBot()],
      selectedId: "bot-1",
      instances: [makeInstance("available")],
    };
    render();
    click(host.querySelector('[data-home-section="guide"] [data-guide-step="message"]') ?? null);
    expect(openBotMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "bot-1" }), expect.anything());
    expect(dispatched.filter((action) => action.type === "send")).toEqual([]);
  });

  it("getting-started stays gone once a first message exists, and the ready card shows", () => {
    state = {
      ...state,
      bots: [makeBot({ messages: [makeMessage()] })],
      instances: [makeInstance("available")],
    };
    render();
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
    expect(host.querySelector('[data-home-section="guide-ready"]')).not.toBeNull();
  });

  it("the first win takes the guide slot while it runs, then shows the win instead of the guide", () => {
    const firstWin = { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000 };
    state = {
      ...state,
      config: { onboarding: { ...EMPTY_ONBOARDING, completedAt: "2026-11-29T00:00:00.000Z", version: 1, firstWin } } as unknown as AppState["config"],
      bots: [makeBot({ messages: [makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 })] })],
    };
    render();
    expect(host.querySelector('[data-home-section="first-win"]')).not.toBeNull();
    expect(text()).toContain("Your first job is running.");
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
    expect(host.querySelector('[data-home-section="guide-ready"]')).toBeNull();

    state = {
      ...state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.\n\n| order_id | date |\n| --- | --- |\n| 1001 | 2026-11-02 |", at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render();
    expect(text()).toContain("Done — your messy file is now a tidy table.");
    expect(text()).toContain("Here's your tidy table.");
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
    expect(host.querySelector('[data-home-section="guide-ready"]')).toBeNull();
  });

  it("dismissing the first win brings the ready card back", () => {
    const firstWin = { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000 };
    state = {
      ...state,
      config: { onboarding: { ...EMPTY_ONBOARDING, completedAt: "2026-11-29T00:00:00.000Z", version: 1, firstWin } } as unknown as AppState["config"],
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.\n\n| order_id | date |\n| --- | --- |\n| 1001 | 2026-11-02 |", at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render();
    expect(host.querySelector('[data-home-section="first-win"]')).not.toBeNull();
    click(host.querySelector('[data-home-section="first-win"] button[aria-label="Dismiss"]'));
    expect(host.querySelector('[data-home-section="first-win"]')).toBeNull();
    expect(host.querySelector('[data-home-section="guide-ready"]')).not.toBeNull();
  });

  it("get help with code attaches the code review team and sends a first message", async () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    click(button("Get help with code"));
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-1", "system-code-review");
    expect(dispatched).toContainEqual({ type: "send", botId: "bot-1", text: "I need help with some code. Here is what I am working on:", threadId: "thread-1" });
    expect(openBotMock).toHaveBeenCalled();
  });

  it("organize my work sends its first message without attaching a team", () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    click(button("Organize my work"));
    expect(attachThreadMock).not.toHaveBeenCalled();
    expect(dispatched).toContainEqual({ type: "send", botId: "bot-1", text: "Help me organize my work today.", threadId: "thread-1" });
  });

  it("set up a team lands on the Team page's ready-teams gallery", () => {
    render();
    click(button("Set up a team"));
    expect(dispatched).toContainEqual({ type: "showTeam" });
    expect(consumeRequestedTeamView()).toBe("systems");
  });

  it("a guide choice creates a bot when there is none", () => {
    render();
    click(button("Get help with code"));
    expect(dispatched).toContainEqual({ type: "newBot" });
  });

  it("ready card dismisses and stays gone", () => {
    state = {
      ...state,
      bots: [makeBot({ messages: [makeMessage()] })],
      instances: [makeInstance("available")],
    };
    render();
    const ready = host.querySelector('[data-home-section="guide-ready"]');
    expect(ready?.textContent).toContain("You're ready");
    expect(ready?.textContent).toContain("Your first bot is set up and ready to work.");
    click(ready?.querySelector('button[aria-label="Dismiss"]') ?? null);
    expect(host.querySelector('[data-home-section="guide-ready"]')).toBeNull();
    expect(homeGuideDismissed()).toBe(true);
    render();
    expect(host.querySelector('[data-home-section="guide-ready"]')).toBeNull();
    expect(host.querySelector('[data-home-section="guide"]')).toBeNull();
  });

  it("ready teams strip shows the flagship teams first", () => {
    render();
    const strip = host.querySelector('[data-home-section="systems"]');
    expect(strip?.textContent).toContain("Ready teams");
    expect(strip?.textContent).toContain("Game Dev Team");
    expect(strip?.textContent).toContain("Game dev crew: one vertical slice at a time.");
    expect((strip?.textContent ?? "").indexOf("Game Dev Team")).toBeLessThan((strip?.textContent ?? "").indexOf("Tamil Reel Script"));
  });

  it("ready teams strip opens a chat with the team attached", async () => {
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    render();
    const strip = host.querySelector('[data-home-section="systems"]');
    const use = [...(strip?.querySelectorAll("button") ?? [])].find((one) => one.textContent?.trim() === "Use in chat");
    click(use ?? null);
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-1", "system-game-dev-team");
    expect(openBotMock).toHaveBeenCalled();
  });

  it("recommender asks what to achieve and lists the finished jobs", () => {
    render();
    const section = host.querySelector('[data-home-section="recommender"]');
    expect(section?.textContent).toContain("What do you want to achieve?");
    expect(section?.textContent).toContain("Start with a finished job");
    expect(section?.textContent).toContain("Ship a feature");
    expect(section?.textContent).toContain("Clean up a messy CSV");
  });

  it("goals section lists goals across bots with their status", async () => {
    apiMock.mockImplementation(async (...args: unknown[]) => {
      const path = args[0];
      if (typeof path === "string" && path.endsWith("/goals")) {
        return { goals: [{ id: "g1", title: "Ship the game", status: "active", createdAt: 1, updatedAt: 2 }] };
      }
      return {};
    });
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    await act(async () => {
      root.render(createElement(HomeDashboard));
      await Promise.resolve();
      await Promise.resolve();
    });
    const goals = host.querySelector('[data-home-section="goals"]');
    expect(goals?.textContent).toContain("Ship the game");
    expect(goals?.textContent).toContain("Ada");
    expect(goals?.textContent).toContain("Active");
    expect(goals?.textContent).toContain("0 of 1 done");
  });

  it("goals section stays empty, with one fetch per bot, when the server cannot be reached", async () => {
    apiMock.mockRejectedValue(new Error("down"));
    state = { ...state, bots: [makeBot()], selectedId: "bot-1" };
    await act(async () => {
      root.render(createElement(HomeDashboard));
      await Promise.resolve();
      await Promise.resolve();
    });
    const goals = host.querySelector('[data-home-section="goals"]');
    expect(goals?.textContent).toContain("No goals yet. Ask a bot in chat to set one.");
    expect(apiMock.mock.calls.filter(([path]) => typeof path === "string" && path.endsWith("/goals"))).toHaveLength(1);
  });

  it("goals section is one line and one action with no goals", () => {
    render();
    const goals = host.querySelector('[data-home-section="goals"]');
    expect(goals?.textContent).toContain("No goals yet. Ask a bot in chat to set one.");
    click(button("New chat"));
    expect(dispatched).toContainEqual({ type: "newBot" });
  });
});

describe("briefCompletedToday", () => {
  it("takes each bot's latest finished turn today", () => {
    const now = Date.now();
    const bots = [makeBot({
      messages: [
        makeMessage({ role: "bot", kind: "text", text: "Old", at: now - 90000, turnCompletedAt: now - 90000 }),
        makeMessage({ role: "bot", kind: "text", text: "Done today", at: now - 1000, turnCompletedAt: now - 1000 }),
      ],
    })];
    const rows = briefCompletedToday(bots, now);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.detail).toBe("Done today");
  });

  it("ignores unfinished turns, user messages and yesterday's work", () => {
    const now = Date.now();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const bots = [
      makeBot({ messages: [makeMessage({ role: "bot", kind: "text", text: "Working", at: now })] }),
      makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo", messages: [makeMessage({ role: "bot", kind: "text", text: "Yesterday", at: start.getTime() - 1000, turnCompletedAt: start.getTime() - 1000 })] }),
      makeBot({ id: "bot-3", threadId: "thread-3", name: "Cy", hidden: true, messages: [makeMessage({ role: "bot", kind: "text", text: "Hidden", at: now, turnCompletedAt: now })] }),
    ];
    expect(briefCompletedToday(bots, now)).toEqual([]);
  });

  it("shows the finished work in What happened", () => {
    const now = Date.now();
    state = {
      ...state,
      bots: [makeBot({ messages: [makeMessage({ role: "bot", kind: "text", text: "Finished the draft", at: now, turnCompletedAt: now })] })],
    };
    render();
    const section = host.querySelector('[data-home-section="what-happened"]');
    expect(section?.textContent).toContain("What happened");
    expect(section?.textContent).toContain("1 tasks finished");
    expect(section?.textContent).toContain("Finished the draft");
  });
});
