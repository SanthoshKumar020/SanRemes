// @vitest-environment happy-dom
// The room feed still opens a team meeting: in feed mode App renders
// RoomFeedView instead of GroupView, so the feed is the view that has to
// render the meeting when the header button opens it.
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, Bot, Group } from "@/state/store";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), speak: vi.fn(() => Promise.resolve()) }));
const fixtureBots: Bot[] = [
  { id: "dev", threadId: "dev-thread", name: "Dev", title: "Developer", description: "Writes code", color: "green", notifications: true, unread: false, busy: false, messages: [], modelSelection: { instanceId: "test", model: "m" } },
  { id: "qa", threadId: "qa-thread", name: "Tester", title: "QA engineer", description: "Tests builds", color: "green", notifications: true, unread: false, busy: false, messages: [], modelSelection: { instanceId: "test", model: "m" } },
];
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, bots: fixtureBots } as AppState, dispatch: fixture.dispatch }) };
});
vi.mock("@/state/store-select", () => ({
  useStoreDispatch: () => fixture.dispatch,
  useStoreSelector: (fn: (state: AppState) => unknown) =>
    fn({ bots: fixtureBots, config: null, error: null, notice: null, forkPanel: null } as unknown as AppState),
}));
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => true }));
vi.mock("../DesktopCapabilities", async (importOriginal) => {
  const original = await importOriginal<typeof import("../DesktopCapabilities")>();
  return {
    ...original,
    useDesktopCapabilities: () => ({ capabilities: { dictation: { available: false }, host: { platform: "win32" } }, ready: true }),
    useCaptionChrome: () => original.captionChrome("native"),
  };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("../Avatar", () => ({ BotAvatar: () => null }));
vi.mock("../ChatErrorBanner", () => ({ ChatErrorBanner: () => null, ChatNotice: () => null }));
vi.mock("../GlassScrollFrame", () => ({
  ChatBackdrop: () => null,
  GlassBar: ({ children, className }: { children?: ReactNode; className?: string }) => createElement("div", { className }, children),
  GlassScrollFrame: ({ children, className }: { children?: ReactNode; className?: string }) => createElement("div", { className }, children),
}));
vi.mock("../ManageMembersPanel", () => ({ ManageMembersPanel: () => null }));
vi.mock("../RoomBulletin", () => ({ RoomBulletin: () => null }));
vi.mock("../RoomChiefAbsent", () => ({ RoomChiefAbsent: () => null }));
vi.mock("../RoomHoldsBanner", () => ({ RoomHoldsBanner: () => null }));
vi.mock("../RoomWorkingFolder", () => ({ RoomWorkingFolder: () => null, RoomWorkingFolderChip: () => null }));
vi.mock("../GroupCallView", () => ({ RoomHeaderCallButton: () => null }));
vi.mock("../SidebarThreadRow", () => ({ useRelativeNow: () => () => "" }));
vi.mock("./FeedComposer", () => ({ FeedComposer: () => null }));
vi.mock("./RoomFeedRow", () => ({ RoomFeedRow: () => null }));
vi.mock("./use-room-threads", () => ({ useRoomThreads: () => ({ threads: [], failed: false, retry: vi.fn() }) }));
vi.mock("@/lib/composer-dock", () => ({ useComposerDockPad: () => ({ pad: 0 }) }));
vi.mock("@/lib/tts", () => ({ speaker: { speak: fixture.speak, stop: vi.fn() } }));
vi.mock("@/lib/tts/useSpeech", () => ({ useSpeech: () => ({ status: "idle" as const }) }));

const { RoomFeedView } = await import("./RoomFeedView");
const { closeTeamMeeting } = await import("@/lib/room-panel");

const room = (patch: Partial<Group> = {}): Group => ({
  id: "room", threadId: "room-thread", name: "Shop build", memberIds: fixtureBots.map((bot) => bot.id),
  defaultResponder: { kind: "member", botId: "dev" }, bulletin: "", unread: false, createdAt: 1,
  setupCompletedAt: 1, messages: [], tasks: [{ threadId: "room-thread", title: "Shop build", createdAt: 1 }],
  ...patch,
});

let host: HTMLDivElement;
let root: Root;
const render = (group: Group) => flushSync(() => root.render(createElement(RoomFeedView, { group })));
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>(selector);
const click = (element: Element | null) => {
  if (!element) throw new Error("nothing to click");
  flushSync(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
};

beforeEach(() => {
  fixture.dispatch.mockReset();
  fixture.speak.mockClear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  closeTeamMeeting();
  vi.unstubAllGlobals();
});

describe("RoomFeedView team meeting", () => {
  it("shows the feed until the meeting opens", () => {
    render(room());
    expect($('[data-room-feed="room"]')).not.toBeNull();
    expect($('[data-testid="team-meeting"]')).toBeNull();
  });

  it("opens the team meeting from the header button, in feed mode", () => {
    render(room());
    const button = $('[aria-label="Team meeting"]');
    expect(button).not.toBeNull();
    click(button);
    expect($('[data-testid="team-meeting"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Shop build · Team meeting");
  });
});
