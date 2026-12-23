import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Bot, Group } from "@/state/store";
import type { CompanyRecord } from "../../../shared/company";

const fixture = vi.hoisted(() => {
  vi.stubGlobal("window", {});
  return { bots: [] as Bot[], groups: [] as Group[] };
});
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, bots: fixture.bots, groups: fixture.groups }, dispatch: vi.fn() }) };
});

const { WorkspaceStatusBar } = await import("./WorkspaceStatusBar");
const { noteTurnEvent, resetTurnLive } = await import("@/state/turn-status");
afterAll(() => vi.unstubAllGlobals());
afterEach(() => resetTurnLive());

const ada = {
  id: "ada", name: "Ada", color: "blue", busy: false, activity: "idle", title: "Developer", description: "Writes code",
  messages: [], notifications: true, unread: false, modelSelection: { instanceId: "test", model: "default" },
} as unknown as Bot;
const dev = {
  id: "dev", name: "Dev", color: "green", busy: false, activity: "idle", title: "QA", description: "Tests builds",
  messages: [], notifications: true, unread: false, modelSelection: { instanceId: "test", model: "default" },
} as unknown as Bot;
const at = Date.UTC(2026, 9, 23, 12);
const room = (patch: Partial<Group> = {}): Group => ({
  id: "room", threadId: "room-thread", name: "Planning", memberIds: ["ada", "dev"],
  defaultResponder: { kind: "member", botId: "ada" }, bulletin: "", unread: false, createdAt: 1,
  messages: [], busyBotId: null, turnStartedAt: null,
  ...patch,
} as unknown as Group);
const company: CompanyRecord = {
  id: "co", name: "Coffee shop", goal: "Build it", packId: "software", status: "active",
  proposal: { mission: "Run a software company.", roles: [], tools: [], firstMilestone: "First version." },
  workspaceRoot: "/tmp/coffee", bots: [{ role: "Developer", botId: "ada" }, { role: "QA", botId: "dev" }],
  groupId: "room", connections: [], toolRequests: [], audit: [], createdAt: 1, updatedAt: 1,
};
const draw = (pendingApprovals = 0) => renderToStaticMarkup(createElement(WorkspaceStatusBar, { company, pendingApprovals }));
const engine = (type: "turn.progress" | "turn.completed") => noteTurnEvent({
  eventId: type, provider: "claudeAgent", threadId: "room-thread", createdAt: new Date(at).toISOString(), turnId: "t1",
  ...(type === "turn.progress" ? { type, activity: "write", itemId: "w", file: "index.html", bytes: 3 * 1024 } : { type, ok: true }),
} as never);

describe("WorkspaceStatusBar", () => {
  it("shows every bot idle outright when nothing is happening", () => {
    fixture.bots = [ada, dev]; fixture.groups = [room()];
    const html = draw();
    expect(html).toContain("Ada");
    expect(html).toContain("Idle");
    expect(html).toContain("Dev");
    expect(html).toContain("workspace-status-bar");
  });

  it("shows the speaker working with its current action from the room's live turn", () => {
    fixture.bots = [{ ...ada, busy: true } as unknown as Bot, dev]; fixture.groups = [room({ busyBotId: "ada", turnStartedAt: at })];
    engine("turn.progress");
    const html = draw();
    expect(html).toContain("Working");
    expect(html).toContain("Writing index.html");
    expect(html).toContain("Dev");
    expect(html).toContain("Idle");
  });

  it("goes back to idle when the turn ends", () => {
    fixture.bots = [{ ...ada, busy: true } as unknown as Bot, dev]; fixture.groups = [room({ busyBotId: "ada", turnStartedAt: at })];
    engine("turn.progress");
    expect(draw()).toContain("Working");
    engine("turn.completed");
    fixture.bots = [ada, dev]; fixture.groups = [room()];
    expect(draw()).not.toContain("Working");
    expect(draw()).toContain("Idle");
  });

  it("shows a bot waiting for approval distinctly", () => {
    fixture.bots = [{ ...ada, activity: "waiting-on-you" } as unknown as Bot, dev]; fixture.groups = [room()];
    expect(draw()).toContain("Waiting for approval");
  });

  it("shows pending proposals as their own waiting segment", () => {
    fixture.bots = [ada, dev]; fixture.groups = [room()];
    expect(draw(2)).toContain("2 waiting for approval");
    expect(draw(0)).not.toContain("waiting for approval");
  });

  it("says so when the workspace has no bots yet", () => {
    fixture.bots = []; fixture.groups = [room()];
    expect(draw()).toContain("No bots yet");
  });
});
