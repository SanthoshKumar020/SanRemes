import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { confirmReceipt, findRuling, listReceipts, normalizeQuestion, recordReceipt } from "./decision-ledger.ts";

function dir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-decision-ledger-"));
}

describe("decision ledger", () => {
  it("records a receipt as pending, and lookup ignores it until confirmed", () => {
    const dataDir = dir();
    const receipt = recordReceipt({ question: "May the bot post to LinkedIn?", ruling: "Yes, drafts only, never without a review." }, dataDir)!;
    expect(receipt.status).toBe("pending");
    expect(findRuling("May the bot post to LinkedIn?", dataDir)).toBeNull();
    expect(listReceipts(dataDir)).toHaveLength(1);
  });

  it("returns the ruling once a human confirms it, however the question is cased or punctuated", () => {
    const dataDir = dir();
    const receipt = recordReceipt({ question: "May the bot post to LinkedIn?", ruling: "Yes, drafts only." }, dataDir)!;
    expect(confirmReceipt(receipt.id, dataDir, 1_700_000_000_000)?.status).toBe("confirmed");
    const ruling = findRuling("  may the bot post to linkedin ", dataDir);
    expect(ruling?.ruling).toBe("Yes, drafts only.");
    expect(ruling?.confirmedAt).toBe(1_700_000_000_000);
  });

  it("confirms once, and refuses a second confirm or an unknown id", () => {
    const dataDir = dir();
    const receipt = recordReceipt({ question: "Q?", ruling: "R." }, dataDir)!;
    expect(confirmReceipt(receipt.id, dataDir)).not.toBeNull();
    expect(confirmReceipt(receipt.id, dataDir)).toBeNull();
    expect(confirmReceipt("no-such-id", dataDir)).toBeNull();
  });

  it("refuses a receipt with no question or no ruling", () => {
    const dataDir = dir();
    expect(recordReceipt({ question: "  ", ruling: "R." }, dataDir)).toBeNull();
    expect(recordReceipt({ question: "Q?", ruling: "" }, dataDir)).toBeNull();
    expect(listReceipts(dataDir)).toEqual([]);
  });

  it("matches on the question as worded, not on a different one", () => {
    const dataDir = dir();
    const receipt = recordReceipt({ question: "May the bot post to LinkedIn?", ruling: "Yes, drafts only." }, dataDir)!;
    confirmReceipt(receipt.id, dataDir);
    expect(findRuling("May the bot post to X?", dataDir)).toBeNull();
    expect(findRuling("May the bot post to LinkedIn?", dataDir)).not.toBeNull();
  });

  it("normalizes case, spacing and trailing punctuation", () => {
    expect(normalizeQuestion("  May   the bot post? ")).toBe("may the bot post");
    expect(normalizeQuestion("May the bot post!")).toBe("may the bot post");
  });

  it("survives a corrupt file by starting empty", () => {
    const dataDir = dir();
    writeFileSync(join(dataDir, "decision-ledger.json"), "{not json");
    expect(listReceipts(dataDir)).toEqual([]);
    expect(recordReceipt({ question: "Q?", ruling: "R." }, dataDir)).not.toBeNull();
  });
});
