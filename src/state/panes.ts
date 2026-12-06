import { api } from "./api";
import { loadFullThread } from "./message-history";
import { optimisticMessageId, optimisticUserMessage } from "./optimistic-send";
import type { Action, AppState, Message } from "./store";

/** The most conversations that sit side by side at once. */
export const PANES_MAX = 4;

export interface PaneState {
  kind: "bot" | "group";
  ownerId: string;
  threadId: string;
  messages: Message[];
  activeLeafId: string | null;
  loading: boolean;
  loadId: string;
  loadFailed: boolean;
  focusComposer?: boolean;
}

export interface PanesState {
  panes: PaneState[];
  /** The pane a click or a close lands on; null when no pane is open. */
  activeId: string | null;
}

export type PanesAction =
  | { type: "openPane"; kind: "bot" | "group"; ownerId: string; threadId: string; loadId?: string; focusComposer?: boolean }
  | { type: "paneLoaded"; threadId: string; loadId: string; messages: Message[]; activeLeafId: string | null }
  | { type: "paneLoadFailed"; threadId: string; loadId: string }
  | { type: "paneMessage"; threadId: string; message: Message; patch?: true }
  | { type: "paneActive"; threadId: string; activeLeafId: string }
  | { type: "closePane"; threadId: string }
  | { type: "focusPane"; threadId: string }
  | { type: "closePanes" };

export const EMPTY_PANES: PanesState = { panes: [], activeId: null };

export const panesOpen = (state: AppState): boolean => state.panes.panes.length > 0;
export const panesFull = (state: AppState): boolean => state.panes.panes.length >= PANES_MAX;
export const isPaneOpen = (state: AppState, threadId: string): boolean =>
  state.panes.panes.some((pane) => pane.threadId === threadId);

/** A pane's messages for the send-reconciled arrival check, when the send went to that pane. */
export function paneMessagesFor(state: AppState, kind: "bot" | "group", ownerId: string, threadId: string | undefined): Message[] | undefined {
  const pane = state.panes.panes.find((candidate) => candidate.kind === kind && candidate.ownerId === ownerId && candidate.threadId === threadId);
  return pane?.messages;
}

/** The message list a send reconciles against: the fork panel's when the send went there, else the pane's, else the bot's or group's own. */
export function messagesForSend(state: AppState, kind: "bot" | "group", ownerId: string, threadId: string | undefined): Message[] | undefined {
  const panel = state.forkPanel;
  if (panel?.kind === kind && panel.ownerId === ownerId && panel.threadId === threadId) return panel.messages;
  return paneMessagesFor(state, kind, ownerId, threadId) ?? (kind === "bot"
    ? state.bots.find((bot) => bot.id === ownerId && bot.threadId === threadId)?.messages
    : state.groups.find((group) => group.id === ownerId && group.threadId === threadId)?.messages);
}

/** A pane's share of an ordinary message action, so a pane reads the same line the chat does. */
export function reducePanesForMessage(state: AppState, action: Extract<Action, { type: "messageAdded" | "messagePatched" | "threadActive" | "optimisticMessageRemoved" }>): AppState {
  if (action.type === "optimisticMessageRemoved") return removePaneOptimistic(state, action);
  if (action.type === "threadActive") return reducePanes(state, { type: "paneActive", threadId: action.threadId, activeLeafId: action.activeLeafId });
  return reducePanes(state, { type: "paneMessage", threadId: action.threadId, message: action.message, ...(action.type === "messagePatched" ? { patch: true as const } : {}) });
}

function withPane(state: AppState, threadId: string, patch: (pane: PaneState) => PaneState): AppState {
  const panes = state.panes.panes.map((pane) => pane.threadId === threadId ? patch(pane) : pane);
  return panes.some((pane, index) => pane !== state.panes.panes[index])
    ? { ...state, panes: { ...state.panes, panes } } : state;
}

export function reducePanes(state: AppState, action: PanesAction): AppState {
  switch (action.type) {
    case "openPane": {
      if (isPaneOpen(state, action.threadId)) return { ...state, panes: { ...state.panes, activeId: action.threadId } };
      if (panesFull(state)) return state;
      const pane: PaneState = { kind: action.kind, ownerId: action.ownerId, threadId: action.threadId, messages: [],
        activeLeafId: null, loading: true, loadId: action.loadId ?? "", loadFailed: false, focusComposer: action.focusComposer };
      return { ...state, panes: { panes: [...state.panes.panes, pane], activeId: action.threadId } };
    }
    case "paneLoaded": {
      return withPane(state, action.threadId, (pane) => {
        if (pane.loadId !== action.loadId) return pane;
        const live = new Map(pane.messages.map((message) => [message.id, message]));
        const loaded = new Set(action.messages.map((message) => message.id));
        const messages = [...action.messages.map((message) => live.get(message.id) ?? message),
          ...pane.messages.filter((message) => !loaded.has(message.id))];
        return { ...pane, messages, activeLeafId: pane.activeLeafId ?? action.activeLeafId, loading: false, loadFailed: false };
      });
    }
    case "paneLoadFailed":
      return withPane(state, action.threadId, (pane) => pane.loadId !== action.loadId
        ? pane : { ...pane, loading: false, loadFailed: true });
    case "paneMessage": {
      return withPane(state, action.threadId, (pane) => {
        const optimisticId = action.message.sendId ? optimisticMessageId(action.message.sendId) : null;
        const replacedOptimistic = optimisticId && pane.messages.some((message) => message.id === optimisticId);
        const existing = pane.messages.some((message) => message.id === action.message.id);
        const messages = existing || replacedOptimistic
          ? pane.messages.map((message) => message.id === action.message.id || message.id === optimisticId ? action.message : message)
          : action.patch && !pane.loading ? pane.messages : [...pane.messages, action.message];
        const activeLeafId = replacedOptimistic && pane.activeLeafId === optimisticId ? action.message.id
          : !action.patch && !pane.loading && !existing && (action.message.parentId ?? null) === pane.activeLeafId
            ? action.message.id : pane.activeLeafId;
        return { ...pane, messages, activeLeafId };
      });
    }
    case "paneActive":
      return withPane(state, action.threadId, (pane) => ({ ...pane, activeLeafId: action.activeLeafId }));
    case "closePane": {
      const panes = state.panes.panes.filter((pane) => pane.threadId !== action.threadId);
      if (panes.length === state.panes.panes.length) return state;
      const activeId = state.panes.activeId === action.threadId
        ? (panes[panes.length - 1]?.threadId ?? null) : state.panes.activeId;
      return { ...state, panes: { panes, activeId } };
    }
    case "focusPane":
      return isPaneOpen(state, action.threadId) ? { ...state, panes: { ...state.panes, activeId: action.threadId } } : state;
    case "closePanes":
      return state.panes.panes.length ? { ...state, panes: EMPTY_PANES } : state;
  }
}

type PaneSend = Extract<Action, { type: "send" | "sendGroup" }>;
export function addPaneOptimistic(state: AppState, action: PaneSend): AppState {
  const kind = action.type === "send" ? "bot" : "group";
  const ownerId = action.type === "send" ? action.botId : action.groupId;
  const selectedThreadId = action.type === "send"
    ? state.bots.find((bot) => bot.id === ownerId)?.threadId
    : state.groups.find((group) => group.id === ownerId)?.threadId;
  const threadId = action.threadId ?? selectedThreadId;
  if (!threadId || !action.sendId) return state;
  const pane = state.panes.panes.find((candidate) => candidate.kind === kind && candidate.ownerId === ownerId && candidate.threadId === threadId);
  if (!pane || pane.messages.some((message) => message.sendId === action.sendId)) return state;
  const message = optimisticUserMessage(action.text, action.sendId, action.replyToId, pane.activeLeafId,
    action.type === "sendGroup" ? action.mode ?? "chat" : undefined);
  return withPane(state, threadId, (current) => ({ ...current,
    messages: [...current.messages, message], activeLeafId: message.id }));
}

export function removePaneOptimistic(state: AppState, action: Extract<Action, { type: "optimisticMessageRemoved" }>): AppState {
  const optimisticId = optimisticMessageId(action.sendId);
  const pane = state.panes.panes.find((candidate) => candidate.threadId === action.threadId
    && candidate.messages.some((message) => message.id === optimisticId));
  if (!pane) return state;
  const optimistic = pane.messages.find((message) => message.id === optimisticId)!;
  return withPane(state, action.threadId, (current) => ({ ...current,
    messages: current.messages.filter((message) => message.id !== optimisticId),
    activeLeafId: current.activeLeafId === optimisticId
      ? action.restoreLeafId ?? optimistic.parentId ?? null : current.activeLeafId }));
}

type PaneEffect = Extract<Action, { type: "openPane" }>;
export function runPaneEffect(action: PaneEffect, rawDispatch: (action: Action) => void, showError: (error: unknown) => void): void {
  const owner = action.kind === "bot" ? "bots" : "groups";
  void api(`/api/${owner}/${action.ownerId}/read`, { method: "POST", body: JSON.stringify({ threadId: action.threadId }) }).catch(() => {});
  const loadId = action.loadId ?? "";
  void loadFullThread(action.threadId).then(({ messages, activeLeafId }) => {
    rawDispatch({ type: "paneLoaded", threadId: action.threadId, loadId, messages, activeLeafId });
  }).catch((error) => {
    rawDispatch({ type: "paneLoadFailed", threadId: action.threadId, loadId });
    showError(error);
  });
}
