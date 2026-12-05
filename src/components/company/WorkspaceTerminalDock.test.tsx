// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { WorkspaceCommandResult, WorkspaceTerminalOutput, WorkspaceTerminalSession } from "../../../shared/workspace";

const startMock = vi.fn();
const inputMock = vi.fn();
const pollMock = vi.fn();
const stopMock = vi.fn();
vi.mock("@/lib/company-client", () => ({
  startTerminalSession: (...args: unknown[]) => startMock(...args),
  sendTerminalInput: (...args: unknown[]) => inputMock(...args),
  pollTerminalOutput: (...args: unknown[]) => pollMock(...args),
  stopTerminalSession: (...args: unknown[]) => stopMock(...args),
}));

const { WorkspaceTerminalDock } = await import("./WorkspaceTerminalDock");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const run = (command: string, stdout = ""): WorkspaceCommandResult => ({
  command, exitCode: 0, stdout, stderr: "", timedOut: false, truncated: false, durationMs: 12,
});
const session = (overrides: Partial<WorkspaceTerminalSession> = {}): WorkspaceTerminalSession => ({
  sessionId: "s1", companyId: "co", cwd: "/work/repo", running: true, exitCode: null, ...overrides,
});
const output = (chunks: WorkspaceTerminalOutput["chunks"] = [], running = true, nextSeq = 1): WorkspaceTerminalOutput => ({
  sessionId: "s1", running, cwd: "/work/repo", exitCode: null, chunks, nextSeq,
});

const draw = (runs: WorkspaceCommandResult[]) => renderToStaticMarkup(createElement(WorkspaceTerminalDock, {
  companyId: "co", runs, command: "", commandRunning: false, commandError: "", onCommandChange: () => {}, onRun: () => {},
}));

describe("WorkspaceTerminalDock", () => {
  it("renders the dock with its run control and empty state", () => {
    const html = draw([]);
    expect(html).toContain("workspace-terminal-dock");
    expect(html).toContain("Terminal");
    expect(html).toContain("Commands run here show their output here.");
    expect(html).toContain("Run");
    expect(html).toContain("Start terminal");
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
    expect(html).toContain("min-h-56");
    expect(html).toContain("max-h-48");
  });
});

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const buttonNamed = (label: string) => [...host.querySelectorAll("button")].find((one) => one.textContent?.includes(label)) ?? null;

function Harness({ onRun }: { onRun: () => void }) {
  const [command, setCommand] = useState("");
  return createElement(WorkspaceTerminalDock, {
    companyId: "co", runs: [], command, commandRunning: false, commandError: "", onCommandChange: setCommand, onRun,
  });
}

describe("WorkspaceTerminalDock live session", () => {
  beforeEach(async () => {
    setLocale("en");
    startMock.mockReset();
    inputMock.mockReset();
    pollMock.mockReset();
    stopMock.mockReset();
    startMock.mockResolvedValue(session());
    inputMock.mockResolvedValue({ ok: true });
    pollMock.mockResolvedValue(output());
    stopMock.mockResolvedValue({ stopped: true });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(createElement(Harness, { onRun: () => {} })); });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const type = (value: string) => {
    const input = host.querySelector("#workspace-command") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const wait = async (ms: number) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); };

  it("starts a session and streams its polled output into the transcript", async () => {
    pollMock.mockResolvedValueOnce(output([{ seq: 0, text: "hello-from-shell\n", stream: "stdout" }], true, 1));
    await act(async () => { buttonNamed("Start terminal")!.click(); });
    expect(startMock).toHaveBeenCalledWith("co");
    await wait(700);
    expect(text()).toContain("hello-from-shell");
    expect(text()).toContain("Terminal running");
    expect(text()).toContain("/work/repo");
  });

  it("sends typed input to the live session and echoes it", async () => {
    await act(async () => { buttonNamed("Start terminal")!.click(); });
    type("echo hi");
    await act(async () => { buttonNamed("Send")!.click(); });
    expect(inputMock).toHaveBeenCalledWith("co", "s1", "echo hi\n");
    expect(text()).toContain("$ echo hi");
  });

  it("interrupts with Ctrl-C and stops the session", async () => {
    await act(async () => { buttonNamed("Start terminal")!.click(); });
    await act(async () => { buttonNamed("Interrupt")!.click(); });
    expect(inputMock).toHaveBeenCalledWith("co", "s1", "\x03");
    await act(async () => { buttonNamed("Stop")!.click(); });
    expect(stopMock).toHaveBeenCalledWith("co", "s1");
    expect(text()).toContain("Terminal ended.");
    expect(buttonNamed("Start terminal")).not.toBeNull();
  });

  it("shows the session ending when the shell exits", async () => {
    pollMock.mockResolvedValueOnce(output([], false, 1));
    await act(async () => { buttonNamed("Start terminal")!.click(); });
    await wait(700);
    expect(text()).toContain("Terminal ended.");
  });

  it("runs one-shot commands without a session and never touches it", async () => {
    const onRun = vi.fn();
    await act(async () => { root.render(createElement(Harness, { onRun })); });
    type("npm test");
    await act(async () => { buttonNamed("Run")!.click(); });
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
    expect(inputMock).not.toHaveBeenCalled();
  });

  it("says so when the terminal cannot start", async () => {
    startMock.mockRejectedValueOnce(new Error("no shell"));
    await act(async () => { buttonNamed("Start terminal")!.click(); });
    expect(text()).toContain("Could not start the terminal.");
  });
});
