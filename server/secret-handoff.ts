// Secret handoff: an ephemeral credential paste for one-time secrets. A
// secret is requested, pasted, injected into the one call that needs it, and
// never stored — not on disk, not in memory past the call, not in logs, and
// not in the Secure Vault (the Vault is for secrets worth keeping; this is
// for ones that are not). The secret lives only as bytes in one in-memory map
// entry, is removed from the map before the call starts so it can run at most
// once, and the bytes are zeroed when the call settles. The value itself is
// never logged, never written to a file, and never returned to any caller
// except the one call it was pasted for.
import { randomUUID } from "node:crypto";

export const SECRET_HANDOFF_DEFAULT_TTL_MS = 5 * 60 * 1000;
export const SECRET_HANDOFF_MAX_CHARS = 8_192;

interface PendingSecret {
  purpose: string;
  secret: Buffer;
  expiresAt: number;
}

const pending = new Map<string, PendingSecret>();

function zero(entry: PendingSecret): void {
  entry.secret.fill(0);
}

/** A handoff id, or null when the purpose is unusable. The secret itself is pasted separately. */
export function requestHandoff(purpose: string, ttlMs: number = SECRET_HANDOFF_DEFAULT_TTL_MS, now: number = Date.now()): string | null {
  if (typeof purpose !== "string" || purpose.length === 0 || purpose.length > 256) return null;
  if (typeof ttlMs !== "number" || !Number.isFinite(ttlMs) || ttlMs <= 0) return null;
  const id = randomUUID();
  pending.set(id, { purpose, secret: Buffer.alloc(0), expiresAt: now + ttlMs });
  return id;
}

/** True when a handoff id exists and has not expired; says nothing about its secret. */
export function hasPending(id: string, now: number = Date.now()): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  if (entry.expiresAt <= now) {
    pending.delete(id);
    zero(entry);
    return false;
  }
  return true;
}

/** How many handoffs are waiting; the count is the only aggregate this module exposes. */
export function pendingCount(now: number = Date.now()): number {
  sweepExpired(now);
  return pending.size;
}

/**
 * Pastes the secret for a requested handoff. False when the id is unknown,
 * expired, or already holds a secret, or the value is unusable. The pasted
 * value is copied into a fresh buffer; the caller's string is not retained.
 */
export function pasteSecret(id: string, value: string, now: number = Date.now()): boolean {
  const entry = pending.get(id);
  if (!entry || entry.expiresAt <= now) {
    if (entry) {
      pending.delete(id);
      zero(entry);
    }
    return false;
  }
  if (entry.secret.length > 0) return false;
  if (typeof value !== "string" || value.length === 0 || value.length > SECRET_HANDOFF_MAX_CHARS) return false;
  entry.secret = Buffer.from(value, "utf8");
  return true;
}

/**
 * Runs one call with the secret, then destroys it. The entry leaves the map
 * before the call starts, so the secret runs at most once even if the call
 * throws, and the bytes are zeroed when the call settles. The call receives
 * the secret as a string and must not retain it; this module cannot zero a
 * string the caller keeps.
 */
export async function consumeForCall<T>(id: string, call: (secret: string) => Promise<T>, now: number = Date.now()): Promise<T> {
  const entry = pending.get(id);
  if (!entry || entry.expiresAt <= now) {
    if (entry) {
      pending.delete(id);
      zero(entry);
    }
    throw new Error("Unknown or expired secret handoff.");
  }
  if (entry.secret.length === 0) throw new Error("No secret was pasted for this handoff.");
  pending.delete(id);
  try {
    return await call(entry.secret.toString("utf8"));
  } finally {
    zero(entry);
  }
}

/** Cancels a handoff: the entry is removed and its bytes zeroed. True when something was cancelled. */
export function cancelHandoff(id: string): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  pending.delete(id);
  zero(entry);
  return true;
}

/** Drops every expired handoff, zeroing each. Returns how many were dropped. */
export function sweepExpired(now: number = Date.now()): number {
  let dropped = 0;
  for (const [id, entry] of pending) {
    if (entry.expiresAt <= now) {
      pending.delete(id);
      zero(entry);
      dropped += 1;
    }
  }
  return dropped;
}
