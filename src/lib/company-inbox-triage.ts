// Keyboard-first triage for the company inbox, after Linear: J/K move, U
// toggles read, H snoozes, Backspace marks done, A approves the selected
// approval. Pure, so the keys are testable without a browser.
import type { CompanyInboxItem, CompanyInboxView } from "../../shared/company-cockpit.ts";

export type TriageTab = "priority" | "other";

export interface TriageState {
  tab: TriageTab;
  inbox: CompanyInboxView;
  selectedId: string | null;
  unreadIds: string[];
}

export type TriageAction =
  | { type: "approve"; itemId: string }
  | { type: "snooze"; itemId: string }
  | { type: "done"; itemId: string };

export interface TriageResult {
  state: TriageState;
  action?: TriageAction;
}

const visible = (state: TriageState): CompanyInboxItem[] =>
  state.tab === "priority" ? state.inbox.priority : state.inbox.other;

const select = (state: TriageState, id: string | null): TriageState => ({ ...state, selectedId: id });

export function triageInitial(inbox: CompanyInboxView): TriageState {
  return {
    tab: "priority",
    inbox,
    selectedId: inbox.priority[0]?.id ?? inbox.other[0]?.id ?? null,
    unreadIds: [...inbox.priority, ...inbox.other].filter((item) => item.unread).map((item) => item.id),
  };
}

export function triageMove(state: TriageState, direction: 1 | -1): TriageState {
  const items = visible(state);
  if (items.length === 0) return select(state, null);
  const index = items.findIndex((item) => item.id === state.selectedId);
  const next = index === -1 ? (direction === 1 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, index + direction));
  return select(state, items[next]!.id);
}

export function handleTriageKey(state: TriageState, key: string): TriageResult {
  const items = visible(state);
  const selected = items.find((item) => item.id === state.selectedId) ?? null;
  if (key === "j") return { state: triageMove(state, 1) };
  if (key === "k") return { state: triageMove(state, -1) };
  if (key === "u" && selected) {
    const unread = state.unreadIds.includes(selected.id)
      ? state.unreadIds.filter((id) => id !== selected.id)
      : [...state.unreadIds, selected.id];
    return { state: { ...state, unreadIds: unread } };
  }
  if (key === "h" && selected && selected.canSnooze) {
    return { state: triageMove(state, 1), action: { type: "snooze", itemId: selected.id } };
  }
  if ((key === "Backspace" || key === "Delete") && selected) {
    return { state: triageMove(state, 1), action: { type: "done", itemId: selected.id } };
  }
  if (key === "a" && selected && selected.canApprove) {
    return { state, action: { type: "approve", itemId: selected.id } };
  }
  return { state };
}
