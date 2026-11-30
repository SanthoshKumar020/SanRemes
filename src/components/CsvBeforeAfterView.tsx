import { useMemo, useState } from "react";
import { Check, Undo2 } from "lucide-react";

import { acceptAllCsvDiff, buildCsvTable, diffCsvTables, undoAllCsvDiff, type CsvDiffDecisions } from "@/lib/csv-diff";
import { t } from "@/lib/i18n";
import type { TextTable } from "@/lib/table-data";

/** A cleaned CSV next to what it was: every changed cell highlighted, each change accepted or undone on
 * its own, or all at once. The table shown is the result of the decisions so far. */
export function CsvBeforeAfterView({ before, after, onChange }: {
  before: TextTable;
  after: TextTable;
  onChange?: (table: TextTable) => void;
}) {
  const diff = useMemo(() => diffCsvTables(before, after), [before, after]);
  const [decisions, setDecisions] = useState<CsvDiffDecisions>(() => acceptAllCsvDiff(diff));

  const apply = (next: CsvDiffDecisions) => {
    setDecisions(next);
    onChange?.(buildCsvTable(before, after, diff, next));
  };

  const toggleCell = (key: string) => {
    const acceptedCells = new Set(decisions.acceptedCells);
    if (acceptedCells.has(key)) acceptedCells.delete(key);
    else acceptedCells.add(key);
    apply({ ...decisions, acceptedCells });
  };

  const toggleAddedRow = (row: number) => {
    const acceptedAddedRows = new Set(decisions.acceptedAddedRows);
    if (acceptedAddedRows.has(row)) acceptedAddedRows.delete(row);
    else acceptedAddedRows.add(row);
    apply({ ...decisions, acceptedAddedRows });
  };

  const toggleRemovedRow = (row: number) => {
    const acceptedRemovedRows = new Set(decisions.acceptedRemovedRows);
    if (acceptedRemovedRows.has(row)) acceptedRemovedRows.delete(row);
    else acceptedRemovedRows.add(row);
    apply({ ...decisions, acceptedRemovedRows });
  };

  const shownRows = diff.rows;
  const rowAction = (status: string, index: number): { label: string; run: () => void } | null => {
    if (status === "added") {
      return decisions.acceptedAddedRows.has(index)
        ? { label: t("csvDiff.undo"), run: () => toggleAddedRow(index) }
        : { label: t("csvDiff.accept"), run: () => toggleAddedRow(index) };
    }
    if (status === "removed") {
      return decisions.acceptedRemovedRows.has(index)
        ? { label: t("csvDiff.undo"), run: () => toggleRemovedRow(index) }
        : { label: t("csvDiff.accept"), run: () => toggleRemovedRow(index) };
    }
    return null;
  };

  return (
    <section data-csv-diff aria-label={t("csvDiff.title")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("csvDiff.title")}</h2>
      <p className="mt-1 text-[13px] text-ink-secondary">
        {t("csvDiff.summary", { changed: diff.changedCells + diff.changedHeaders, added: diff.addedRows, removed: diff.removedRows })}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" onClick={() => apply(acceptAllCsvDiff(diff))} className="ui-button ui-button-sm touch:min-h-10">
          <Check size={13} aria-hidden="true" /> {t("csvDiff.acceptAll")}
        </button>
        <button type="button" onClick={() => apply(undoAllCsvDiff())} className="ui-button ui-button-sm touch:min-h-10">
          <Undo2 size={13} aria-hidden="true" /> {t("csvDiff.undoAll")}
        </button>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="border-collapse text-[13px] text-ink">
          <thead>
            <tr>
              {diff.headers.map((cell) => {
                const accepted = cell.status !== "changed" || decisions.acceptedCells.has(cell.key);
                return (
                  <th key={cell.key} data-diff={cell.status} data-cell={cell.key}
                    className={cell.status === "changed" ? "border border-hairline bg-accent/10 px-2 py-1 text-left" : "border border-hairline px-2 py-1 text-left"}>
                    {accepted ? cell.after : cell.before}
                    {cell.status === "changed" && (
                      <button type="button" onClick={() => toggleCell(cell.key)} className="ml-2 underline" aria-label={accepted ? t("csvDiff.undo") : t("csvDiff.accept")}>
                        {accepted ? t("csvDiff.undo") : t("csvDiff.accept")}
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shownRows.map((row) => {
              const status = row[0]!.status;
              const index = row[0]!.row;
              const action = rowAction(status, index);
              const struck = (status === "added" && !decisions.acceptedAddedRows.has(index))
                || (status === "removed" && decisions.acceptedRemovedRows.has(index));
              return (
                <tr key={index} data-row-status={status} data-row-decision={struck ? "dropped" : "kept"}>
                  {row.map((cell) => {
                    const accepted = cell.status !== "changed" || decisions.acceptedCells.has(cell.key);
                    const value = status === "added" ? cell.after : status === "removed" ? cell.before : accepted ? cell.after : cell.before;
                    return (
                      <td key={cell.key} data-diff={cell.status} data-cell={cell.key}
                        className={cell.status === "changed" ? "border border-hairline bg-accent/10 px-2 py-1"
                          : cell.status === "added" ? "border border-hairline bg-accent/[0.06] px-2 py-1"
                          : cell.status === "removed" ? "border border-hairline bg-danger/10 px-2 py-1"
                          : "border border-hairline px-2 py-1"}>
                        <span className={struck ? "line-through" : undefined}>{value}</span>
                        {cell.status === "changed" && (
                          <button type="button" onClick={() => toggleCell(cell.key)} className="ml-2 underline" aria-label={accepted ? t("csvDiff.undo") : t("csvDiff.accept")}>
                            {accepted ? t("csvDiff.undo") : t("csvDiff.accept")}
                          </button>
                        )}
                      </td>
                    );
                  })}
                  <td className="border border-hairline px-2 py-1">
                    {action && (
                      <button type="button" onClick={action.run} className="underline">{action.label}</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
