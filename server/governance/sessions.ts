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
