import { statSync } from "node:fs";
import { join } from "node:path";

import { renderPlaybookForPrompt } from "./playbook.ts";
import { defaultImprovementDir, ImprovementStore } from "./store.ts";

let cache: { stamp: string; text: string } | null = null;

/**
 * Approved global playbook bullets for the system prompt, cached on the
 * playbook file's mtime/size so a turn never re-reads it needlessly.
 * Empty when nothing is approved, which keeps prompts byte-identical.
 */
export function improvementPlaybookPrompt(dir: string = defaultImprovementDir()): string {
  const file = join(dir, "playbook.json");
  let stamp = "none";
  try {
    const stat = statSync(file);
    stamp = `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return "";
  }
  if (cache?.stamp === stamp) return cache.text;
  let text = "";
  try {
    text = renderPlaybookForPrompt(new ImprovementStore(dir).playbook());
  } catch {
    text = "";
  }
  cache = { stamp, text };
  return text;
}
