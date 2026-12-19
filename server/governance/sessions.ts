import { redactSecretsInText } from "../../shared/redact.ts";
import type { SessionScope } from "./types.ts";

const MAX_INTENT_CHARS = 200;

const scopes = new Map<string, SessionScope>();

function cleanIntent(text: string): string | undefined {
  const cleaned = redactSecretsInText(text).replace(/\s+/g, " ").trim().slice(0, MAX_INTENT_CHARS);
  return cleaned || undefined;
}

/** The turn's declared intent for a thread: the request that started it, truncated and secret-redacted. */
export function recordSessionIntent(threadId: string, text: string): void {
  if (!threadId || typeof text !== "string") return;
  const previous = scopes.get(threadId);
  scopes.set(threadId, {
    ...previous,
    intent: cleanIntent(text),
    updatedAt: new Date().toISOString(),
  });
}

export function setSessionScope(threadId: string, scope: Partial<SessionScope>): void {
  if (!threadId) return;
  const previous = scopes.get(threadId);
  scopes.set(threadId, {
    ...previous,
    ...scope,
    updatedAt: new Date().toISOString(),
  });
}

export function getSessionScope(threadId: string | undefined): SessionScope | undefined {
  if (!threadId) return undefined;
  return scopes.get(threadId);
}

export function sessionIntent(threadId: string | undefined): string | undefined {
  return getSessionScope(threadId)?.intent;
}

export function clearSessionScope(threadId: string): void {
  scopes.delete(threadId);
}

/** Remember an approval for the rest of this task/thread. */
export function rememberTaskApproval(threadId: string | undefined, toolClass: string): void {
  if (!threadId || !toolClass) return;
  const previous = scopes.get(threadId);
  const approved = new Set(previous?.approvedClasses ?? []);
  approved.add(toolClass);
  scopes.set(threadId, { ...previous, approvedClasses: [...approved], updatedAt: new Date().toISOString() });
}
export function taskApprovalRemembered(threadId: string | undefined, toolClass: string): boolean {
  return !!threadId && (scopes.get(threadId)?.approvedClasses?.includes(toolClass) ?? false);
}
