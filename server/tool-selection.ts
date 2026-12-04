import { TOOL_GROUPS, type ToolGroup } from "../shared/tool-groups.ts";
import type { ToolScope } from "../shared/tool-scope.ts";
import { TOOL_GROUP_MEMBERS } from "./drivers/agents-tool-groups.ts";

export interface ToolGroupSelection {
  groups: ToolGroup[];
  method: "keyword" | "none";
  confidence: number;
  reasons: string[];
}

/** Name words pay 6 and description words pay 2, the same bar as the task router's keyword route. */
const GROUP_KEYWORDS: Readonly<Record<ToolGroup, { names: readonly string[]; words: readonly string[] }>> = {
  meetings: { names: ["meeting", "meetings"], words: ["schedule", "calendar", "invite"] },
  data: { names: ["data"], words: ["run", "code", "python", "analyse", "analyze", "csv"] },
  pages: { names: ["page", "pages"], words: ["show", "artifact", "website", "html"] },
  images: { names: ["image", "images"], words: ["picture", "generate"] },
  email: { names: ["email", "mail"], words: ["send"] },
};

function requestTokens(text: string): Set<string> {
  const found = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (raw.length < 3) continue;
    found.add(raw);
  }
  return found;
}

/** The tool groups a request clearly asks for: a group joins only at score 6 with a margin of 2 over the
 * next group, so an ambiguous request selects nothing and the turn mounts everything it does today. */
export function selectToolGroups(text: string, groups: readonly ToolGroup[] = TOOL_GROUPS): ToolGroupSelection {
  const request = requestTokens(text);
  const scored = TOOL_GROUPS.filter((group) => groups.includes(group)).map((group) => {
    let score = 0;
    const matched: string[] = [];
    for (const token of GROUP_KEYWORDS[group].names) {
      if (request.has(token)) {
        score += 6;
        matched.push(token);
      }
    }
    for (const token of GROUP_KEYWORDS[group].words) {
      if (request.has(token)) {
        score += 2;
        if (!matched.includes(token)) matched.push(token);
      }
    }
    return { group, score, matched };
  }).sort((a, b) => b.score - a.score);
  const selected: { group: ToolGroup; score: number; matched: string[] }[] = [];
  for (let i = 0; i < scored.length; i++) {
    const entry = scored[i]!;
    if (entry.score < 6) break;
    if (entry.score - (scored[i + 1]?.score ?? 0) < 2) break;
    selected.push(entry);
  }
  if (selected.length === 0) {
    return { groups: [], method: "none", confidence: 0, reasons: ["no tool group matched this request"] };
  }
  const top = selected[0]!;
  return {
    groups: selected.map((entry) => entry.group),
    method: "keyword",
    confidence: top.score >= 12 ? 0.85 : 0.7,
    reasons: [`matches ${top.matched.slice(0, 2).map((token) => `'${token}'`).join(", ")}`],
  };
}

/** The MCP-server scope for `groups`: nothing when no group is selected, so the turn mounts everything it
 * does today; otherwise a deny list over the unselected groups' servers, which keeps the core servers, the
 * selected groups' servers, and every custom server. */
export function toolScopeForSelection(groups: readonly ToolGroup[]): ToolScope | undefined {
  if (groups.length === 0) return undefined;
  const selected = new Set(groups);
  const deny = TOOL_GROUPS.flatMap((group) => selected.has(group)
    ? []
    : TOOL_GROUP_MEMBERS[group].servers.map((server) => `mcp:${server}:*`));
  return deny.length === 0 ? undefined : { deny };
}
