import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { extractText } from "unpdf";

import { computeHealthScore, HEALTH_CATEGORY_IDS } from "./health-score.ts";
import { buildFinancePlanDocument, buildFinancePlanPdf, FINANCE_DISCLAIMER, type FinancePlanInput } from "./pdf-plan.ts";

function sampleInput(): FinancePlanInput {
  const score = computeHealthScore(
    HEALTH_CATEGORY_IDS.map((id) => ({ id, score: 72, subScores: { overall: 72 } })),
  );
  return {
    score,
    priorityActions: ["Build the emergency fund to 3 months of expenses.", "Clear the credit card balance before any new investing."],
    zakatDueRupees: 25000,
  };
}

describe("buildFinancePlanDocument", () => {
  it("builds a valid document with summary, score table, actions and disclaimer", () => {
    const doc = buildFinancePlanDocument(sampleInput());
    expect(doc.title).toBe("Personal Finance Plan");
    expect(doc.blocks.length).toBeGreaterThanOrEqual(7);
    const table = doc.blocks.find((b) => b.type === "table");
    expect(table?.type).toBe("table");
    if (table?.type === "table") {
      expect(table.headers).toEqual(["Category", "Score", "Grade"]);
      expect(table.rows).toHaveLength(5);
    }
    const texts = doc.blocks.flatMap((b) => (b.type === "paragraph" ? [b.text] : b.type === "bullets" ? b.items : []));
    expect(texts.join(" ")).toContain(FINANCE_DISCLAIMER);
    expect(texts.join(" ")).toContain("Rs 25,000");
  });

  it("omits the Zakat section when no Zakat figure is supplied", () => {
    const input = sampleInput();
    delete input.zakatDueRupees;
    const doc = buildFinancePlanDocument(input);
    const headings = doc.blocks.filter((b) => b.type === "heading").map((b) => (b.type === "heading" ? b.text : ""));
    expect(headings).not.toContain("Zakat");
  });

  it("handles an empty action list with an explanatory paragraph", () => {
    const doc = buildFinancePlanDocument({ ...sampleInput(), priorityActions: [] });
    const texts = doc.blocks.flatMap((b) => (b.type === "paragraph" ? [b.text] : []));
    expect(texts.join(" ")).toContain("No priority actions were recorded.");
  });
});

describe("buildFinancePlanPdf", () => {
  it("renders a real PDF containing the score and disclaimer", async () => {
    const bytes = await buildFinancePlanPdf(sampleInput());
    expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
    const { text } = await extractText(new Uint8Array(bytes));
    const joined = text.join("\n");
    expect(joined).toContain("Personal Finance Plan");
    expect(joined).toContain("72");
    expect(joined).toContain("not financial advice");
  });
});
