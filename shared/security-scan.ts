/** The security scanner's report: what it found in an MCP server's tool definitions and in a skill's files, and how bad
 * each finding is. Static analysis only — the scanner reads definitions and text, it never runs a tool or a skill. */

/** How bad one finding is: critical blocks, high needs a look before use, medium is worth knowing, low is informational. */
export type SecurityScanSeverity = "low" | "medium" | "high" | "critical";

/** What the scanner does when a skill is enabled with live findings: refuse it (block), let it through with a
 * warning (warn, the default), or skip the built-in scan for enabling (off). The external SkillSpector gate is
 * separate and is not changed by this setting. */
export type SecurityScanMode = "block" | "warn" | "off";

export const SECURITY_SCAN_MODES: readonly SecurityScanMode[] = ["block", "warn", "off"];

export const SECURITY_SCAN_SEVERITIES: readonly SecurityScanSeverity[] = ["low", "medium", "high", "critical"];

export const SECURITY_SEVERITY_RANK: Record<SecurityScanSeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };

export function worstSecuritySeverity(severities: readonly SecurityScanSeverity[]): SecurityScanSeverity | null {
  let worst: SecurityScanSeverity | null = null;
  for (const severity of severities) if (!worst || SECURITY_SEVERITY_RANK[severity] > SECURITY_SEVERITY_RANK[worst]) worst = severity;
  return worst;
}

/** The key a source is stored and dismissed under: `mcp:<name>` or `skill:<botId>:<name>`. */
export function securityScanSourceKey(source: { kind: "mcp" | "skill"; id: string; botId?: string }): string {
  return source.kind === "mcp" ? `mcp:${source.id}` : `skill:${source.botId ?? ""}:${source.id}`;
}

/** One finding: the rule that fired, why it matters, and the exact tool or line it came from. */export interface SecurityScanFinding {
  /** Stable across scans, so dismissing it once keeps it dismissed: rule + tool/file + line. */
  id: string;
  rule: string;
  severity: SecurityScanSeverity;
  reason: string;
  /** The exact text that fired the rule, clipped. */
  evidence: string;
  /** The MCP tool this came from, when it is a tool definition. */
  tool?: string;
  /** The skill file this came from, when it is skill text. */
  file?: string;
  /** The line in that file, 1-based, when the rule points at one line. */
  line?: number;
}

/** One scanned source: an MCP server or a skill. */
export interface SecurityScanSource {
  kind: "mcp" | "skill";
  /** The server's name, or the skill's name. */
  id: string;
  /** For a skill, the bot it belongs to. */
  botId?: string;
  label: string;
  scannedAt: string;
  toolCount?: number;
  fileCount?: number;
  findings: SecurityScanFinding[];
  worst: SecurityScanSeverity | null;
  /** SHA-256 of the skill files' path:size:mtime at scan time. Internal bookkeeping for the stale check; the UI does not show it. */
  fingerprint?: string;
  /** A skill whose files changed since the scan was taken: the findings describe the old files, not the current ones. */
  stale?: boolean;
}

/** The whole report: every source scanned, newest scan first. */
export interface SecurityScanReport {
  scannedAt: string | null;
  sources: SecurityScanSource[];
  /** What enabling a flagged skill does: block, warn, or skip the built-in scan. */
  mode: SecurityScanMode;
}
