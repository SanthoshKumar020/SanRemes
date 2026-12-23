import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceCommandResult } from "../../../shared/workspace";

vi.stubGlobal("window", {});

const { WorkspaceTerminalDock } = await import("./WorkspaceTerminalDock");

const run = (command: string, stdout = ""): WorkspaceCommandResult => ({
  command, exitCode: 0, stdout, stderr: "", timedOut: false, truncated: false, durationMs: 12,
});
const draw = (runs: WorkspaceCommandResult[]) => renderToStaticMarkup(createElement(WorkspaceTerminalDock, {
  runs, command: "", commandRunning: false, commandError: "", onCommandChange: () => {}, onRun: () => {},
}));

describe("WorkspaceTerminalDock", () => {
  it("renders the dock with its run control and empty state", () => {
    const html = draw([]);
    expect(html).toContain("workspace-terminal-dock");
    expect(html).toContain("Terminal");
    expect(html).toContain("Commands run here show their output here.");
    expect(html).toContain("Run");
  });

  it("shows the latest run first with its output", () => {
    const html = draw([run("npm test", "2 passed\n"), run("echo hi", "hi\n")]);
    expect(html).toContain("npm test");
    expect(html).toContain("2 passed");
    expect(html).toContain("echo hi");
    expect(html.indexOf("npm test")).toBeLessThan(html.indexOf("echo hi"));
  });

  it("keeps a long command reachable behind its title and expand control", () => {
    const long = "npm run test -- --watchAll=false --coverage --testPathPattern=workspace/components/company";
    const html = draw([run(long)]);
    expect(html).toContain(`title="${long}"`);
    expect(html).toContain("Show full text");
  });

  it("scrolls inside the dock instead of growing the page", () => {
    const html = draw([run("echo hi", "hi\n")]);
    expect(html).toContain("overflow-y-auto");
    expect(html).toContain("h-56");
  });
});
