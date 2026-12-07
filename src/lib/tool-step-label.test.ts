import { describe, expect, it } from "vitest";
import { setLocale } from "./i18n";
import { toolStepLabel, toolStepStatusLine } from "./tool-step-label";

describe("toolStepStatusLine", () => {
  it("says what a running step is doing, in the step's own words", () => {
    expect(toolStepStatusLine({ name: "Bash", summary: "pnpm test" }, true)).toBe("Running the command…");
    expect(toolStepStatusLine({ name: "Read" }, true)).toBe("Reading the file…");
    expect(toolStepStatusLine({ name: "Edit" }, true)).toBe("Saving the change…");
    expect(toolStepStatusLine({ name: "WebSearch" }, true)).toBe("Searching the web…");
    expect(toolStepStatusLine({ name: "mcp__omb__computer_batch" }, true)).toBe("Using the screen…");
    expect(toolStepStatusLine({ name: "agent_browser_click" }, true)).toBe("Using the browser…");
    expect(toolStepStatusLine({ name: "Think" }, true)).toBe("Thinking…");
  });

  it("falls back to one plain line for a step with its own wording", () => {
    expect(toolStepStatusLine({ name: "mcp__agents__mcp_server", label: "Added MCP server linear" }, true)).toBe("Working on this step…");
    expect(toolStepStatusLine({ name: "mcp__notes__query_database" }, true)).toBe("Working on this step…");
  });

  it("says what a finished or failed step came to, from its stored result", () => {
    expect(toolStepStatusLine({ name: "Read", ok: true }, false)).toBe("This step is done.");
    expect(toolStepStatusLine({ name: "Read", ok: false }, false)).toBe("This step did not finish.");
    expect(toolStepStatusLine({ name: "Read" }, false)).toBe("This step has no result to show.");
    expect(toolStepStatusLine({ name: "Read", ok: true }, true)).toBe("This step is done.");
  });
});

describe("toolStepLabel", () => {
  it.each([
    [{ name: "Bash", summary: "pnpm test" }, "Run a command"],
    [{ name: "pwd", summary: "pwd" }, "Run a command"],
    [{ name: "Read" }, "Read a file"],
    [{ name: "WebSearch" }, "Search the web"],
    [{ name: "mcp__omb__computer_batch" }, "Use the screen"],
    [{ name: "mcp__omb__screenshot" }, "Look at the screen"],
    [{ name: "mcp__claude_ai_Gmail__list_bots" }, "Check the team"],
    [{ name: "mcp__agents__trigger" }, "Manage automations"],
    [{ name: "mcp__agents__trigger_info" }, "Check automations"],
    // A chip from an earlier conversation keeps the name its call had.
    [{ name: "mcp__agents__create_trigger" }, "Create trigger"],
    [{ name: "agent_browser_click" }, "Use the browser"],
    [{ name: "GITHUB_GET_A_COMMIT" }, "Get a commit"],
    [{ name: "mcp__composio__LINEAR_CREATE_LINEAR_COMMENT" }, "Create linear comment"],
    [{ name: "mcp__notes__query_database" }, "Query database"],
    [{ name: "NotebookRead" }, "Notebook read"],
    [{ name: "tool" }, "Use a tool"],
    [{ name: "mcp__agents__mcp_server", label: "Removed MCP server linear" }, "Removed MCP server linear"],
  ])("names %o as %s", (tool, label) => {
    expect(toolStepLabel(tool)).toBe(label);
  });

  it("names a command-titled chip as a command, not by its command line", () => {
    expect(toolStepLabel({ name: "ls -la /Users/sam/project", summary: "ls -la /Users/sam/project" })).toBe("Run a command");
  });

  it("says whose own account a step used, after what it did", () => {
    const whose = { person: "Ada", app: "Notion" };
    expect(toolStepLabel({ name: "mcp__own_apps__NOTION_SEARCH_NOTION_PAGE", whose })).toBe(`${toolStepLabel({ name: "mcp__own_apps__NOTION_SEARCH_NOTION_PAGE" })} · using Ada's Notion`);
    expect(toolStepLabel({ name: "mcp__mail__read_inbox", whose: { person: "Ada", app: "mail" } })).toBe("Read inbox · using Ada's mail");
    expect(toolStepLabel({ name: "Bash", summary: "ls", whose })).toBe("Run a command · using Ada's Notion");
  });

  it("keeps a line the server already wrote in words", () => {
    expect(toolStepLabel({ name: "Messaged @Ada" })).toBe("Messaged @Ada");
    expect(toolStepLabel({ name: "Send failed — the sending bot no longer exists" })).toBe("Send failed — the sending bot no longer exists");
  });
});

describe("a server notice on a step", () => {
  const answered = { name: "Resposta entregue à tarefa em espera" };
  it("preserves the server's localized title and still words client-coded notices", () => {
    setLocale("pt-br");
    try {
      expect(toolStepLabel(answered)).toBe(answered.name);
      expect(toolStepLabel({ name: "Resuming after a restart", nameCode: "chat.notice.resumingAfterRestart" })).toBe("Retomando após uma reinicialização");
      expect(toolStepLabel({ name: "Answer passed", nameCode: "toolStep.runCommand" })).toBe("Answer passed");
    } finally {
      setLocale("en");
    }
  });
});
