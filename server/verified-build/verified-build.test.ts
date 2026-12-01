import { describe, expect, it } from "vitest";

import { checkModel, type CheckModel } from "./checker.ts";
import { evaluateFinishGate, type FinishInput } from "./finish-gate.ts";
import {
  computeStatus,
  coversHash,
  parseLedgerTsv,
  serializeLedgerTsv,
  type LedgerRow,
} from "./ledger.ts";
import {
  buggyTipSplitterModel,
  computeShares,
  tipSplitterModel,
  tipTotal,
  type TipState,
} from "./tip-splitter.ts";

function holdsRow(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: "tip-shares-sum",
    kind: "invariant",
    property: "Shares add up to the bill plus the tip, to the cent",
    covers: ["server/verified-build/tip-splitter.ts"],
    coversHash: coversHash([{ path: "server/verified-build/tip-splitter.ts", content: "v1" }]),
    command: "pnpm vitest run server/verified-build/verified-build.test.ts",
    level: "exhaustive",
    red: "verify/red/tip-shares-sum.txt",
    status: "holds",
    checkedAt: "2026-12-01",
    commit: "38a6baaf",
    ...overrides,
  };
}

function passingInput(overrides: Partial<FinishInput> = {}): FinishInput {
  return {
    mode: "build",
    ledger: [holdsRow()],
    asks: [{ text: "Split the bill with a tip", state: "closed", evidence: "server/verified-build/verified-build.test.ts" }],
    findings: [{ text: "Rename the total helper", triage: "accept", reason: "src is clearer" }],
    facts: {
      title: "Tip splitter",
      pitch: "Split a bill with a tip between people, in whole cents.",
      moment: "Type a bill and the shares add up to the cent.",
      verdictWhy: "The checker visited every reachable state and the reviewer found nothing left.",
    },
    polishPassesClaimed: 1,
    polishPassesOnDisk: 1,
    mustNotBreak: [{ kind: "money-math", status: "pass", summary: "18 checks pass, exhaustive over 75 states" }],
    ...overrides,
  };
}

describe("verified-build checker", () => {
  it("passes the tip splitter exhaustively: 75 states, no deadlock, liveness decided", () => {
    const result = checkModel(tipSplitterModel());
    expect(result.level).toBe("exhaustive");
    expect(result.visited).toBe(75);
    expect(result.failure).toBeNull();
    expect(result.deadlocks).toEqual([]);
    expect(result.unreachableActions).toEqual([]);
    expect(result.liveness).toEqual([{ name: "a-result-is-eventually-computed", decided: true }]);
  });

  it("catches the planted bug with the shortest steps to the failure", () => {
    const result = checkModel(buggyTipSplitterModel());
    expect(result.failure).not.toBeNull();
    expect(result.failure?.kind).toBe("invariant");
    expect(result.failure?.message).toContain("99");
    expect(result.failure?.steps).toEqual(["set-bill(100)", "set-people(3)", "compute"]);
  });

  it("says BOUNDED and decides no liveness line when the search stops at a limit", () => {
    const result = checkModel({ ...tipSplitterModel(), stateLimit: 5 });
    expect(result.level).toBe("bounded");
    expect(result.liveness).toEqual([{ name: "a-result-is-eventually-computed", decided: false }]);
  });

  it("reports a deadlock as the path that reaches a state with no enabled step", () => {
    interface DoorState {
      step: number;
    }
    const model: CheckModel<DoorState> = {
      initial: { step: 0 },
      actions: [
        {
          name: "advance",
          pre: (state) => state.step < 1,
          apply: (state) => {
            if (state.step >= 1) throw new Error("no further step");
            return { step: state.step + 1 };
          },
        },
      ],
      invariants: [],
      liveness: [],
    };
    const result = checkModel(model);
    expect(result.failure).toBeNull();
    expect(result.deadlocks).toEqual([["advance"]]);
  });

  it("fails the guard when the code accepts what its precondition forbids", () => {
    interface CountState {
      count: number;
    }
    const model: CheckModel<CountState> = {
      initial: { count: 0 },
      actions: [
        {
          name: "increment",
          pre: (state) => state.count < 2,
          apply: (state) => ({ count: state.count + 1 }),
        },
      ],
      invariants: [],
      liveness: [],
    };
    const result = checkModel(model);
    expect(result.failure?.kind).toBe("guard");
    expect(result.failure?.steps).toEqual(["increment", "increment", "increment"]);
  });
});

describe("tip splitter", () => {
  it("shares keep every cent and never differ by more than one", () => {
    for (const bill of [100, 101, 250]) {
      for (const people of [1, 2, 3]) {
        for (const tip of [0, 10, 20]) {
          const state: TipState = { billCents: bill, people, tipPct: tip, shares: null };
          const shares = computeShares(state);
          expect(shares).toHaveLength(people);
          expect(shares.reduce((total, share) => total + share, 0)).toBe(tipTotal(state));
          expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe("verification ledger", () => {
  it("hashes the covered files in path order, and changes when the content changes", () => {
    const files = [
      { path: "b.ts", content: "two" },
      { path: "a.ts", content: "one" },
    ];
    expect(coversHash(files)).toBe(coversHash([...files].reverse()));
    expect(coversHash(files)).not.toBe(
      coversHash([{ path: "a.ts", content: "one" }, { path: "b.ts", content: "three" }]),
    );
  });

  it("computes holds, stale, broken, unproven and unchecked", () => {
    const files = [{ path: "server/verified-build/tip-splitter.ts", content: "v1" }];
    const row = holdsRow();
    expect(computeStatus(row, files, "pass", true)).toBe("holds");
    expect(computeStatus(row, files, "pass", false)).toBe("unproven");
    expect(computeStatus(row, files, "fail", true)).toBe("broken");
    expect(computeStatus(row, files, "never", true)).toBe("unchecked");
    expect(
      computeStatus(row, [{ path: "server/verified-build/tip-splitter.ts", content: "v2" }], "pass", true),
    ).toBe("stale");
  });

  it("round-trips through TSV", () => {
    const rows = [holdsRow(), holdsRow({ id: "tip-no-negative", kind: "invariant" })];
    expect(parseLedgerTsv(serializeLedgerTsv(rows))).toEqual(rows);
  });
});

describe("finish gate", () => {
  it("passes a clean build run as Ready to ship", () => {
    const result = evaluateFinishGate(passingInput());
    expect(result.pass).toBe(true);
    expect(result.refusals).toEqual([]);
    expect(result.verdict).toBe("Ready to ship");
  });

  it("refuses a stale ledger row and calls it Needs work", () => {
    const result = evaluateFinishGate(passingInput({ ledger: [holdsRow({ status: "stale" })] }));
    expect(result.pass).toBe(false);
    expect(result.refusals).toContain("ledger row tip-shares-sum is stale, not holds");
    expect(result.verdict).toBe("Needs work");
  });

  it("refuses an empty ledger on a build run", () => {
    const result = evaluateFinishGate(passingInput({ ledger: [] }));
    expect(result.pass).toBe(false);
    expect(result.refusals).toContain("ledger is empty");
  });

  it("refuses asks closed without evidence and dropped without a reason", () => {
    const noEvidence = evaluateFinishGate(
      passingInput({ asks: [{ text: "Split the bill", state: "closed" }] }),
    );
    expect(noEvidence.refusals).toContain("ask closed without evidence: Split the bill");
    const noReason = evaluateFinishGate(
      passingInput({ asks: [{ text: "Count dividends", state: "dropped" }] }),
    );
    expect(noReason.refusals).toContain("ask dropped without a reason: Count dividends");
  });

  it("refuses a review finding with no triage", () => {
    const result = evaluateFinishGate(
      passingInput({ findings: [{ text: "Rename the helper", triage: null }] }),
    );
    expect(result.refusals).toContain("review finding with no triage: Rename the helper");
  });

  it("refuses facts over their length limits", () => {
    const result = evaluateFinishGate(
      passingInput({ facts: { ...passingInput().facts, title: "x".repeat(71) } }),
    );
    expect(result.refusals).toContain("title is 71 characters, over the 70 limit");
  });

  it("refuses polish passes claimed but not on disk", () => {
    const result = evaluateFinishGate(passingInput({ polishPassesClaimed: 3, polishPassesOnDisk: 1 }));
    expect(result.refusals).toContain("3 polish passes claimed but only 1 on disk");
  });

  it("refuses a failing must-not-break check", () => {
    const result = evaluateFinishGate(
      passingInput({ mustNotBreak: [{ kind: "money-math", status: "fail", summary: "1 cent lost" }] }),
    );
    expect(result.pass).toBe(false);
    expect(result.refusals).toContain("must-not-break check failed: money-math");
    expect(result.verdict).toBe("Needs work");
  });

  it("passes a mockup with no ledger, but never as Ready to ship", () => {
    const result = evaluateFinishGate(
      passingInput({ mode: "mockup", ledger: [], findings: [], polishPassesClaimed: 0, polishPassesOnDisk: 0 }),
    );
    expect(result.pass).toBe(true);
    expect(result.verdict).toBe("Fine");
  });

  it("caps a solo run at Fine: a self-review is not a second bot", () => {
    const result = evaluateFinishGate(passingInput({ mode: "solo" }));
    expect(result.pass).toBe(true);
    expect(result.verdict).toBe("Fine");
  });

  it("passes a build with a dropped ask as Fine, not Ready to ship", () => {
    const result = evaluateFinishGate(
      passingInput({
        asks: [
          { text: "Split the bill with a tip", state: "closed", evidence: "server/verified-build/verified-build.test.ts" },
          { text: "Count dividends", state: "dropped", reason: "Out of scope for this run" },
        ],
      }),
    );
    expect(result.pass).toBe(true);
    expect(result.verdict).toBe("Fine");
  });
});
