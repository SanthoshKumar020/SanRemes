import { generatePdf, validateDocument, type FilegenDocument } from "../filegen/index.ts";
import { HEALTH_CATEGORY_LABELS, type HealthScoreResult } from "./health-score.ts";

export const FINANCE_DISCLAIMER =
  "This plan is for education only. It is not financial advice and not a fatwa. " +
  "Sharia rulings vary between scholars and schools of thought; consult a qualified Sharia advisor, " +
  "and a licensed financial advisor or tax professional, before making financial decisions. " +
  "Past performance does not guarantee future results. Verify tax slabs at filing time.";

export interface FinancePlanInput {
  title?: string;
  preparedFor?: string;
  score: HealthScoreResult;
  priorityActions: string[];
  zakatDueRupees?: number;
  notes?: string[];
}

function inr(amount: number): string {
  return `Rs ${amount.toLocaleString("en-IN")}`;
}

/**
 * Builds the finance plan as a filegen document: summary, health score,
 * category breakdown, priority actions, Zakat where supplied, and the
 * disclaimer. The document is rendered to PDF through the repo's existing
 * filegen path; no new PDF engine is introduced here.
 */
export function buildFinancePlanDocument(input: FinancePlanInput): FilegenDocument {
  const { score } = input;
  const blocks: FilegenDocument["blocks"] = [
    { type: "heading", level: 1, text: "Financial health summary" },
    {
      type: "paragraph",
      text: `Composite Financial Health Score: ${score.composite} out of 100 (grade ${score.grade}). ` +
        (score.shariaGateTriggered
          ? "The investment score was capped because non-compliant holdings are present; fix compliance first."
          : "All five categories were scored on the same 0 to 100 scale."),
    },
    { type: "heading", level: 2, text: "Category breakdown" },
    {
      type: "table",
      headers: ["Category", "Score", "Grade"],
      rows: score.categories.map((category) => [
        HEALTH_CATEGORY_LABELS[category.id],
        String(category.score),
        category.grade,
      ]),
    },
  ];
  if (input.zakatDueRupees !== undefined) {
    blocks.push(
      { type: "heading", level: 2, text: "Zakat" },
      { type: "paragraph", text: `Zakat due on zakatable wealth above nisab: ${inr(input.zakatDueRupees)}. Impure income, such as interest earned, is donated in full as purification and is never counted as income.` },
    );
  }
  blocks.push({ type: "heading", level: 2, text: "Priority actions" });
  if (input.priorityActions.length > 0) {
    blocks.push({ type: "bullets", items: input.priorityActions });
  } else {
    blocks.push({ type: "paragraph", text: "No priority actions were recorded. Re-run the analysis once the underlying figures are available." });
  }
  for (const note of input.notes ?? []) {
    blocks.push({ type: "paragraph", text: note });
  }
  blocks.push(
    { type: "heading", level: 2, text: "Important notes" },
    { type: "paragraph", text: FINANCE_DISCLAIMER },
  );
  return validateDocument({
    title: input.title ?? "Personal Finance Plan",
    author: input.preparedFor,
    blocks,
  });
}

export async function buildFinancePlanPdf(input: FinancePlanInput): Promise<Buffer> {
  return generatePdf(buildFinancePlanDocument(input));
}
