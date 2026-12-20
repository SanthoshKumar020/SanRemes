import { describe, expect, it } from "vitest";

import { classifyTool } from "./classify.ts";
import { evaluateGate } from "./engine.ts";
import { defaultManifest } from "./manifest.ts";
import type { ScopeManifest } from "./types.ts";

const manifest = (overrides: Partial<ScopeManifest> = {}): ScopeManifest => ({
  ...defaultManifest("bot-1"),
  ...overrides,
});

describe("classifyTool", () => {
  it("maps the dangerous tools to their classes", () => {
    expect(classifyTool("vm_exec")).toBe("shell");
    expect(classifyTool("run_python")).toBe("shell");
    expect(classifyTool("write_file")).toBe("file-write");
    expect(classifyTool("delete_file")).toBe("file-delete");
    expect(classifyTool("shared_computer")).toBe("computer-use");
    expect(classifyTool("mcp__composio__GMAIL_SEND_EMAIL")).toBe("send");
    expect(classifyTool("mcp__linear__invoke_api_endpoint")).toBe("send");
    expect(classifyTool("fill_login")).toBe("other");
  });

  it("maps reads and network tools", () => {
    expect(classifyTool("read_file")).toBe("read");
    expect(classifyTool("list_bots")).toBe("read");
    expect(classifyTool("mcp__linear__list_issues")).toBe("read");
    expect(classifyTool("web_search")).toBe("network");
    expect(classifyTool("session_search")).toBe("read");
  });

  it("returns null for a tool no rule knows", () => {
    expect(classifyTool("definitely_not_a_tool_xyz")).toBeNull();
    expect(classifyTool("")).toBeNull();
  });
});

describe("evaluateGate", () => {
  it("allows reads and network under the default manifest", () => {
    expect(evaluateGate({ botId: "bot-1", tool: "read_file", manifest: manifest() }).verdict).toBe("allow");
    expect(evaluateGate({ botId: "bot-1", tool: "web_search", manifest: manifest() }).verdict).toBe("allow");
  });

  it("asks for shell, file writes and sends under the default manifest", () => {
    for (const tool of ["vm_exec", "write_file", "shared_computer", "mcp__composio__GMAIL_SEND_EMAIL"]) {
      expect(evaluateGate({ botId: "bot-1", tool, manifest: manifest() }).verdict).toBe("ask");
    }
  });

  it("denies an unknown tool", () => {
    const decision = evaluateGate({ botId: "bot-1", tool: "definitely_not_a_tool_xyz", manifest: manifest() });
    expect(decision.verdict).toBe("deny");
    expect(decision.rule).toBe("governance.unknown-tool");
  });

  it("asks, instead of denying as unknown, for the agents catalog's coordination tools", () => {
    for (const tool of [
      "mcp__agents__coordinate_bots",
      "agents__coordinate_bots",
      "agents_coordinate_bots",
      "close_thread",
      "manage_room",
      "retry_thread",
      "use_tool",
      "message_person",
      "report_bug",
    ]) {
      const decision = evaluateGate({ botId: "bot-1", tool, manifest: manifest() });
      expect(decision.verdict, tool).toBe("ask");
      expect(decision.rule, tool).not.toBe("governance.unknown-tool");
    }
  });

  it("allows the first-party coordination and proposal tools under the default manifest", () => {
    for (const tool of [
      "coordinate_bots",
      "propose_profile",
      "propose_team_setup",
      "propose_bot_deletion",
      "create_bot",
      "skill_manage",
      "trigger",
      "delete_trigger",
    ]) {
      const decision = evaluateGate({ botId: "bot-1", tool, manifest: manifest() });
      expect(decision.verdict, tool).toBe("allow");
      expect(decision.rule, tool).toBe("governance.tool.allow");
    }
  });

  it("lets a stored manifest still ask about a coordination tool the default allows", () => {
    const stored = manifest({ tools: { coordinate_bots: "ask" } });
    const decision = evaluateGate({ botId: "bot-1", tool: "coordinate_bots", manifest: stored });
    expect(decision.verdict).toBe("ask");
    expect(decision.rule).toBe("governance.tool.ask");
  });

  it("allows the agents catalog's read-only helpers under the default manifest", () => {
    for (const tool of ["decide", "extract", "agents__decide", "agents__extract", "list_room_targets", "agents__list_room_targets", "list_bots", "agents__list_bots"]) {
      expect(evaluateGate({ botId: "bot-1", tool, manifest: manifest() }).verdict, tool).toBe("allow");
    }
  });

  it("denies an unknown tool under the agents server as unknown-tool", () => {
    const decision = evaluateGate({ botId: "bot-1", tool: "agents__frobnicate", manifest: manifest() });
    expect(decision.verdict).toBe("deny");
    expect(decision.rule).toBe("governance.unknown-tool");
  });

  it("denies credential tools by default and asks even when the manifest allows them", () => {
    expect(evaluateGate({ botId: "bot-1", tool: "fill_login", manifest: manifest() }).verdict).toBe("deny");
    const allowed = manifest({ tools: { fill_login: "allow" } });
    const decision = evaluateGate({ botId: "bot-1", tool: "fill_login", manifest: allowed });
    expect(decision.verdict).toBe("ask");
    expect(decision.rule).toBe("governance.always-ask");
  });

  it("keeps a deny for credential tools even though they always ask", () => {
    const denied = manifest({ tools: { request_sign_in: "deny" } });
    const decision = evaluateGate({ botId: "bot-1", tool: "request_sign_in", manifest: denied });
    expect(decision.verdict).toBe("deny");
    expect(decision.rule).toBe("governance.tool.deny");
  });

  it("asks for every credential tool whose class is allowed", () => {
    const allowed = manifest({
      tools: {},
      classes: { ...defaultManifest("bot-1").classes, other: "allow" },
    });
    for (const tool of ["fill_login", "request_sign_in", "request_credential"]) {
      const decision = evaluateGate({ botId: "bot-1", tool, manifest: allowed });
      expect(decision.verdict).toBe("ask");
      expect(decision.rule).toBe("governance.always-ask");
    }
  });

  it("lets a named-tool verdict beat its class verdict", () => {
    const denied = manifest({ tools: { web_search: "deny" } });
    expect(evaluateGate({ botId: "bot-1", tool: "web_search", manifest: denied }).verdict).toBe("deny");
    const allowed = manifest({ tools: { vm_exec: "allow" } });
    expect(evaluateGate({ botId: "bot-1", tool: "vm_exec", manifest: allowed, args: { command: "echo hi" } }).verdict).toBe("allow");
  });

  it.skipIf(process.platform === "win32")("denies a never-list shell command even when the manifest allows shell", () => {
    const allowed = manifest({ classes: { ...defaultManifest("bot-1").classes, shell: "allow" } });
    const decision = evaluateGate({ botId: "bot-1", tool: "vm_exec", manifest: allowed, args: { command: "rm -rf /" } });
    expect(decision.verdict).toBe("deny");
    expect(decision.rule).toBe("governance.safety-floor");
  });

  it("denies file writes touching confidential data unless the class is allowed and the session covers it", () => {
    const args = { path: "/home/user/.env" };
    expect(evaluateGate({ botId: "bot-1", tool: "write_file", manifest: manifest(), args }).verdict).toBe("deny");
    const allowed = manifest({ classes: { ...defaultManifest("bot-1").classes, "file-write": "allow" } });
    expect(evaluateGate({ botId: "bot-1", tool: "write_file", manifest: allowed, args }).verdict).toBe("deny");
    expect(evaluateGate({
      botId: "bot-1", tool: "write_file", manifest: allowed, args,
      sessionScope: { allowConfidential: true, updatedAt: new Date().toISOString() },
    }).verdict).toBe("allow");
  });

  it("does not treat a public path as confidential", () => {
    const decision = evaluateGate({
      botId: "bot-1", tool: "write_file", manifest: manifest(), args: { path: "/home/user/notes.txt" },
    });
    expect(decision.verdict).toBe("ask");
  });

  it("asks on a payment even when the manifest allows the class and names the tool", () => {
    const allowed = manifest({
      classes: { ...defaultManifest("bot-1").classes, other: "allow", send: "allow" },
      tools: { STRIPE_CREATE_PAYMENT_INTENT: "allow" },
    });
    for (const tool of ["STRIPE_CREATE_PAYMENT_INTENT", "STRIPE_CREATE_CHECKOUT_SESSION", "pay_invoice", "mcp__composio__STRIPE_CREATE_REFUND"]) {
      const decision = evaluateGate({ botId: "bot-1", tool, manifest: allowed });
      expect(decision.verdict, tool).toBe("ask");
      expect(decision.rule, tool).toBe("governance.payment");
    }
  });

  it("denies when the gate itself throws", () => {
    const decision = evaluateGate({ botId: "bot-1", tool: "write_file", manifest: manifest(), args: throwingArgs() });
    expect(decision.verdict).toBe("deny");
    expect(decision.rule).toBe("governance.error");
  });
});

function throwingArgs(): unknown {
  const args: Record<string, unknown> = {};
  Object.defineProperty(args, "path", { enumerable: true, get(): string { throw new Error("boom"); } });
  return args;
}
