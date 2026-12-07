import { describe, expect, it } from "vitest";

import {
  extractCodeBlock,
  runVoteVerify,
  selectVerified,
  voteVerifyEnabled,
  VOTE_VERIFY_DEFAULT,
  type CodeGenerator,
  type CodeVerifier,
  type Verification,
  type VoteVerifyCandidate,
} from "./vote-verify.ts";

const passing = (code: string, repairRounds = 0): VoteVerifyCandidate => ({
  code,
  repairRounds,
  verification: { passed: true, output: "ok" },
});

const failing = (code: string, repairRounds = 0, output = "test failed"): VoteVerifyCandidate => ({
  code,
  repairRounds,
  verification: { passed: false, output },
});

describe("voteVerifyEnabled", () => {
  it("is off by default", () => {
    expect(VOTE_VERIFY_DEFAULT.enabled).toBe(false);
    expect(voteVerifyEnabled(undefined)).toBe(false);
    expect(voteVerifyEnabled({ enabled: true, samples: 3, maxRounds: 3 })).toBe(true);
  });
});

describe("extractCodeBlock", () => {
  it("pulls the first fenced js block out of a reply", () => {
    expect(extractCodeBlock("Here it is:\n```js\nconst a = 1;\n```\nDone.")).toBe("const a = 1;");
  });

  it("returns the whole reply when there is no fence", () => {
    expect(extractCodeBlock("  const a = 1;  ")).toBe("const a = 1;");
  });
});

describe("selectVerified", () => {
  it("picks the majority-verified solution", () => {
    const picked = selectVerified([passing("const a = 1;"), passing("const a=1;"), passing("const b = 2;")]);
    expect(picked?.code).toBe("const a = 1;");
  });

  it("breaks ties toward fewer repair rounds, then the earliest candidate", () => {
    const picked = selectVerified([passing("const b = 2;", 1), passing("const a = 1;", 0)]);
    expect(picked?.code).toBe("const a = 1;");
    const earliest = selectVerified([passing("const a = 1;"), passing("const b = 2;")]);
    expect(earliest?.code).toBe("const a = 1;");
  });

  it("returns null when nothing passed", () => {
    expect(selectVerified([failing("const a = 1;"), failing("const b = 2;")])).toBeNull();
    expect(selectVerified([])).toBeNull();
  });
});

describe("runVoteVerify", () => {
  const stubGenerate = (codes: readonly string[]): CodeGenerator => {
    let index = 0;
    return async () => {
      const code = codes[index % codes.length] ?? "";
      index += 1;
      return { code, promptTokens: 10, completionTokens: 20 };
    };
  };

  const stubVerify = (passingCodes: ReadonlySet<string>): CodeVerifier => async (code) => ({
    passed: passingCodes.has(code),
    output: passingCodes.has(code) ? "3 passing" : "1 failing: expected 3, got 2",
  });

  it("keeps the majority-verified candidate in round one and stops", async () => {
    const result = await runVoteVerify({
      task: "sum the numbers",
      generate: stubGenerate(["const a = 1;", "const a = 1;", "const b = 2;"]),
      verify: stubVerify(new Set(["const a = 1;", "const b = 2;"])),
    });
    expect(result.passed).toBe(true);
    expect(result.code).toBe("const a = 1;");
    expect(result.roundsUsed).toBe(1);
    expect(result.generations).toBe(3);
    expect(result.verifications).toBe(3);
    expect(result.promptTokens).toBe(30);
    expect(result.completionTokens).toBe(60);
    expect(result.history).toHaveLength(1);
    expect(result.history[0]?.selectedIndex).toBe(0);
  });

  it("repairs with the failing test output and succeeds in round two", async () => {
    const prompts: string[] = [];
    const seen: string[] = [];
    const generate: CodeGenerator = async (prompt) => {
      prompts.push(prompt);
      const code = seen.length < 3 ? "const a = 1;" : "const a = 2;";
      seen.push(code);
      return { code, promptTokens: 10, completionTokens: 20 };
    };
    const result = await runVoteVerify({
      task: "return two",
      generate,
      verify: stubVerify(new Set(["const a = 2;"])),
    });
    expect(result.passed).toBe(true);
    expect(result.code).toBe("const a = 2;");
    expect(result.roundsUsed).toBe(2);
    expect(result.generations).toBe(6);
    expect(prompts[3]).toContain("expected 3, got 2");
    expect(prompts[3]).toContain("const a = 1;");
  });

  it("stops after three rounds when nothing passes", async () => {
    let calls = 0;
    const result = await runVoteVerify({
      task: "impossible",
      generate: async () => {
        calls += 1;
        return { code: "const a = 1;", promptTokens: 1, completionTokens: 1 };
      },
      verify: async () => ({ passed: false, output: "fail" } as Verification),
    });
    expect(result.passed).toBe(false);
    expect(result.code).toBeNull();
    expect(result.roundsUsed).toBe(3);
    expect(result.generations).toBe(9);
    expect(calls).toBe(9);
    expect(result.history).toHaveLength(3);
  });

  it("survives a failing generator and verifier without aborting the round", async () => {
    let generates = 0;
    const generate: CodeGenerator = async () => {
      generates += 1;
      if (generates === 1) throw new Error("model timed out");
      return { code: "const a = 1;", promptTokens: 1, completionTokens: 1 };
    };
    let verifies = 0;
    const verify: CodeVerifier = async () => {
      verifies += 1;
      if (verifies === 1) throw new Error("runner crashed");
      return { passed: true, output: "ok" };
    };
    const result = await runVoteVerify({ task: "t", generate, verify, samples: 3, maxRounds: 1 });
    expect(result.passed).toBe(true);
    expect(result.generations).toBe(3);
    expect(result.verifications).toBe(1);
  });

  it("rejects a zero sample count and a zero round cap", async () => {
    const generate = stubGenerate(["x"]);
    const verify = stubVerify(new Set(["x"]));
    await expect(runVoteVerify({ task: "t", generate, verify, samples: 0 })).rejects.toThrow("samples");
    await expect(runVoteVerify({ task: "t", generate, verify, maxRounds: 0 })).rejects.toThrow("maxRounds");
  });
});
