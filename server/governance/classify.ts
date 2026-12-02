import { isOutboundTool, isReadOnlyTool } from "../../shared/outbound.ts";
import { isReadOnlyAgentTool } from "../agent-tool-policy.ts";
import type { GovernanceToolClass } from "./types.ts";

const SHELL_TOOLS = new Set([
  "vm_exec",
  "run_python",
  "exec",
  "exec_status",
  "bash",
  "shell",
  "COMPOSIO_REMOTE_WORKBENCH",
  "COMPOSIO_REMOTE_BASH_TOOL",
]);

const FILE_WRITE_TOOLS = new Set([
  "write_file",
  "edit_file",
  "append_file",
  "create_file",
  "save_file",
  "workspace_apply",
]);

const FILE_DELETE_TOOLS = new Set(["delete_file", "remove_file"]);

const COMPUTER_USE_TOOLS = new Set([
  "shared_computer",
  "computer_call",
  "run_command",
  "select_computer",
  "click",
  "type_text",
  "press_key",
  "screenshot",
  "scroll",
  "open_url",
]);

/** Credential tools are denied unless a manifest explicitly allows the named tool. */
export const CREDENTIAL_TOOLS = new Set(["fill_login", "request_sign_in", "request_credential"]);

/** Tools that always ask a person, even when a manifest allows them: a saved login must never be filled without a card. */
export function isAlwaysAskTool(tool: string): boolean {
  return CREDENTIAL_TOOLS.has(bareToolName(tool));
}

const NETWORK_TOOLS = new Set([
  "web_search",
  "websearch",
  "search_web",
  "research_search",
  "research_endpoint",
  "research_call",
  "agent_reach",
  "x_search",
  "deep_research",
  "fetch",
  "web_fetch",
  "http_request",
]);

const READ_TOOLS = new Set([
  "read_file",
  "list_files",
  "attach_file",
  "session_search",
  "tool_result_read",
  "skills_list",
  "trigger_info",
  "assignment_status",
  "usage_limits",
  "what_changed",
  "list_unread_notifications",
  "check_app_hosting",
  "meeting_status",
]);

function bareToolName(tool: string): string {
  return tool.replace(/^mcp__[^_]+__/, "").toLowerCase();
}

/**
 * The class a tool name belongs to, or null when no rule knows it: the gate
 * denies what it cannot classify. MCP tools name their server first, so the
 * action part decides; a raw API endpoint is a send, whatever it calls.
 */
export function classifyTool(tool: string): GovernanceToolClass | null {
  if (!tool || typeof tool !== "string") return null;
  const bare = bareToolName(tool);
  if (SHELL_TOOLS.has(bare) || SHELL_TOOLS.has(tool)) return "shell";
  if (FILE_WRITE_TOOLS.has(bare)) return "file-write";
  if (FILE_DELETE_TOOLS.has(bare)) return "file-delete";
  if (COMPUTER_USE_TOOLS.has(bare) || bare.startsWith("computer_") || bare.startsWith("browser_")) return "computer-use";
  if (CREDENTIAL_TOOLS.has(bare)) return "other";
  if (isOutboundTool(tool)) return "send";
  if (NETWORK_TOOLS.has(bare)) return "network";
  if (READ_TOOLS.has(bare) || isReadOnlyAgentTool(bare) || isReadOnlyTool(tool)) return "read";
  if (tool.startsWith("mcp__") || tool.startsWith("COMPOSIO_")) return "other";
  if (/^(list|get|fetch|search|find|retrieve|lookup|view|check|count|show)_/.test(bare)) return "read";
  if (/^(create|update|set|save|append|edit|delete|remove|rename|move|publish|schedule|start|stop|run|share|invite|propose|trigger|memory_|skill_|burst|wait_|check_back|cancel_)/.test(bare)) return "other";
  return null;
}
