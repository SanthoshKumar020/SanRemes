/** What the critique found wrong with a draft. An empty list means the draft stands as-is. */
export interface Critique {
  issues: string[];
}

/** Paths where a self-critique pass is worth its cost: generated code and anything the person sends out. */
export type ReflectPath = "code" | "application" | "message" | "note";

const REFLECT_PATHS: ReadonlySet<ReflectPath> = new Set(["code", "application"]);

export function shouldReflect(path: ReflectPath, options?: { always?: boolean }): boolean {
  return options?.always === true || REFLECT_PATHS.has(path);
}

export interface ReflectArgs {
  draft: string;
  criteria: readonly string[];
  /** False skips the pass entirely and returns the draft unchanged. */
  enabled: boolean;
  /** The critic: usually a model call supplied by the caller. */
  critique: (draft: string, criteria: readonly string[]) => Critique | Promise<Critique>;
  /** The rewriter: usually a model call supplied by the caller. */
  rewrite: (draft: string, critique: Critique) => string | Promise<string>;
}

export interface ReflectResult {
  output: string;
  rewritten: boolean;
  issues: string[];
}

/** Critiques a draft once and rewrites it once when the critique finds issues. Never loops. */
export async function reflectDraft(args: ReflectArgs): Promise<ReflectResult> {
  if (!args.enabled) return { output: args.draft, rewritten: false, issues: [] };
  const critique = await args.critique(args.draft, args.criteria);
  if (critique.issues.length === 0) return { output: args.draft, rewritten: false, issues: [] };
  const output = await args.rewrite(args.draft, critique);
  return { output, rewritten: true, issues: critique.issues };
}
