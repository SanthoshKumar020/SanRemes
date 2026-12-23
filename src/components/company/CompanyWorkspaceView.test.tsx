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
vi.mock("@/lib/company-client", () => ({
  addWorkspaceComment: vi.fn(),
  getWorkspaceGitStatus: vi.fn(async () => null),
  listWorkspaceActivity: vi.fn(async () => []),
  listWorkspaceComments: vi.fn(async () => []),
  listWorkspaceEntries: vi.fn(async () => ({ entries: [] })),
  listWorkspaceProposals: vi.fn(async () => []),
  proposeWorkspaceChanges: vi.fn(),
  readWorkspaceFile: vi.fn(),
  runWorkspaceCommand: vi.fn(),
  runWorkspaceTests: vi.fn(),
  updateCompany: vi.fn(),
  getWorkspaceProposal: vi.fn(),
}));

const { CompanyWorkspaceView } = await import("./CompanyWorkspaceView");
const { resetTurnLive } = await import("@/state/turn-status");
afterAll(() => vi.unstubAllGlobals());
afterEach(() => resetTurnLive());

const LONG_ROOT = "/home/santhoshkumar/work/companies/coffee-shop-premium-development";
const ada = {
  id: "ada", name: "Ada", color: "blue", busy: false, activity: "idle", title: "Developer", description: "Writes code",
  messages: [], notifications: true, unread: false, modelSelection: { instanceId: "test", model: "default" },
} as unknown as Bot;
const room: Group = {
  id: "room", threadId: "room-thread", name: "Planning", memberIds: ["ada"],
  defaultResponder: { kind: "member", botId: "ada" }, bulletin: "", unread: false, createdAt: 1,
  messages: [], busyBotId: null, turnStartedAt: null,
} as unknown as Group;
const company: CompanyRecord = {
  id: "co", name: "Coffee shop", goal: "Build it", packId: "software", status: "active",
  proposal: { mission: "Run a software company.", roles: [], tools: [], firstMilestone: "First version." },
  workspaceRoot: LONG_ROOT, bots: [{ role: "Developer", botId: "ada" }], groupId: "room",
  connections: [], toolRequests: [], audit: [], createdAt: 1, updatedAt: 1,
};

describe("CompanyWorkspaceView", () => {
  it("lays out as a fixed-height view with a docked terminal and a status bar", () => {
    fixture.bots = [ada]; fixture.groups = [room];
    const html = renderToStaticMarkup(createElement(CompanyWorkspaceView, { company }));
    expect(html).toContain("h-[600px]");
    expect(html).toContain("workspace-terminal-dock");
    expect(html).toContain("Commands run here show their output here.");
    expect(html).toContain("workspace-status-bar");
    expect(html).toContain("Ada");
    expect(html).toContain("Idle");
  });

  it("keeps the long workspace path reachable behind its title and expand control", () => {
    fixture.bots = [ada]; fixture.groups = [room];
    const html = renderToStaticMarkup(createElement(CompanyWorkspaceView, { company }));
    expect(html).toContain(`title="${LONG_ROOT}"`);
    expect(html).toContain("Show full text");
  });

  it("hides editor buttons on the web, where the desktop bridge is absent", () => {
    fixture.bots = [ada]; fixture.groups = [room];
    const html = renderToStaticMarkup(createElement(CompanyWorkspaceView, { company }));
    expect(html).not.toContain("Open in VS Code");
    expect(html).not.toContain("Open in Cursor");
    expect(html).not.toContain("Open folder");
  });

  it("offers folder, VS Code and Cursor one-click opens with the desktop bridge", () => {
    fixture.bots = [ada]; fixture.groups = [room];
    (window as unknown as { ogb?: unknown }).ogb = {
      openFolder: vi.fn(async () => "opened"),
      openInVsCode: vi.fn(async () => "opened"),
      openInCursor: vi.fn(async () => "opened"),
    };
    try {
      const html = renderToStaticMarkup(createElement(CompanyWorkspaceView, { company }));
      expect(html).toContain("Open folder");
      expect(html).toContain("Open in VS Code");
      expect(html).toContain("Open in Cursor");
    } finally {
      delete (window as unknown as { ogb?: unknown }).ogb;
    }
  });
});
