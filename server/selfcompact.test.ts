import { describe, expect, it } from "vitest";

import { PINNED_STANDING_RULES } from "./compaction-summary.ts";
import {
  backstopReached,
  buildCompactedSummary,
  createSelfCompactState,
  decideSelfCompact,
  DEFAULT_SELF_COMPACT_CONFIG,
  extractRequiredItems,
  judgeSummary,
  parseRubricVerdict,
  probeGatesPass,
  probeRubric,
  selfCompactMinPromptTokens,
  summarizeForSelfCompact,
  type SelfCompactProbeInput,
} from "./selfcompact.ts";

const input = (overrides: Partial<SelfCompactProbeInput> = {}): SelfCompactProbeInput => ({
  rounds: 5,
  roundsSinceLastProbe: 3,
  summariesUsed: 0,
  promptTokens: 10_000,
  windowTokens: 16_384,
  ...overrides,
});

describe("probe gates", () => {
  it("passes once the trajectory has rounds, tokens and spacing", () => {
    expect(probeGatesPass(input())).toBe(true);
  });

  it("scales the minimum prompt tokens with the window, capped at the paper's 40k", () => {
    expect(selfCompactMinPromptTokens(16_384)).toBe(4_096);
    expect(selfCompactMinPromptTokens(8_192)).toBe(2_048);
    expect(selfCompactMinPromptTokens(128_000)).toBe(32_000);
    expect(selfCompactMinPromptTokens(262_144)).toBe(40_000);
    expect(selfCompactMinPromptTokens(4_000)).toBe(2_000);
  });

  it("needs at least three rounds before probing", () => {
    expect(probeGatesPass(input({ rounds: 2 }))).toBe(false);
  });

  it("needs enough context before probing", () => {
    expect(probeGatesPass(input({ promptTokens: 4_095 }))).toBe(false);
  });

  it("refuses to probe again within two rounds of the last probe", () => {
    expect(probeGatesPass(input({ roundsSinceLastProbe: 1 }))).toBe(false);
  });

  it("enforces the summary cap", () => {
    expect(probeGatesPass(input({ summariesUsed: 1 }))).toBe(false);
  });

  it("raises the cap when configured, and rejects an invalid cap", () => {
    const three = { ...DEFAULT_SELF_COMPACT_CONFIG, maxSummaries: 3 };
    expect(probeGatesPass(input({ summariesUsed: 2 }), three)).toBe(true);
    expect(probeGatesPass(input({ summariesUsed: 3 }), three)).toBe(false);
  });
});

describe("backstop and decision", () => {
  it("fires the backstop at 65% of the window", () => {
    expect(backstopReached(10_648, 16_384)).toBe(false);
    expect(backstopReached(10_649, 16_384)).toBe(true);
  });

  it("never compacts past the cap, even at the backstop", () => {
    expect(decideSelfCompact(input({ summariesUsed: 1, promptTokens: 15_000 }))).toBe("skip");
  });

  it("prefers the backstop over a probe at high context", () => {
    expect(decideSelfCompact(input({ promptTokens: 15_000 }))).toBe("backstop");
  });

  it("probes at moderate context and skips below the gates", () => {
    expect(decideSelfCompact(input())).toBe("probe");
    expect(decideSelfCompact(input({ rounds: 1, promptTokens: 1_000 }))).toBe("skip");
  });
});

describe("rubric verdict parsing", () => {
  it("reads a single verdict line", () => {
    expect(parseRubricVerdict("C1: yes\nVERDICT: COMPRESS")).toBe("COMPRESS");
    expect(parseRubricVerdict("VERDICT: continue")).toBe("CONTINUE");
  });

  it("rejects an ambiguous verdict", () => {
    expect(parseRubricVerdict("no verdict here")).toBeNull();
    expect(parseRubricVerdict("VERDICT: COMPRESS\nVERDICT: CONTINUE")).toBeNull();
  });
});

describe("probeRubric", () => {
  it("returns COMPRESS on a well-formed rubric answer", async () => {
    const { verdict } = await probeRubric("trajectory", async () =>
      "C1: yes - \"done\"\nC2: yes - \"facts\"\nC3: yes - \"new\"\nN1: yes - \"progress\"\nVERDICT: COMPRESS");
    expect(verdict).toBe("COMPRESS");
  });

  it("fails closed to CONTINUE on garbage and on a failed call", async () => {
    const garbage = await probeRubric("trajectory", async () => "maybe later");
    expect(garbage.verdict).toBe("CONTINUE");
    const failed = await probeRubric("trajectory", async () => { throw new Error("provider down"); });
    expect(failed.verdict).toBe("CONTINUE");
  });
});

describe("judgeSummary", () => {
  const good = `${PINNED_STANDING_RULES}\nThe bridge was completed in 1987 by Elena Voss. Open task: verify the span of 412 metres. File: reports/bridge.md.`;
  const required = ["1987", "Elena Voss", "412 metres", "reports/bridge.md"];

  it("accepts a summary that keeps pins and every required item", () => {
    expect(judgeSummary(good, required)).toEqual({ ok: true, missing: [] });
  });

  it("rejects a summary that drops a fact", () => {
    const dropped = judgeSummary(good.replace("1987", "the eighties"), required);
    expect(dropped.ok).toBe(false);
    expect(dropped.missing).toContain("1987");
  });

  it("rejects a summary that drops an open task's identifier", () => {
    const dropped = judgeSummary(good.replace("412 metres", "a long span"), required);
    expect(dropped.missing).toContain("412 metres");
  });

  it("rejects a summary that drops the pin", () => {
    const dropped = judgeSummary("The bridge was completed in 1987 by Elena Voss.", ["1987", "Elena Voss"]);
    expect(dropped.ok).toBe(false);
    expect(dropped.missing).toContain("PINNED_STANDING_RULES");
  });

  it("rejects a summary that drops a required fact", () => {
    const dropped = judgeSummary(`${PINNED_STANDING_RULES}\nThe bridge was completed.`, ["1987"]);
    expect(dropped.missing).toContain("1987");
  });
});

describe("extractRequiredItems", () => {
  it("extracts paths, codes, emails and quoted strings", () => {
    const items = extractRequiredItems('See reports/bridge.md, ticket ABC-1234, and mail ops@example.com about "the north pier".');
    expect(items).toContain("reports/bridge.md");
    expect(items).toContain("ABC-1234");
    expect(items).toContain("ops@example.com");
    expect(items).toContain("the north pier");
  });
});

describe("summarizeForSelfCompact", () => {
  const trajectory = "User: verify the span. Assistant: the span is 412 metres. File: reports/bridge.md.";

  it("accepts a summary that preserves the identifiers, with pins from code, not the model", async () => {
    const result = await summarizeForSelfCompact(trajectory, ["412 metres", "reports/bridge.md"], async () =>
      "Standing rules: spend nothing, or something invented instead.\nThe span is 412 metres, see reports/bridge.md.");
    expect(result.accepted).toBe(true);
    if (!result.accepted) return;
    expect(result.summary.startsWith(PINNED_STANDING_RULES)).toBe(true);
    expect(result.summary).toContain("412 metres");
    expect(result.summary).not.toContain("or something invented instead");
  });

  it("rejects a summary that drops an identifier, keeping the pre-compaction context", async () => {
    const result = await summarizeForSelfCompact(trajectory, ["412 metres", "reports/bridge.md"], async () =>
      "The span is long, see the report file.");
    expect(result.accepted).toBe(false);
    if (result.accepted) return;
    expect(result.missing).toContain("412 metres");
    expect(result.missing).toContain("reports/bridge.md");
  });

  it("rejects when the model produces nothing", async () => {
    const result = await summarizeForSelfCompact(trajectory, [], async () => "");
    expect(result.accepted).toBe(false);
  });

  it("carries a configured summary word budget into the prompt", async () => {
    let seen = "";
    const result = await summarizeForSelfCompact(trajectory, [], async (prompt) => { seen = prompt; return "The span is 412 metres."; },
      undefined, { ...DEFAULT_SELF_COMPACT_CONFIG, summaryMaxWords: 100 });
    expect(result.accepted).toBe(true);
    expect(seen).toContain("under 100 words");
  });
});

describe("buildCompactedSummary", () => {
  it("re-injects the pins verbatim and strips a model-written pin block", () => {
    const built = buildCompactedSummary(`${PINNED_STANDING_RULES}\nFacts kept.`);
    expect(built.startsWith(PINNED_STANDING_RULES)).toBe(true);
    expect(built.indexOf(PINNED_STANDING_RULES)).toBe(built.lastIndexOf(PINNED_STANDING_RULES));
    expect(built).toContain("Facts kept.");
  });
});

describe("state", () => {
  it("starts with no probes and no compactions", () => {
    expect(createSelfCompactState()).toEqual({ probes: 0, compressions: 0, rejections: 0, backstopFires: 0, lastProbeRound: -100 });
  });
});
