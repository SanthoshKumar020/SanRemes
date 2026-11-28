import type { ToolScope } from "../../shared/tool-scope.ts";
import type { SystemRecord } from "../../shared/systems.ts";

export interface SystemRenderContext {
  /** Projects already attached to this thread: their context is not inlined twice. */
  threadProjectIds: readonly string[];
  /** The context text of a project the System names, or undefined when unknown. */
  resolveProjectContext: (projectId: string) => string | undefined;
}

function sourceLine(source: SystemRecord["contextSources"][number], context: SystemRenderContext): string {
  const label = source.label ? `${source.label}: ` : "";
  if (source.kind === "project") {
    if (context.threadProjectIds.includes(source.ref)) {
      return `Project ${label}${source.ref} is already attached to this chat; use its context.`;
    }
    const text = context.resolveProjectContext(source.ref);
    return text === undefined
      ? `Project ${label}${source.ref} could not be found; say so instead of guessing its contents.`
      : `Project ${label}${source.ref}:\n${text}`;
  }
  if (source.kind === "file") return `Consult the file at ${label}${source.ref} in the bot's working folder before answering.`;
  return `Note ${label}${source.ref}`;
}

/** The System as one prompt section. A thread's own attachment wins over its
 * bot's default before this is called; this only renders one System. */
export function renderSystemBlock(system: SystemRecord, context: SystemRenderContext): string {
  const lines: string[] = [];
  if (system.objective) lines.push(`Objective: ${system.objective}`);
  if (system.instructions) lines.push(`Instructions:\n${system.instructions}`);
  if (system.contextSources.length > 0) {
    lines.push(`Context:\n${system.contextSources.map((source) => sourceLine(source, context)).join("\n")}`);
  }
  if (system.outputFormat.kind === "json") {
    lines.push(`Expected output: respond with JSON matching this schema:\n${system.outputFormat.schema}`);
  }
  if (system.allowedTools.length > 0) {
    lines.push(`Tools: use only these tools: ${system.allowedTools.join(", ")}. Do not call any other tool.`);
  }
  return `<attached_system name="${system.name}" version="${system.version}">\n${lines.join("\n\n")}\n</attached_system>`;
}

/** A selector covers another when they are equal, or the first is a wildcard
 * for the second's kind (native:*) or server (mcp:<server>:*). */
function selectorCovers(selector: string, other: string): boolean {
  if (selector === other) return true;
  if (selector === "native:*") return other.startsWith("native:");
  if (selector.endsWith(":*") && selector.startsWith("mcp:")) {
    return other.startsWith(selector.slice(0, -1));
  }
  return false;
}

/** The tools a chat running inside a System may call: the System's list,
 * narrowed by the bot's allow list where the two name a tool in common. When
 * they name no tool in common, the System's list governs the chat, because
 * attaching a System to a chat is the more specific choice. The bot's deny
 * list always stays. */
export function intersectToolScope(botScope: ToolScope | undefined, allowedTools: readonly string[]): ToolScope | undefined {
  if (allowedTools.length === 0) return botScope;
  const narrowed = botScope?.allow === undefined
    ? [...allowedTools]
    : allowedTools.filter((tool) => botScope.allow!.some((selector) => selectorCovers(selector, tool)));
  const allow = narrowed.length > 0 ? narrowed : [...allowedTools];
  const scope: ToolScope = { allow };
  if (botScope?.deny?.length) scope.deny = [...botScope.deny];
  return scope;
}

/** Whether a chat running inside this System must answer in JSON. */
export function systemJsonMode(system: SystemRecord): boolean {
  return system.outputFormat.kind === "json";
}
