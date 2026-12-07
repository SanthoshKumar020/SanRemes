import { useCallback, useEffect, useRef, useState } from "react";
import type { CompanyInboxItem, CompanyInboxView } from "../../../shared/company-cockpit.ts";
import { getCompanyInbox, triageInboxItem } from "@/lib/company-ui-client";
import { handleTriageKey, triageInitial, type TriageState } from "@/lib/company-inbox-triage";

const KIND_LABEL: Record<CompanyInboxItem["kind"], string> = {
  approval: "Approval",
  "tool-request": "Tool needed",
  blocked: "Blocked",
  message: "Message",
};

/** The company inbox, after Linear: Priority / Other tabs with counts, a
 * list on the left and the detail on the right, keyboard-first (J/K move,
 * U read/unread, H snooze, Backspace done, A approve). Approving a draft is
 * the only way anything goes out — nothing sends itself. */
export function CompanyInbox({ companyId }: { companyId: string }) {
  const [triage, setTriage] = useState<TriageState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const inbox: CompanyInboxView = await getCompanyInbox(companyId);
      setTriage((prev) => {
        const next = triageInitial(inbox);
        if (!prev) return next;
        return { ...next, tab: prev.tab, selectedId: next.inbox[prev.tab][0]?.id ?? next.inbox.priority[0]?.id ?? next.inbox.other[0]?.id ?? null };
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the inbox.");
      setTriage(null);
    }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const act = async (itemId: string, action: "approve" | "snooze" | "done") => {
    setBusy(itemId);
    setError("");
    try {
      await triageInboxItem(companyId, itemId, action, action === "snooze" ? Date.now() + 3_600_000 : undefined);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the item.");
    } finally {
      setBusy("");
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!triage) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    const result = handleTriageKey(triage, event.key);
    if (result.state !== triage) setTriage(result.state);
    if (result.action) {
      event.preventDefault();
      void act(result.action.itemId, result.action.type);
    } else if (["j", "k", "u"].includes(event.key)) {
      event.preventDefault();
    }
  };

  if (triage === null) {
    return (
      <section aria-label="Company inbox">
        <p className="text-[13px] leading-[18px] text-ink-tertiary">{error || "Loading the inbox…"}</p>
        {error && <button type="button" className="ui-button ui-button-sm mt-2 touch:min-h-10" onClick={() => void load()}>Try again</button>}
      </section>
    );
  }
  const items = triage.tab === "priority" ? triage.inbox.priority : triage.inbox.other;
  const selected = items.find((item) => item.id === triage.selectedId) ?? null;
  return (
    <section aria-label="Company inbox" className="flex flex-col gap-3" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2" role="tablist" aria-label="Inbox tabs">
        {(["priority", "other"] as const).map((tab) => (
          <button key={tab} type="button" role="tab" aria-selected={triage.tab === tab}
            onClick={() => setTriage((prev) => prev ? { ...prev, tab, selectedId: (tab === "priority" ? prev.inbox.priority : prev.inbox.other)[0]?.id ?? null } : prev)}
            className={`rounded-full px-3 py-1 text-[13px] font-medium leading-[18px] touch:min-h-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${triage.tab === tab ? "bg-accent/10 text-accent" : "text-ink-secondary hover:bg-ink/[0.04]"}`}>
            {tab === "priority" ? "Priority" : "Other"} ({tab === "priority" ? triage.inbox.counts.priority : triage.inbox.counts.other})
          </button>
        ))}
        <span className="ms-auto text-[12px] leading-4 text-ink-tertiary">
          {triage.inbox.counts.snoozed > 0 ? `${triage.inbox.counts.snoozed} snoozed · ` : ""}{triage.inbox.counts.done} done
        </span>
      </div>
      {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}
      <div ref={listRef} tabIndex={0} className="grid gap-3 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]" aria-label="Inbox triage. J and K move, U read or unread, H snooze, Backspace done, A approve.">
        <ul className="flex flex-col gap-1 overflow-y-auto">
          {items.length === 0 && (
            <li className="rounded-xl border border-hairline bg-card px-3 py-2 text-[13px] leading-[18px] text-ink-secondary">
              {triage.tab === "priority" ? "All caught up. Nothing needs a decision." : "Nothing new."}
            </li>
          )}
          {items.map((item) => {
            const isSelected = item.id === triage.selectedId;
            const unread = triage.unreadIds.includes(item.id);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => setTriage((prev) => prev ? { ...prev, selectedId: item.id } : prev)}
                  aria-current={isSelected}
                  className={`w-full rounded-xl border px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${isSelected ? "border-accent/50 bg-accent/5" : "border-hairline bg-card hover:bg-ink/[0.03]"}`}>
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${unread ? "bg-accent" : "bg-ink/[0.15]"}`} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-[18px] text-ink">{item.title}</span>
                    <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">{new Date(item.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] leading-4 text-ink-secondary">
                    {KIND_LABEL[item.kind]}{item.departmentName ? ` · ${item.departmentName}` : ""} — {item.detail}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="rounded-xl border border-hairline bg-card px-3 py-2">
          {!selected ? (
            <p className="text-[13px] leading-[18px] text-ink-secondary">Pick a row to read it. J/K move, U marks read or unread, H snoozes, Backspace marks done, A approves.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-medium leading-[18px] text-ink">{selected.title}</p>
              <p className="text-[13px] leading-[18px] text-ink-secondary">{selected.detail}</p>
              <p className="text-[12px] leading-4 text-ink-tertiary">
                {KIND_LABEL[selected.kind]}{selected.departmentName ? ` · ${selected.departmentName}` : ""} · {new Date(selected.at).toLocaleString()}
              </p>
              <div className="flex flex-wrap gap-2">
                {selected.canApprove && (
                  <button type="button" disabled={busy === selected.id} onClick={() => void act(selected.id, "approve")}
                    className="ui-button ui-button-sm ui-button-primary touch:min-h-10 disabled:opacity-50">Approve</button>
                )}
                <button type="button" disabled={busy === selected.id || !selected.canSnooze} onClick={() => void act(selected.id, "snooze")}
                  className="ui-button ui-button-sm touch:min-h-10 disabled:opacity-50">Snooze 1h</button>
                <button type="button" disabled={busy === selected.id} onClick={() => void act(selected.id, "done")}
                  className="ui-button ui-button-sm touch:min-h-10 disabled:opacity-50">Done</button>
              </div>
              {selected.kind === "tool-request" && (
                <p className="text-[12px] leading-4 text-ink-tertiary">Answer this in Needs you: connect the tool, use a fallback, or skip it. Nothing is decided from here.</p>
              )}
            </div>
          )}
        </div>
      </div>
      <p className="text-[12px] leading-4 text-ink-tertiary">Keyboard: J/K move · U read/unread · H snooze · Backspace done · A approve</p>
    </section>
  );
}
