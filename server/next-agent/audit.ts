import { createHash } from "node:crypto";
export interface AuditEntry { seq: number; at: string; event: string; detail: string; prevHash: string; hash: string; }
export class AuditLog {
  private entries: AuditEntry[] = [];
  private killed = false;
  append(event: string, detail: string): AuditEntry {
    const prevHash = this.entries.at(-1)?.hash ?? "genesis";
    const seq = this.entries.length + 1;
    const at = new Date().toISOString();
    const hash = createHash("sha256").update(`${seq}|${at}|${event}|${detail}|${prevHash}`).digest("hex");
    const entry = { seq, at, event, detail, prevHash, hash };
    this.entries.push(entry);
    return entry;
  }
  verifyChain(): boolean {
    let prev = "genesis";
    for (const e of this.entries) {
      if (e.prevHash !== prev) return false;
      if (createHash("sha256").update(`${e.seq}|${e.at}|${e.event}|${e.detail}|${e.prevHash}`).digest("hex") !== e.hash) return false;
      prev = e.hash;
    }
    return true;
  }
  list(): AuditEntry[] { return [...this.entries]; }
  static fromEntries(entries: AuditEntry[]): AuditLog {
    const log = new AuditLog();
    log.entries = [...entries];
    return log;
  }
  killSwitch(reason: string): void { this.killed = true; this.append("kill-switch", reason); }
  resetKillSwitch(): void { this.killed = false; this.append("kill-switch-reset", "user resumed"); }
  /** Security invariant: every executor must check this before acting. */
  assertAlive(): void { if (this.killed) throw new Error("kill switch engaged — agent stopped by user"); }
  get isKilled(): boolean { return this.killed; }
}
