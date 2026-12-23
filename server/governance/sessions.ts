import { redactSecretsInText } from "../../shared/redact.ts";
import { APPROVAL_TTL_MS } from "../host/approval-expiry.ts";
import type { SessionScope } from "./types.ts";

const MAX_INTENT_CHARS = 200;

const scopes = new Map<string, SessionScope>();

/** A class grant a person gave for one conversation, with when it was given: in memory only, so a restart ends it. */
const sessionGrants = new Map<string, Array<{ key: string; grantedAt: number }>>();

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
  clearSessionGrants(threadId);
}

/** Records a class grant for the rest of the conversation: it lasts until the approval card's own TTL runs out. */
export function grantSessionGrant(threadId: string, key: string, now: number = Date.now()): void {
  if (!threadId || !key) return;
  const grants = sessionGrants.get(threadId) ?? [];
  sessionGrants.set(threadId, [...grants.filter((grant) => grant.key !== key), { key, grantedAt: now }]);
}

/** Whether the conversation still holds a live session grant for `key`; grants past the TTL are dropped as read. */
export function sessionGrantApplies(threadId: string | undefined, key: string | null, now: number = Date.now()): boolean {
  if (!threadId || !key) return false;
  const grants = sessionGrants.get(threadId);
  if (!grants) return false;
  const live = grants.filter((grant) => grant.grantedAt + APPROVAL_TTL_MS > now);
  if (live.length === grants.length) return live.some((grant) => grant.key === key);
  if (live.length) sessionGrants.set(threadId, live);
  else sessionGrants.delete(threadId);
  return live.some((grant) => grant.key === key);
}

export function clearSessionGrants(threadId: string): void {
  sessionGrants.delete(threadId);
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
