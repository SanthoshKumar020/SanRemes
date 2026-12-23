// One-time pairing codes: 3 minutes, single use, cancellable. Used directly in advanced (own-bot) mode; in relay
// mode the desktop generates the code here and registers it with the relay, which enforces the same rules there.
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const PAIR_TTL_MS = 3 * 60_000;

export type PairStatus = "pending" | "linked" | "expired" | "cancelled" | "none";

export interface PairState {
  pairId: string;
  code: string;
  expiresAt: number;
  status: PairStatus;
}

export class PairManager {
  private readonly now: () => number;
  private current: PairState | null = null;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  create(): PairState {
    this.current = {
      pairId: randomUUID(),
      // Telegram /start payloads allow A-Z a-z 0-9 _ - up to 64 chars.
      code: randomBytes(18).toString("base64url"),
      expiresAt: this.now() + PAIR_TTL_MS,
      status: "pending",
    };
    return { ...this.current };
  }

  /** Adopt a code generated elsewhere (relay registration echoes the same expiry back). */
  adopt(pair: PairState): void {
    this.current = { ...pair };
  }

  state(): PairState | null {
    if (!this.current) return null;
    if (this.current.status === "pending" && this.now() >= this.current.expiresAt) {
      this.current = { ...this.current, status: "expired" };
    }
    return { ...this.current };
  }

  /** True exactly once, for the pending unexpired code. */
  consume(code: string): boolean {
    const state = this.state();
    if (!state || state.status !== "pending" || typeof code !== "string") return false;
    const given = Buffer.from(code);
    const expected = Buffer.from(state.code);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
    this.current = { ...state, status: "linked" };
    return true;
  }

  markLinked(): void {
    if (this.current) this.current = { ...this.current, status: "linked" };
  }

  cancel(): void {
    if (this.current && this.current.status === "pending") this.current = { ...this.current, status: "cancelled" };
  }

  clear(): void {
    this.current = null;
  }
}

export function pairDeepLink(botUsername: string, code: string): string {
  return `https://t.me/${botUsername}?start=${code}`;
}
