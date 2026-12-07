// The security scanner's report, for the Connectors page and the per-server badge: what the scanner found in an MCP
// server's tool definitions and in a skill's files. Static analysis only — the scan reads definitions and text, it
// never runs a tool or a skill.
import { useCallback, useEffect, useState } from "react";

import { api } from "@/state/store";
import { securityScanSourceKey, type SecurityScanMode, type SecurityScanReport, type SecurityScanSeverity } from "../../shared/security-scan";

/** The report: every scanned source with its findings, newest scan first. */
export async function fetchSecurityScanReport(): Promise<SecurityScanReport> {
  return api<SecurityScanReport>("/api/security-scan");
}

/** Scan one server or skill, or everything when neither is named. A scan of everything runs in the background and
 * answers with the report as it was; fetch the report again to see the fresh one. */
export async function runSecurityScan(options?: { server?: string; skill?: string; botId?: string }): Promise<SecurityScanReport> {
  return api<SecurityScanReport>("/api/security-scan/run", { method: "POST", body: JSON.stringify(options ?? {}) });
}

/** Dismiss every live finding of one source, by its `mcp:<name>` or `skill:<botId>:<name>` key. */
export async function dismissSecurityScan(source: string): Promise<void> {
  await api("/api/security-scan/dismiss", { method: "POST", body: JSON.stringify({ source }) });
}

export async function setSecurityScanMode(mode: SecurityScanMode): Promise<SecurityScanReport> {
  return api<SecurityScanReport>("/api/security-scan/mode", { method: "POST", body: JSON.stringify({ mode }) });
}

/** The worst live finding severity for one source, or null when it has none. */
export function worstSecuritySeverityFor(report: SecurityScanReport, source: string): SecurityScanSeverity | null {
  return report.sources.find((one) => securityScanSourceKey(one) === source)?.worst ?? null;
}

/** The scan report for the Connectors page: loads once, and the panel refreshes it after a scan or a dismiss. */
export function useSecurityScanReport(): { report: SecurityScanReport | null; refresh(): Promise<void>; update(report: SecurityScanReport): void } {
  const [report, setReport] = useState<SecurityScanReport | null>(null);
  const refresh = useCallback(async () => {
    try { setReport(await fetchSecurityScanReport()); } catch { /* the panel hides until a report loads */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { report, refresh, update: setReport };
}
