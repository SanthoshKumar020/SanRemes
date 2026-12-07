import { Play } from "lucide-react";

import { t } from "@/lib/i18n";
import { outcomeTemplate } from "@/lib/outcome-templates";
import { useStartOutcome } from "@/lib/start-outcome";

/** The sample's messy rows, as they arrive: the dates, the duplicate and the wrong total are the file's own. */
const CSV_BEFORE = [
  "1002,02/11/2026,USB-C Cable,electronics,1,$9.99,9.99,ben@example.com",
  "1001,2026-11-02,Wireless Mouse,Electronics,2,25.50,51.00,ana@example.com",
  "1005,2026-11-04,Desk Lamp ,Electronics,,18.00,,dan@example.com",
  "1010,2026-11-07,Webcam HD,Electronics,1,49.00,94.00,hal@example.com",
];

const CSV_AFTER = [
  { order: "1001", date: "2026-11-02", product: "Wireless Mouse", quantity: "2", price: "25.50", total: "51.00" },
  { order: "1002", date: "2026-11-02", product: "USB-C Cable", quantity: "1", price: "9.99", total: "9.99" },
  { order: "1010", date: "2026-11-07", product: "Webcam HD", quantity: "1", price: "49.00", total: "49.00" },
];

const CSV_FIXES = [
  "Duplicate order 1001 removed.",
  "Dates unified to 2026-11-02.",
  "Order 1010 total fixed: 94.00 → 49.00.",
  "Order 1005 flagged: quantity missing.",
];

const REVIEW_BEFORE = ["12 replies across 4 chats", "3 approvals waiting", "2 files to check"];
const REVIEW_AFTER = ["Finished: 3 jobs done this week.", "Needs you: 3 approvals waiting.", "Decisions: 2 made, 1 still open."];

/** Guided before/after demos: the real first-win jobs, shown arriving and coming back, with a button that runs each for real. */
export function BeforeAfterDemos() {
  const { startTemplate, useError, dialog } = useStartOutcome();
  const csv = outcomeTemplate("clean-csv");
  const review = outcomeTemplate("weekly-review");

  return (
    <section aria-label={t("growth.demos.title")} className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("growth.demos.title")}</h2>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.demos.body")}</p>
      {useError && <p role="alert" className="text-[13px] leading-[18px] text-danger">{useError}</p>}
      {dialog}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <article className="rounded-xl border border-hairline bg-card p-4">
          <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("growth.demos.csvTitle")}</h3>
          <p className="mt-3 text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.demos.before")}</p>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("growth.demos.csvBeforeNote")}</p>
          <pre dir="ltr" className="mt-2 overflow-x-auto rounded-lg bg-ink/[0.04] p-3 text-[12px] leading-5 text-ink">{CSV_BEFORE.join("\n")}</pre>
          <p className="mt-3 text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.demos.after")} · {t("growth.demos.example")}</p>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("growth.demos.csvAfterNote")}</p>
          <table className="mt-2 w-full text-left text-[12px] leading-5 text-ink">
            <thead>
              <tr className="text-ink-tertiary"><th className="py-1 pr-2">order</th><th className="py-1 pr-2">date</th><th className="py-1 pr-2">product</th><th className="py-1 pr-2">qty</th><th className="py-1 pr-2">price</th><th className="py-1">total</th></tr>
            </thead>
            <tbody>
              {CSV_AFTER.map((row) => (
                <tr key={row.order} className="border-t border-hairline">
                  <td className="py-1 pr-2">{row.order}</td><td className="py-1 pr-2">{row.date}</td><td className="py-1 pr-2">{row.product}</td>
                  <td className="py-1 pr-2">{row.quantity}</td><td className="py-1 pr-2">{row.price}</td><td className="py-1">{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-2 flex flex-col gap-1 text-[12px] leading-5 text-ink-secondary">
            {CSV_FIXES.map((fix) => <li key={fix}>{fix}</li>)}
          </ul>
          {csv && (
            <button type="button" className="ui-button ui-button-sm mt-3 touch:min-h-10" onClick={() => startTemplate(csv, { sample: true })}>
              <Play size={16} aria-hidden="true" />
              {t("growth.demos.try")}
            </button>
          )}
        </article>
        <article className="rounded-xl border border-hairline bg-card p-4">
          <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("growth.demos.reviewTitle")}</h3>
          <p className="mt-3 text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.demos.before")}</p>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("growth.demos.reviewBeforeNote")}</p>
          <ul className="mt-2 flex flex-col gap-1 text-[12px] leading-5 text-ink">
            {REVIEW_BEFORE.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-3 text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.demos.after")} · {t("growth.demos.example")}</p>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("growth.demos.reviewAfterNote")}</p>
          <ul className="mt-2 flex flex-col gap-1 text-[12px] leading-5 text-ink">
            {REVIEW_AFTER.map((line) => <li key={line}>{line}</li>)}
          </ul>
          {review && (
            <button type="button" className="ui-button ui-button-sm mt-3 touch:min-h-10" onClick={() => startTemplate(review)}>
              <Play size={16} aria-hidden="true" />
              {t("growth.demos.try")}
            </button>
          )}
        </article>
      </div>
    </section>
  );
}
