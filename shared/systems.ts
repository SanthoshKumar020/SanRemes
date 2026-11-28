// A System is a named, reusable bundle of instructions: the objective, the
// instructions, the context to consult, the expected output, the tools it may
// use and the model it prefers. A System is built once in a form and attached
// to a chat with one click, instead of rewriting a long prompt every time.
// (Structured AI Systems: objective + instructions + context + expected
// output + tools + model.)
import type { ModelSelection } from "./wire.ts";
import { parseToolScope } from "./tool-scope.ts";

export type SystemContextKind = "project" | "file" | "note";

export interface SystemContextSource {
  kind: SystemContextKind;
  /** Project id, a path in the bot's working folder, or a short note. */
  ref: string;
  label?: string;
}

export type SystemOutputFormat = { kind: "text" } | { kind: "json"; schema: string };

export interface SystemRecord {
  id: string;
  name: string;
  description: string;
  objective: string;
  instructions: string;
  contextSources: SystemContextSource[];
  outputFormat: SystemOutputFormat;
  /** Tool selectors, same format as a tool scope allow list (native:<name>,
   * mcp:<server>:<name>, with * wildcards). Empty means no restriction. */
  allowedTools: string[];
  /** Preferred model for chats running inside this System. Absent means the
   * chat keeps its own model. */
  model?: ModelSelection;
  /** Shipped with the app. Builtins are editable and duplicable like any
   * System; deleting one removes it for good. */
  builtin?: boolean;
  version: number;
  createdAt: number;
  updatedAt: number;
}

export type SystemInput = Omit<SystemRecord, "id" | "version" | "createdAt" | "updatedAt" | "builtin"> & {
  id?: string;
};

export const SYSTEM_NAME_MAX = 80;
export const SYSTEM_DESCRIPTION_MAX = 500;
export const SYSTEM_OBJECTIVE_MAX = 2000;
export const SYSTEM_INSTRUCTIONS_MAX = 20000;
export const SYSTEM_SCHEMA_MAX = 20000;
export const SYSTEM_CONTEXT_MAX = 20;
export const SYSTEM_TOOLS_MAX = 200;
export const MAX_SYSTEMS = 100;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? "" : trimmed.slice(0, max);
}

function sanitizeContextSource(value: unknown): SystemContextSource | undefined {
  if (!isPlainObject(value)) return undefined;
  const kind = value.kind;
  if (kind !== "project" && kind !== "file" && kind !== "note") return undefined;
  const ref = typeof value.ref === "string" ? value.ref.trim().slice(0, 500) : "";
  if (!ref) return undefined;
  const label = typeof value.label === "string" && value.label.trim() ? value.label.trim().slice(0, 120) : undefined;
  return label === undefined ? { kind, ref } : { kind, ref, label };
}

function sanitizeModel(value: unknown): ModelSelection | undefined {
  if (!isPlainObject(value)) return undefined;
  if (typeof value.instanceId !== "string" || !value.instanceId.trim()) return undefined;
  if (typeof value.model !== "string" || !value.model.trim()) return undefined;
  const selection: ModelSelection = { instanceId: value.instanceId.trim(), model: value.model.trim() };
  if (typeof value.effort === "string" && value.effort.trim()) selection.effort = value.effort as ModelSelection["effort"];
  if (typeof value.variant === "string" && value.variant.trim()) selection.variant = value.variant.trim();
  return selection;
}

/** Validate and clamp a client-supplied System. Returns undefined when the
 * input is not a System at all (missing name, wrong shapes). */
export function sanitizeSystemInput(value: unknown): SystemInput | undefined {
  if (!isPlainObject(value)) return undefined;
  const name = text(value.name, SYSTEM_NAME_MAX);
  if (!name) return undefined;
  const outputFormat = isPlainObject(value.outputFormat) ? value.outputFormat : undefined;
  let format: SystemOutputFormat = { kind: "text" };
  if (outputFormat?.kind === "json") {
    const schema = typeof outputFormat.schema === "string" ? outputFormat.schema.trim().slice(0, SYSTEM_SCHEMA_MAX) : "";
    if (!schema) return undefined;
    try {
      const parsed: unknown = JSON.parse(schema);
      if (!isPlainObject(parsed) && !Array.isArray(parsed)) return undefined;
    } catch {
      return undefined;
    }
    format = { kind: "json", schema };
  }
  const sources = Array.isArray(value.contextSources) ? value.contextSources : [];
  const contextSources = sources
    .map((source) => sanitizeContextSource(source))
    .filter((source): source is SystemContextSource => source !== undefined)
    .slice(0, SYSTEM_CONTEXT_MAX);
  const tools = Array.isArray(value.allowedTools) ? value.allowedTools : [];
  const allowedTools = [...new Set(
    tools.filter((tool): tool is string => typeof tool === "string" && tool.trim().length > 0 && tool.length <= 1024)
      .map((tool) => tool.trim())
      .filter((tool) => parseToolScope({ allow: [tool] }).ok),
  )].slice(0, SYSTEM_TOOLS_MAX);
  const input: SystemInput = {
    name,
    description: text(value.description, SYSTEM_DESCRIPTION_MAX) ?? "",
    objective: text(value.objective, SYSTEM_OBJECTIVE_MAX) ?? "",
    instructions: text(value.instructions, SYSTEM_INSTRUCTIONS_MAX) ?? "",
    contextSources,
    outputFormat: format,
    allowedTools,
  };
  const model = sanitizeModel(value.model);
  if (model) input.model = model;
  if (typeof value.id === "string" && value.id.trim()) input.id = value.id.trim().slice(0, 128);
  return input;
}

export function newSystemInput(): SystemInput {
  return {
    name: "",
    description: "",
    objective: "",
    instructions: "",
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  };
}
