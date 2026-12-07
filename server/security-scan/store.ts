// The scanner's memory: the latest report per MCP server and skill, which findings the person dismissed, and which
// sources they have read. Lives in security-scan.json in the data dir, beside place-inbox.json. A finding dismissed
// once stays dismissed across re-scans — only a NEW finding (a new rule, tool, file, or line) surfaces again.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import type { InboxRow } from "../../shared/inbox.ts";
import { SECURITY_SEVERITY_RANK, securityScanSourceKey, worstSecuritySeverity, type SecurityScanFinding, type SecurityScanMode, type SecurityScanReport, type SecurityScanSource } from "../../shared/security-scan.ts";
import { writeFileAtomic } from "../atomic.ts";

export const SECURITY_SCAN_FILE = "security-scan.json";
/** Most findings one source can carry: enough for a real report, too few for one noisy skill to bury the rest. */
export const MAX_SCAN_FINDINGS = 50;
const MAX_SOURCES = 200;

const findingSchema = z.object({
  id: z.string().max(512),
  rule: z.string().max(100),
  severity: z.enum(["low", "medium", "high", "critical"]),
  reason: z.string().max(600),
  evidence: z.string().max(400),
  tool: z.string().max(200).optional(),
  file: z.string().max(500).optional(),
  line: z.number().int().positive().optional(),
});
const sourceSchema = z.object({
  kind: z.enum(["mcp", "skill"]),
  id: z.string().max(200),
  botId: z.string().max(100).optional(),
  label: z.string().max(200),
  scannedAt: z.string(),
  toolCount: z.number().int().nonnegative().optional(),
  fileCount: z.number().int().nonnegative().optional(),
  /** SHA-256 of the skill files' path:size:mtime at scan time; the host compares it to spot files changed since. */
  fingerprint: z.string().max(100).optional(),
  findings: z.array(findingSchema).max(MAX_SCAN_FINDINGS),
});
const fileSchema = z.object({
  version: z.literal(1),
  /** What enabling a flagged skill does. Old files carry no mode and read as warn. */
  mode: z.enum(["block", "warn", "off"]).default("warn"),
  sources: z.record(z.string().max(300), sourceSchema),
  dismissed: z.record(z.string().max(300), z.array(z.string().max(512)).max(MAX_SCAN_FINDINGS)),
  read: z.record(z.string().max(300), z.number()),
});
type StoredFile = z.infer<typeof fileSchema>;

export const mcpScanKey = (name: string): string => `mcp:${name}`;
export const skillScanKey = (botId: string, name: string): string => `skill:${botId}:${name}`;
const keyOf = (source: Pick<SecurityScanSource, "kind" | "id" | "botId">): string => securityScanSourceKey(source);

export class SecurityScanStore {
  private file: string;
  private mode: SecurityScanMode = "warn";
  private sources = new Map<string, SecurityScanSource>();
  private dismissed = new Map<string, Set<string>>();
  private read = new Map<string, number>();

  constructor(dataDir: string) {
    this.file = join(dataDir, SECURITY_SCAN_FILE);
    try {
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.file, "utf8")));
      if (parsed.success) {
        const data: StoredFile = parsed.data;
        this.mode = data.mode;
        for (const [key, source] of Object.entries(data.sources)) this.sources.set(key, { ...source, worst: worstSecuritySeverity(source.findings.map((finding) => finding.severity)) });
        for (const [key, ids] of Object.entries(data.dismissed)) this.dismissed.set(key, new Set(ids));
        for (const [key, at] of Object.entries(data.read)) this.read.set(key, at);
      } else console.warn(`security scan: ${this.file} is not a scan file; starting fresh`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`security scan: ${this.file} is unreadable; starting fresh`);
    }
  }

  scanMode(): SecurityScanMode {
    return this.mode;
  }

  setScanMode(mode: SecurityScanMode): void {
    this.mode = mode;
    this.save();
  }

  private save(): void {
    const sources: Record<string, SecurityScanSource> = {};
    for (const [key, source] of [...this.sources.entries()].slice(-MAX_SOURCES)) sources[key] = source;
    const dismissed: Record<string, string[]> = {};
    for (const [key, ids] of this.dismissed) if (ids.size) dismissed[key] = [...ids];
    const read: Record<string, number> = {};
    for (const [key, at] of this.read) read[key] = at;
    try {
      writeFileAtomic(this.file, `${JSON.stringify({ version: 1, mode: this.mode, sources, dismissed, read })}\n`, { mode: 0o600 });
    } catch (error) {
      console.warn(`security scan: could not save ${this.file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Findings the person has not dismissed, worst first. */
  liveFindings(key: string): SecurityScanFinding[] {
    const source = this.sources.get(key);
    if (!source) return [];
    const gone = this.dismissed.get(key) ?? new Set<string>();
    return source.findings.filter((finding) => !gone.has(finding.id));
  }

  /** Record a fresh scan: the new findings replace the old ones, dismissed ids stay dismissed. */
  record(source: SecurityScanSource): void {
    const key = keyOf(source);
    const sorted = [...source.findings].sort((a, b) => SECURITY_SEVERITY_RANK[b.severity] - SECURITY_SEVERITY_RANK[a.severity]);
    const kept = sorted.slice(0, MAX_SCAN_FINDINGS);
    this.sources.set(key, { ...source, findings: kept, worst: worstSecuritySeverity(kept.map((finding) => finding.severity)) });
    this.save();
  }

  /** Forget sources that no longer exist (a removed server, a removed skill). */
  prune(knownKeys: ReadonlySet<string>): void {
    let changed = false;
    for (const key of this.sources.keys()) {
      if (knownKeys.has(key)) continue;
      this.sources.delete(key);
      this.dismissed.delete(key);
      this.read.delete(key);
      changed = true;
    }
    if (changed) this.save();
  }

  /** The report as the panel and the API show it: live findings only, newest scan first. */
  report(): SecurityScanReport {
    const sources: SecurityScanSource[] = [];
    for (const [key, source] of this.sources) {
      const live = this.liveFindings(key);
      sources.push({ ...source, findings: live, worst: worstSecuritySeverity(live.map((finding) => finding.severity)) });
    }
    sources.sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));
    return { scannedAt: sources[0]?.scannedAt ?? null, sources, mode: this.mode };
  }

  /** One inbox row per source with live findings: the worst finding up front, the count behind it. */
  inboxRows(): InboxRow[] {
    const rows: InboxRow[] = [];
    for (const [key, source] of this.sources) {
      const live = this.liveFindings(key);
      if (!live.length) continue;
      const worst = worstSecuritySeverity(live.map((finding) => finding.severity)) ?? "low";
      const top = live[0]!;
      const scannedAt = Date.parse(source.scannedAt);
      const readAt = this.read.get(key) ?? 0;
      const extra = live.length > 1 ? ` (+${live.length - 1} more)` : "";
      rows.push({
        id: `scan:${key}`,
        kind: "scan",
        tab: "info",
        from: { name: "Security scan" },
        text: `${source.label}: ${worst} risk — ${top.reason}${extra}`,
        at: Number.isFinite(scannedAt) ? scannedAt : Date.now(),
        unread: readAt < (Number.isFinite(scannedAt) ? scannedAt : 0),
        scan: { source: key, kind: source.kind, severity: worst, findings: live.length, rule: top.rule, detail: top.reason },
      });
    }
    return rows.sort((a, b) => b.at - a.at);
  }

  /** Dismiss one finding, or every live finding of a source when no id is given. */
  dismiss(key: string, findingId?: string): boolean {
    if (!this.sources.has(key)) return false;
    const gone = this.dismissed.get(key) ?? new Set<string>();
    if (findingId) gone.add(findingId);
    else for (const finding of this.liveFindings(key)) gone.add(finding.id);
    this.dismissed.set(key, gone);
    this.save();
    return true;
  }

  /** Mark one source's row read. Returns false when the row does not exist. */
  markRead(key: string, at = Date.now()): boolean {
    if (!this.sources.has(key) || !this.liveFindings(key).length) return false;
    this.read.set(key, at);
    this.save();
    return true;
  }

  /** Mark every source's row read; returns how many changed. */
  markAllRead(at = Date.now()): number {
    let changed = 0;
    for (const key of this.sources.keys()) if (this.liveFindings(key).length && (this.read.get(key) ?? 0) < Date.parse(this.sources.get(key)!.scannedAt)) {
      this.read.set(key, at);
      changed++;
    }
    if (changed) this.save();
    return changed;
  }
}
