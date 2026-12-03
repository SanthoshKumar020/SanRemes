// The decision ledger's read tool: before asking the person a question, check whether
// they already ruled on it. A confirmed ruling is their answer: use it instead of asking
// again, and say where it came from.
import { findRuling } from "../decision-ledger.ts";
import type { ToolCallContext, ToolCallResult } from "./agents-call.ts";
import type { Json } from "./agents-client.ts";
import { agentToolAnnotations } from "../agent-tool-policy.ts";

export const DECISION_TOOL_NAMES: ReadonlySet<string> = new Set(["lookup_decision"]);

export async function callDecisionTool(name: string, args: Json, _context: ToolCallContext): Promise<ToolCallResult> {
  if (name !== "lookup_decision") return { text: `Unknown decision tool: ${name}.`, isError: true };
  const question = typeof args.question === "string" ? args.question.trim() : "";
  if (!question) return { text: "lookup_decision needs the question as worded.", isError: true };
  const ruling = findRuling(question);
  if (!ruling) return { text: `No confirmed ruling for "${question}": the person has not ruled on it. Ask them if you need the answer.` };
  return { text: `The person already ruled on "${ruling.question}": ${ruling.ruling} Use that ruling instead of asking again, and say it came from their confirmed decision.` };
}

export const DECISION_TOOL_DEFINITIONS = [
  {
    name: "lookup_decision",
    description: "Before asking the person a question, check whether they already ruled on it: a confirmed ruling is their answer, so use it instead of asking again. Ask them only when there is no ruling.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { question: { type: "string", description: "The question as you would ask it." } },
      required: ["question"],
    },
  },
].map((tool) => {
  const annotations = agentToolAnnotations(tool.name);
  return annotations ? { ...tool, annotations } : tool;
});
