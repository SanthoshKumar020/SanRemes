// The Check loop, ported as a pattern from Craft Anything (storytold/craft-anything):
// compare a build against a reference, list what does not match, and refine in
// bounded rounds. Upstream runs the same checks after each builder turn
// (`rebuild_check`) and stops retrying a comparison another builder turn cannot
// resolve, keeping it unverified. This module is the same shape in pure functions
// over observations the caller supplies; it fetches nothing and screenshots
// nothing itself. What it can compare here, and what still needs the
// craft-anything engine, is in docs/agents/craft-anything-check-loop.md.

/** Refinement rounds after the first build; upstream `rebuild` defaults to 2. */
export const DEFAULT_CHECK_ROUNDS = 2;

export interface CheckObservation {
  /** Visible text of the page or app, one line per element. */
  text?: string;
  /** Headings and controls in the order they appear. */
  outline?: string[];
  /** Named numeric measurements (widths, positions, spacing) in pixels. */
  measurements?: Record<string, number>;
  /** Hash of the screenshot file, when one was taken. */
  screenshotSha256?: string;
}

export type MismatchKind = "missing" | "extra" | "different" | "unverifiable";

export interface Mismatch {
  kind: MismatchKind;
  /** What was compared: a section name, a measurement name, or a screenshot label. */
  where: string;
  expected?: string;
  actual?: string;
  detail: string;
  /** False when no further builder round can resolve this one; it is then kept unverified. */
  resolvable: boolean;
}

function lines(text: string): string[] {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** Lines in the reference that the build lacks, and lines the build adds. */
export function compareText(reference: string, build: string, where: string): Mismatch[] {
  const refLines = new Set(lines(reference));
  const buildLines = new Set(lines(build));
  const mismatches: Mismatch[] = [];
  for (const line of refLines) {
    if (!buildLines.has(line)) {
      mismatches.push({ kind: "missing", where, expected: line, detail: `Reference has "${line}" and the build does not.`, resolvable: true });
    }
  }
  for (const line of buildLines) {
    if (!refLines.has(line)) {
      mismatches.push({ kind: "extra", where, actual: line, detail: `The build adds "${line}" that the reference does not have.`, resolvable: true });
    }
  }
  return mismatches;
}

/** The same headings and controls, in the same order. */
export function compareOutline(reference: string[], build: string[], where: string): Mismatch[] {
  const mismatches: Mismatch[] = [];
  const longest = Math.max(reference.length, build.length);
  for (let i = 0; i < longest; i += 1) {
    const expected = reference[i];
    const actual = build[i];
    if (expected === actual) continue;
    if (expected === undefined) {
      mismatches.push({ kind: "extra", where, actual, detail: `The build adds "${actual}" at position ${i + 1}.`, resolvable: true });
    } else if (actual === undefined) {
      mismatches.push({ kind: "missing", where, expected, detail: `The build is missing "${expected}" at position ${i + 1}.`, resolvable: true });
    } else {
      mismatches.push({ kind: "different", where, expected, actual, detail: `Position ${i + 1} is "${actual}" instead of "${expected}".`, resolvable: true });
    }
  }
  return mismatches;
}

/** Named measurements within `tolerance` pixels; a missing measurement is a mismatch, not a pass. */
export function compareMeasurements(reference: Record<string, number>, build: Record<string, number>, tolerance = 1): Mismatch[] {
  const mismatches: Mismatch[] = [];
  for (const [name, expected] of Object.entries(reference)) {
    const actual = build[name];
    if (actual === undefined) {
      mismatches.push({ kind: "missing", where: name, expected: String(expected), detail: `No measurement for "${name}" in the build.`, resolvable: true });
    } else if (Math.abs(actual - expected) > tolerance) {
      mismatches.push({ kind: "different", where: name, expected: String(expected), actual: String(actual), detail: `"${name}" measures ${actual}px against ${expected}px in the reference.`, resolvable: true });
    }
  }
  return mismatches;
}

/** A screenshot hash only proves an exact match. Anything else is unverifiable here: pixel
 * comparison needs the craft-anything engine, so it is reported, never guessed at. */
export function compareScreenshot(referenceSha: string | undefined, buildSha: string | undefined, where: string): Mismatch[] {
  if (referenceSha === undefined || buildSha === undefined) {
    return [{ kind: "unverifiable", where, detail: `No screenshot to compare for "${where}".`, resolvable: false }];
  }
  if (referenceSha === buildSha) return [];
  return [{ kind: "different", where, detail: `The "${where}" screenshots differ; pixel comparison needs the craft-anything engine.`, resolvable: false }];
}

/** Every comparison the observations support, in one list. */
export function checkBuild(reference: CheckObservation, build: CheckObservation, tolerance = 1): Mismatch[] {
  const mismatches: Mismatch[] = [];
  if (reference.text !== undefined && build.text !== undefined) mismatches.push(...compareText(reference.text, build.text, "text"));
  if (reference.outline !== undefined && build.outline !== undefined) mismatches.push(...compareOutline(reference.outline, build.outline, "outline"));
  if (reference.measurements !== undefined && build.measurements !== undefined) {
    mismatches.push(...compareMeasurements(reference.measurements, build.measurements, tolerance));
  }
  mismatches.push(...compareScreenshot(reference.screenshotSha256, build.screenshotSha256, "screenshot"));
  return mismatches;
}

export interface RefinePlan {
  /** One fix step per resolvable mismatch, most severe first. */
  steps: string[];
  /** True when nothing resolvable remains, or the rounds are spent. */
  done: boolean;
  /** Mismatches no further round can resolve; kept unverified, never retried. */
  remaining: Mismatch[];
  /** The next round number, or null when the loop stops. */
  nextRound: number | null;
}

const KIND_ORDER: Record<MismatchKind, number> = { missing: 0, different: 1, extra: 2, unverifiable: 3 };

/** Turn a check into the next builder round: fix what the last check found, in order,
 * and stop when the rounds are spent or only unresolvable mismatches remain. */
export function refinePlan(mismatches: Mismatch[], roundsUsed: number, maxRounds: number = DEFAULT_CHECK_ROUNDS): RefinePlan {
  const resolvable = mismatches.filter((mismatch) => mismatch.resolvable).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const remaining = mismatches.filter((mismatch) => !mismatch.resolvable);
  const steps = resolvable.map((mismatch) => mismatch.detail);
  const done = resolvable.length === 0 || roundsUsed >= maxRounds;
  return { steps, done, remaining, nextRound: done ? null : roundsUsed + 1 };
}
