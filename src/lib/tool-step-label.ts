import { composioActionPhrase } from "@/lib/approval-summary";
import { activityText, isNoticeCode } from "@/lib/activity-text";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import type { Message } from "@/state/store";

type StepTool = Pick<NonNullable<Message["tool"]>, "name" | "summary" | "nameCode" | "nameParams" | "whose" | "label">;

const STEP_KEYS: Record<string, LocaleKey> = {
  bash: "toolStep.runCommand",
  shell: "toolStep.runCommand",
  terminal: "toolStep.runCommand",
  run_command: "toolStep.runCommand",
  execute: "toolStep.runCommand",
  computer_exec: "toolStep.runCommand",
  read: "toolStep.readFile",
  read_file: "toolStep.readFile",
  view: "toolStep.readFile",
  write: "toolStep.writeFile",
  create_file: "toolStep.writeFile",
  edit: "toolStep.editFile",
  multiedit: "toolStep.editFile",
  str_replace: "toolStep.editFile",
  apply_patch: "toolStep.editFile",
  notebookedit: "toolStep.editFile",
  delete: "toolStep.deleteFile",
  grep: "toolStep.searchFiles",
  glob: "toolStep.searchFiles",
  find: "toolStep.searchFiles",
  search: "toolStep.searchFiles",
  ls: "toolStep.searchFiles",
  websearch: "toolStep.searchWeb",
  web_search: "toolStep.searchWeb",
  webfetch: "toolStep.openWebPage",
  web_fetch: "toolStep.openWebPage",
  fetch: "toolStep.openWebPage",
  open_url: "toolStep.openWebPage",
  screenshot: "toolStep.lookAtScreen",
  computer_screenshot: "toolStep.lookAtScreen",
  click: "toolStep.useComputer",
  type_text: "toolStep.useComputer",
  press_key: "toolStep.useComputer",
  scroll: "toolStep.useComputer",
  computer_batch: "toolStep.useComputer",
  todowrite: "toolStep.updatePlan",
  update_plan: "toolStep.updatePlan",
  task: "toolStep.askHelper",
  agent: "toolStep.askHelper",
  think: "toolStep.think",
  list_bots: "toolStep.checkTeam",
  trigger: "toolStep.manageAutomations",
  trigger_info: "toolStep.checkAutomations",
  tool: "toolStep.useTool",
  other: "toolStep.useTool",
  mcp: "toolStep.useTool",
};

const RUNNING_KEYS: Record<string, LocaleKey> = {
  "toolStep.runCommand": "toolStep.running.runCommand",
  "toolStep.readFile": "toolStep.running.readFile",
  "toolStep.writeFile": "toolStep.running.writeFile",
  "toolStep.editFile": "toolStep.running.editFile",
  "toolStep.deleteFile": "toolStep.running.deleteFile",
  "toolStep.searchFiles": "toolStep.running.searchFiles",
  "toolStep.searchWeb": "toolStep.running.searchWeb",
  "toolStep.openWebPage": "toolStep.running.openWebPage",
  "toolStep.lookAtScreen": "toolStep.running.lookAtScreen",
  "toolStep.useComputer": "toolStep.running.useComputer",
  "toolStep.useBrowser": "toolStep.running.useBrowser",
  "toolStep.updatePlan": "toolStep.running.updatePlan",
  "toolStep.askHelper": "toolStep.running.askHelper",
  "toolStep.think": "toolStep.running.think",
  "toolStep.checkTeam": "toolStep.running.checkTeam",
  "toolStep.manageAutomations": "toolStep.running.manageAutomations",
  "toolStep.checkAutomations": "toolStep.running.checkAutomations",
};

function sentence(words: string): string {
  const flat = words.replace(/\s+/g, " ").trim();
  return flat ? flat[0]!.toLocaleUpperCase() + flat.slice(1) : flat;
}

/** Whose own app or MCP server a step used, after its label: "Fetch emails · using Ada's Gmail". */
export function withWhose(label: string, tool: Pick<StepTool, "whose">): string {
  return tool.whose ? `${label} · ${t("toolStep.usingWhose", { person: tool.whose.person, app: tool.whose.app })}` : label;
}

export function toolStepLabel(tool: StepTool): string {
  return withWhose(stepWords(tool), tool);
}

/** One plain sentence under a step, from the step's own state: what it is doing while it runs, what it finished as. */
export function toolStepStatusLine(tool: StepTool & { ok?: boolean }, live: boolean): string {
  if (tool.ok === false) return t("toolStep.status.failed");
  if (tool.ok === true) return t("toolStep.status.done");
  if (!live) return t("toolStep.status.waiting");
  return t(runningKey(tool) ?? "toolStep.status.working");
}

function runningKey(tool: StepTool): LocaleKey | undefined {
  if (tool.label) return undefined;
  if (tool.summary) return RUNNING_KEYS["toolStep.runCommand"];
  if (isNoticeCode(tool.nameCode)) return undefined;
  const { name } = tool;
  if (/\s/.test(name)) return undefined;
  const bare = name.replace(/^mcp__.+?__(?=.)/, "");
  if (/(?:^|_)browser_/i.test(bare)) return RUNNING_KEYS["toolStep.useBrowser"];
  return RUNNING_KEYS[STEP_KEYS[bare.toLowerCase()] ?? ""];
}

function stepWords(tool: StepTool): string {
  const { name } = tool;
  if (tool.label) return tool.label;
  // Codex and ACP title a command's chip with the command line; only a command carries a summary.
  if (tool.summary) return t("toolStep.runCommand");
  if (isNoticeCode(tool.nameCode)) return activityText(tool, name);
  if (/\s/.test(name)) return name;
  const bare = name.replace(/^mcp__.+?__(?=.)/, "");
  if (/(?:^|_)browser_/i.test(bare)) return t("toolStep.useBrowser");
  const key = STEP_KEYS[bare.toLowerCase()];
  if (key) return t(key);
  const composio = composioActionPhrase(bare);
  if (composio) return sentence(composio);
  const words = bare
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.:]+/g, " ")
    .toLowerCase();
  return sentence(words) || t("toolStep.useTool");
}
