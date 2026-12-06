// One thread's turn mode (Ask / Debug / Plan / Normal), read and written through
// /api/session-mode. The mode lives in memory on the server, per thread.
import { useCallback, useEffect, useState } from "react";

import { api } from "@/state/store";
import type { SessionMode } from "../../server/readonly-guard.ts";

export type { SessionMode };

export const SESSION_MODES: readonly SessionMode[] = ["normal", "read-only", "debug", "plan"];

export function isSessionMode(value: unknown): value is SessionMode {
  return value === "normal" || value === "read-only" || value === "debug" || value === "plan";
}

/** The i18n key for a mode's menu label. */
export function sessionModeLabelKey(mode: SessionMode): "chat.turnMode.ask" | "chat.turnMode.debug" | "chat.turnMode.plan" | "chat.turnMode.normal" {
  if (mode === "read-only") return "chat.turnMode.ask";
  if (mode === "debug") return "chat.turnMode.debug";
  if (mode === "plan") return "chat.turnMode.plan";
  return "chat.turnMode.normal";
}

export async function fetchSessionMode(threadId: string): Promise<SessionMode> {
  const result = await api<{ threadId: string; mode: unknown }>(`/api/session-mode?threadId=${encodeURIComponent(threadId)}`);
  return isSessionMode(result.mode) ? result.mode : "normal";
}

export async function setSessionMode(threadId: string, mode: SessionMode): Promise<SessionMode> {
  const result = await api<{ threadId: string; mode: unknown }>("/api/session-mode", { method: "POST", body: JSON.stringify({ threadId, mode }) });
  return isSessionMode(result.mode) ? result.mode : "normal";
}

/** This thread's mode: loads when the thread changes, and refreshes after a set. */
export function useSessionMode(threadId: string | undefined): { mode: SessionMode; setMode(mode: SessionMode): Promise<void> } {
  const [mode, setModeState] = useState<SessionMode>("normal");
  const refresh = useCallback(async () => {
    if (!threadId) { setModeState("normal"); return; }
    try { setModeState(await fetchSessionMode(threadId)); } catch { /* the menu falls back to Normal until a read succeeds */ }
  }, [threadId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const setMode = useCallback(async (next: SessionMode) => {
    if (!threadId) return;
    setModeState(await setSessionMode(threadId, next));
  }, [threadId]);
  return { mode, setMode };
}
