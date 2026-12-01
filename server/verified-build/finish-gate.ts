// The finish gate. It refuses to close a run it cannot prove. Read what it
// names and fix the cause, never the check.
import type { LedgerRow } from "./ledger.ts";

export type FinishMode = "build" | "mockup" | "solo";

export interface FinishAsk {
  text: string;
  state: "closed" | "dropped";
  evidence?: string;
  reason?: string;
}

export interface FinishFinding {
  text: string;
  triage: "accept" | "reject" | "defer" | null;
  reason?: string;
}

export interface FinishFacts {
  title: string;
  pitch: string;
  moment: string;
  verdictWhy: string;
}

export interface FinishMustNotBreak {
  kind: string;
  status: "pass" | "fail";
  summary: string;
}

export interface FinishInput {
  mode: FinishMode;
  ledger: LedgerRow[];
  asks: FinishAsk[];
  findings: FinishFinding[];
  facts: FinishFacts;
  polishPassesClaimed: number;
  polishPassesOnDisk: number;
  mustNotBreak: FinishMustNotBreak[];
}

export interface FinishResult {
  pass: boolean;
  refusals: string[];
  verdict: "Ready to ship" | "Fine" | "Needs work";
}

const LIMITS = { title: 70, pitch: 240, moment: 240, verdictWhy: 320 } as const;

export function evaluateFinishGate(input: FinishInput): FinishResult {
  const refusals: string[] = [];

  if (input.mode !== "mockup") {
    for (const row of input.ledger) {
      if (row.status !== "holds") {
        refusals.push(`ledger row ${row.id} is ${row.status}, not holds`);
      }
    }
  }
  if (input.ledger.length === 0 && input.mode === "build") {
    refusals.push("ledger is empty");
  }

  for (const ask of input.asks) {
    if (ask.state === "closed" && !ask.evidence) {
      refusals.push(`ask closed without evidence: ${ask.text}`);
    }
    if (ask.state === "dropped" && !ask.reason) {
      refusals.push(`ask dropped without a reason: ${ask.text}`);
    }
  }

  if (input.mode !== "mockup") {
    for (const finding of input.findings) {
      if (finding.triage === null) {
        refusals.push(`review finding with no triage: ${finding.text}`);
      }
    }
  }

  for (const [field, limit] of Object.entries(LIMITS) as [keyof FinishFacts, number][]) {
    if (input.facts[field].length > limit) {
      refusals.push(`${field} is ${input.facts[field].length} characters, over the ${limit} limit`);
    }
  }

  if (input.polishPassesClaimed > input.polishPassesOnDisk) {
    refusals.push(
      `${input.polishPassesClaimed} polish passes claimed but only ${input.polishPassesOnDisk} on disk`,
    );
  }

  const failingMustNotBreak = input.mustNotBreak.filter((check) => check.status !== "pass");
  for (const check of failingMustNotBreak) {
    refusals.push(`must-not-break check failed: ${check.kind}`);
  }

  const pass = refusals.length === 0;
  const droppedAsks = input.asks.some((ask) => ask.state === "dropped");
  const verdict: FinishResult["verdict"] =
    !pass || failingMustNotBreak.length > 0
      ? "Needs work"
      : input.mode === "build" && !droppedAsks
        ? "Ready to ship"
        : "Fine";
  return { pass, refusals, verdict };
}
