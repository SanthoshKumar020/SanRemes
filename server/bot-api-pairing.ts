// DM pairing for the Bot API: an unknown sender gets a code and their message is held until the owner approves it.
// Adapted from OpenClaw's DM pairing (MIT, docs at openclaw.cc/en/channels/pairing): 8-character codes with no
// ambiguous characters, one hour to live, at most three pending requests per channel, approval by code.
import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

/** A pairing code works for one hour; an unknown sender gets the same code again while theirs still lives. */
export const PAIRING_CODE_TTL_MS = 3_600_000;
/** Pending requests per bot and channel: further senders are ignored until one expires or is approved. */
export const PAIRING_MAX_PENDING_PER_CHANNEL = 3;
/** Uppercase letters and digits without 0, O, 1 or I, so a code survives being read aloud or retyped. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const SAVE_AFTER_MS = 1_000;

const senderSchema = z.object({
  channel: z.string().regex(/^[a-z0-9-]{1,32}$/),
  senderId: z.string().regex(/^[\w-]{1,128}$/),
  label: z.string().min(1).max(200).optional(),
});
const pendingSchema = z.object({
  code: z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/),
  botId: z.string().min(1),
  channel: z.string().regex(/^[a-z0-9-]{1,32}$/),
  senderId: z.string().regex(/^[\w-]{1,128}$/),
  label: z.string().min(1).max(200).optional(),
  createdAt: z.number().finite().nonnegative(),
  expiresAt: z.number().finite().nonnegative(),
});
const pairedSchema = z.object({
  botId: z.string().min(1),
  channel: z.string().regex(/^[a-z0-9-]{1,32}$/),
  senderId: z.string().regex(/^[\w-]{1,128}$/),
  label: z.string().min(1).max(200).optional(),
  pairedAt: z.number().finite().nonnegative(),
});
const fileSchema = z.object({
  version: z.literal(1),
  enabled: z.array(z.string().min(1)).optional(),
  pending: z.array(pendingSchema).optional(),
  paired: z.array(pairedSchema).optional(),
});

export type PairingSender = z.output<typeof senderSchema>;
export type PairingRequest = z.output<typeof pendingSchema>;
export type PairedSender = z.output<typeof pairedSchema>;

export interface BotApiPairingOptions {
  file?: string;
  now?: () => number;
}

export function pairingMessage(code: string): string {
  return `This bot only talks to people its owner has paired. Your pairing code is ${code} — send it to the bot's owner and they'll approve you. The code works for one hour.`;
}

export class BotApiPairing {
  private readonly file: string;
  private readonly now: () => number;
  private enabledBots: string[] = [];
  private pending: PairingRequest[] = [];
  private paired: PairedSender[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Saves are refused while set, so an empty state never overwrites an unreadable file. */
  private unreadable = false;

  constructor(options: BotApiPairingOptions = {}) {
    this.file = options.file ?? join(DATA_DIR, "bot-api-pairing.json");
    this.now = options.now ?? Date.now;
    try {
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.file, "utf8")));
      if (!parsed.success) throw parsed.error;
      this.enabledBots = parsed.data.enabled ?? [];
      this.pending = parsed.data.pending ?? [];
      this.paired = parsed.data.paired ?? [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.unreadable = true;
        console.error(`bot api pairing: ignoring unreadable ${this.file}: ${error instanceof SyntaxError ? "invalid JSON" : error instanceof Error ? error.message : "unable to read"}`);
      }
    }
  }

  enabled(botId: string): boolean {
    return this.enabledBots.includes(botId);
  }

  setEnabled(botId: string, on: boolean): void {
    this.assertWritable();
    const at = this.enabledBots.indexOf(botId);
    if (on && at === -1) this.enabledBots.push(botId);
    if (!on && at !== -1) this.enabledBots.splice(at, 1);
    this.save();
  }

  isPaired(botId: string, channel: string, senderId: string): boolean {
    return this.paired.some((entry) => entry.botId === botId && entry.channel === channel && entry.senderId === senderId);
  }

  /** The sender's live request, or a fresh one when they have none and the channel still has room. Null when the
   * channel's pending requests are full: further senders are ignored until one expires or is approved. */
  requestCode(botId: string, sender: PairingSender): { code: string; created: boolean } | null {
    this.assertWritable();
    this.pruneExpired();
    const live = this.pending.find((entry) => entry.botId === botId && entry.channel === sender.channel && entry.senderId === sender.senderId);
    if (live) return { code: live.code, created: false };
    const forChannel = this.pending.filter((entry) => entry.botId === botId && entry.channel === sender.channel);
    if (forChannel.length >= PAIRING_MAX_PENDING_PER_CHANNEL) return null;
    const now = this.now();
    const request: PairingRequest = {
      code: mintCode(),
      botId,
      channel: sender.channel,
      senderId: sender.senderId,
      ...(sender.label ? { label: sender.label } : {}),
      createdAt: now,
      expiresAt: now + PAIRING_CODE_TTL_MS,
    };
    this.pending.push(request);
    this.saveSoon();
    return { code: request.code, created: true };
  }

  /** Approves a pending request by code and pairs its sender. Null when no live request carries the code. */
  approve(botId: string, code: string): PairedSender | null {
    this.assertWritable();
    this.pruneExpired();
    const wanted = code.trim().toUpperCase();
    const at = this.pending.findIndex((entry) => entry.botId === botId && entry.code === wanted);
    if (at === -1) return null;
    const request = this.pending[at]!;
    this.pending.splice(at, 1);
    const paired: PairedSender = {
      botId,
      channel: request.channel,
      senderId: request.senderId,
      ...(request.label ? { label: request.label } : {}),
      pairedAt: this.now(),
    };
    const existing = this.paired.findIndex((entry) => entry.botId === botId && entry.channel === paired.channel && entry.senderId === paired.senderId);
    if (existing === -1) this.paired.push(paired); else this.paired[existing] = paired;
    this.save();
    return paired;
  }

  revoke(botId: string, channel: string, senderId: string): boolean {
    this.assertWritable();
    const at = this.paired.findIndex((entry) => entry.botId === botId && entry.channel === channel && entry.senderId === senderId);
    if (at === -1) return false;
    this.paired.splice(at, 1);
    this.save();
    return true;
  }

  /** A deleted bot's pairing goes with it, its requests included. */
  removeForBot(botId: string): void {
    if (!this.enabledBots.includes(botId) && !this.pending.some((entry) => entry.botId === botId) && !this.paired.some((entry) => entry.botId === botId)) return;
    this.assertWritable();
    this.enabledBots = this.enabledBots.filter((id) => id !== botId);
    this.pending = this.pending.filter((entry) => entry.botId !== botId);
    this.paired = this.paired.filter((entry) => entry.botId !== botId);
    this.save();
  }

  listPending(botId: string): PairingRequest[] {
    this.pruneExpired();
    return this.pending.filter((entry) => entry.botId === botId).map((entry) => ({ ...entry }));
  }

  listPaired(botId: string): PairedSender[] {
    return this.paired.filter((entry) => entry.botId === botId).map((entry) => ({ ...entry }));
  }

  flush(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.save();
  }

  private pruneExpired(): void {
    const now = this.now();
    const live = this.pending.filter((entry) => entry.expiresAt > now);
    if (live.length !== this.pending.length) {
      this.pending = live;
      this.saveSoon();
    }
  }

  private assertWritable(): void {
    if (this.unreadable) throw Object.assign(new Error("The saved Bot API pairing could not be read. Repair bot-api-pairing.json before changing it."), { status: 503 });
  }

  private saveSoon(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.save(); }, SAVE_AFTER_MS);
    this.saveTimer.unref?.();
  }

  private save(): void {
    if (this.unreadable) return;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileAtomic(this.file, JSON.stringify({ version: 1, enabled: this.enabledBots, pending: this.pending, paired: this.paired }, null, 2), { mode: 0o600 });
  }
}

function mintCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]!;
  return code;
}
