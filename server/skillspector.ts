// NVIDIA SkillSpector (NVIDIA/skillspector, Apache-2.0): the pre-install skill gate. Before SanRemes installs or
// enables a skill it runs `skillspector scan <skill> --no-llm` and reads the JSON report's
// risk_assessment.recommendation — SAFE allows, CAUTION warns, DO_NOT_INSTALL blocks enablement. The scan is static
// analysis only and needs no API key in --no-llm mode. When the scanner is not on this computer the skill is recorded
// as unscanned and the install still goes through: a missing Python tool must never silently block a person.
import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import { z } from "zod";

export const SKILLSPECTOR_REPO = "https://github.com/NVIDIA/skillspector";
export const SKILLSPECTOR_INSTALL_DOC = "https://github.com/NVIDIA/skillspector#installation";
export const SKILLSPECTOR_SCAN_TIMEOUT_MS = 120_000;
const MAX_FINDINGS = 10;

/** What the gate says about a skill, in the README's own words. */
export const SKILLSPECTOR_LIMITS =
  "Static analysis only: SkillSpector never runs the skill. It can miss hidden instructions in skill text, non-English content, text inside images, and compiled or encrypted code. A clean result is not permission to give a skill broad access.";

export type SkillSpectorState = "clean" | "findings" | "unscanned" | "error";
export type SkillSpectorRecommendation = "SAFE" | "CAUTION" | "DO_NOT_INSTALL";
export type SkillSpectorSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface SkillSpectorFinding {
  severity: SkillSpectorSeverity | "NONE";
  rule?: string;
  surface?: string;
  path?: string;
  message?: string;
}

export interface SkillSpectorScan {
  state: SkillSpectorState;
  scannedAt: string;
  toolVersion?: string;
  recommendation?: SkillSpectorRecommendation;
  severity?: SkillSpectorSeverity;
  score?: number;
  maxIssueSeverity?: SkillSpectorSeverity | "NONE";
  issueCount?: number;
  incomplete?: boolean;
  /** DO_NOT_INSTALL: enablement stays blocked until the skill is fixed and rescanned. */
  blocking: boolean;
  findings: SkillSpectorFinding[];
  detail: string;
}

/** What the manifest stores about a scan: small enough to live beside the skill, enough to gate enablement. */
export const skillSpectorRecordSchema = z.object({
  state: z.enum(["clean", "findings", "unscanned"]),
  scannedAt: z.string(),
  recommendation: z.enum(["SAFE", "CAUTION", "DO_NOT_INSTALL"]).optional(),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  score: z.number().optional(),
  issues: z.number().int().optional(),
  blocking: z.boolean().optional(),
  incomplete: z.boolean().optional(),
  toolVersion: z.string().optional(),
  note: z.string().optional(),
});
export type SkillSpectorRecord = z.infer<typeof skillSpectorRecordSchema>;

export interface SkillSpectorRunner {
  run(args: string[], options: { timeoutMs: number }): Promise<{ code: number | null; stdout: string; stderr: string; spawnError?: boolean; timedOut?: boolean }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
const SEVERITY_RANK: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, NONE: 0 };
const isSeverity = (value: string): value is SkillSpectorSeverity => value === "LOW" || value === "MEDIUM" || value === "HIGH" || value === "CRITICAL";

function nodeRunner(): SkillSpectorRunner {
  return {
    run: (args, { timeoutMs }) => new Promise((resolve) => {
      let child: ChildProcessByStdio<null, Readable, Readable>;
      try {
        child = spawn("skillspector", args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      } catch {
        resolve({ code: null, stdout: "", stderr: "" });
        return;
      }
      let stdout = "", stderr = "";
      let done = false, spawnError = false, timedOut = false;
      const finish = (code: number | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code, stdout, stderr, spawnError, timedOut });
      };
      const timer = setTimeout(() => {
        timedOut = true;
        try { child.kill("SIGKILL"); } catch {}
        finish(null);
      }, timeoutMs);
      timer.unref?.();
      child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString("utf8"); });
      child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString("utf8"); });
      child.on("error", () => { spawnError = true; finish(null); });
      child.on("close", (code) => finish(code));
    }),
  };
}

function parseFinding(entry: unknown): SkillSpectorFinding | null {
  if (!isRecord(entry)) return null;
  const severityRaw = text(entry.severity)?.toUpperCase() ?? "";
  const severity = isSeverity(severityRaw) ? severityRaw : "NONE";
  const finding: SkillSpectorFinding = { severity };
  const rule = text(entry.rule_id) ?? text(entry.rule) ?? text(entry.id) ?? text(entry.check);
  const surface = text(entry.surface);
  const path = text(entry.path) ?? text(entry.file);
  const message = text(entry.message) ?? text(entry.description) ?? text(entry.title);
  if (rule) finding.rule = rule;
  if (surface) finding.surface = surface;
  if (path) finding.path = path;
  if (message) finding.message = message;
  return finding;
}

/** The scan's one-line human sentence, for the warnings a skill carries. */
export function skillspectorWarning(scan: SkillSpectorScan): string {
  switch (scan.state) {
    case "clean": return "SkillSpector: clean — no findings.";
    case "unscanned": return `SkillSpector: unscanned — ${scan.detail}`;
    case "error": return `SkillSpector: scan failed — ${scan.detail}`;
    case "findings": {
      const count = scan.issueCount ?? scan.findings.length;
      const worst = scan.maxIssueSeverity && scan.maxIssueSeverity !== "NONE" ? ` (worst ${scan.maxIssueSeverity})` : "";
      return scan.blocking
        ? `SkillSpector: ${count} finding${count === 1 ? "" : "s"}${worst} — DO_NOT_INSTALL. Enablement is blocked until the skill is fixed and rescanned.`
        : `SkillSpector: ${count} finding${count === 1 ? "" : "s"}${worst} — CAUTION. Read the findings before enabling.`;
    }
  }
}

export function skillspectorRecord(scan: SkillSpectorScan): SkillSpectorRecord {
  const state = scan.state === "error" ? "unscanned" : scan.state;
  return {
    state,
    scannedAt: scan.scannedAt,
    ...(scan.recommendation ? { recommendation: scan.recommendation } : {}),
    ...(scan.severity ? { severity: scan.severity } : {}),
    ...(scan.score !== undefined ? { score: scan.score } : {}),
    ...(scan.issueCount !== undefined ? { issues: scan.issueCount } : {}),
    ...(scan.blocking ? { blocking: true } : {}),
    ...(scan.incomplete ? { incomplete: true } : {}),
    ...(scan.toolVersion ? { toolVersion: scan.toolVersion } : {}),
    ...(scan.state === "error" || scan.state === "unscanned" ? { note: scan.detail } : {}),
  };
}

/** Scan one skill folder with SkillSpector's static analysis only. A missing scanner is `unscanned`, never an error
 * that blocks the install; a scan that itself fails is `error`. */
export async function scanSkillWithSkillSpector(
  target: string,
  deps: { run?: SkillSpectorRunner; timeoutMs?: number } = {},
): Promise<SkillSpectorScan> {
  const runner = deps.run ?? nodeRunner();
  const scannedAt = new Date().toISOString();
  const result = await runner.run(
    ["scan", target, "--no-llm", "--format", "json"],
    { timeoutMs: deps.timeoutMs ?? SKILLSPECTOR_SCAN_TIMEOUT_MS },
  );
  const { code, stdout, stderr } = result;
  if (result.timedOut || (code === null && stdout.trim() === "" && stderr.trim() !== "")) {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: "the scan timed out." };
  }
  if (result.spawnError || (code === null && !stdout.trim() && !stderr.trim())) {
    return {
      state: "unscanned", scannedAt, blocking: false, findings: [],
      detail: `skillspector is not installed on this computer. Install it with uv (see ${SKILLSPECTOR_INSTALL_DOC}); Python 3.12 or 3.13 is required.`,
    };
  }
  if (code === null) {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: stderr.trim().slice(0, 300) || "the scan failed with no output." };
  }
  if (!stdout.trim()) {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: stderr.trim().slice(0, 300) || "the scan failed with no output." };
  }
  let report: unknown;
  try {
    report = JSON.parse(stdout);
  } catch {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: "the scan returned output that is not JSON." };
  }
  if (!isRecord(report)) {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: "the scan returned a report with an unexpected shape." };
  }
  if (code === 2) {
    return { state: "error", scannedAt, blocking: false, findings: [], detail: stderr.trim().slice(0, 300) || "the scan refused the target." };
  }
  const risk = isRecord(report.risk_assessment) ? report.risk_assessment : {};
  const recommendationRaw = text(risk.recommendation)?.toUpperCase() ?? "";
  const recommendation = recommendationRaw === "SAFE" || recommendationRaw === "CAUTION" || recommendationRaw === "DO_NOT_INSTALL"
    ? recommendationRaw
    : undefined;
  const severityRaw = text(risk.severity)?.toUpperCase() ?? "";
  const severity = isSeverity(severityRaw) ? severityRaw : undefined;
  const score = typeof risk.score === "number" ? risk.score : undefined;
  const maxRaw = text(risk.max_issue_severity)?.toUpperCase() ?? "";
  const maxIssueSeverity = isSeverity(maxRaw) ? maxRaw : maxRaw === "NONE" ? "NONE" as const : undefined;
  const issues = Array.isArray(report.issues) ? report.issues : [];
  const findings = issues.flatMap((entry) => {
    const finding = parseFinding(entry);
    return finding ? [finding] : [];
  }).sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]).slice(0, MAX_FINDINGS);
  const completeness = isRecord(report.analysis_completeness) ? report.analysis_completeness : {};
  const incomplete = completeness.is_complete === false;
  const metadata = isRecord(report.metadata) ? report.metadata : {};
  const toolVersion = text(metadata.skillspector_version);
  const blocking = recommendation === "DO_NOT_INSTALL";
  const state: SkillSpectorState = recommendation === "SAFE" ? "clean" : "findings";
  const issueCount = issues.length;
  const detail = recommendation === "SAFE"
    ? "no findings."
    : `${issueCount} finding${issueCount === 1 ? "" : "s"}${maxIssueSeverity && maxIssueSeverity !== "NONE" ? `, worst ${maxIssueSeverity}` : ""}${incomplete ? ", scan incomplete" : ""}.`;
  return {
    state, scannedAt, blocking, findings, detail,
    ...(toolVersion ? { toolVersion } : {}),
    ...(recommendation ? { recommendation } : {}),
    ...(severity ? { severity } : {}),
    ...(score !== undefined ? { score } : {}),
    ...(maxIssueSeverity ? { maxIssueSeverity } : {}),
    issueCount,
    ...(incomplete ? { incomplete: true } : {}),
  };
}
