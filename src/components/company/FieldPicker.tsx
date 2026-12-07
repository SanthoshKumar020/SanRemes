import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { FieldPackId } from "../../../shared/departments";
import { listFieldPacks, type FieldPackSummary } from "@/lib/departments-client";

/** Field first: the kind of company decides the departments, the words, and
 * the numbers — before the founder types a name. */
export function FieldPicker({ value, onChange }: { value: FieldPackId | null; onChange: (id: FieldPackId) => void }) {
  const [packs, setPacks] = useState<FieldPackSummary[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    listFieldPacks()
      .then((found) => { if (!cancelled) setPacks(found); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load the fields."); });
    return () => { cancelled = true; };
  }, []);
  if (error) return <p role="alert" className="text-[13px] leading-[18px] text-danger">{error}</p>;
  if (!packs) return <p className="text-[13px] leading-[18px] text-ink-tertiary">Loading fields…</p>;
  return (
    <div className="flex flex-col gap-2">
      {packs.map((pack) => {
        const selected = value === pack.id;
        return (
          <button key={pack.id} type="button" aria-pressed={selected} onClick={() => onChange(pack.id as FieldPackId)}
            className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-accent/50 bg-accent/5" : "border-hairline bg-card hover:bg-ink/[0.03]"}`}>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-[18px] text-ink">{pack.label}</span>
              <span className="block text-[12px] leading-4 text-ink-secondary">{pack.blurb}</span>
              <span className="mt-0.5 block text-[12px] leading-4 text-ink-tertiary">
                {pack.departments.slice(0, 3).map((dept) => dept.name).join(" · ")}
              </span>
            </span>
            {selected && <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />}
          </button>
        );
      })}
    </div>
  );
}
