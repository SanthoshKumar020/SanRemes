// Evidence-carrying verification report: the machine-readable record of a
// ship review. One JSON file and one Markdown file, generated from the same
// object, so the two can never disagree about a finding, a command or the
// verdict. Reports live per project under verify/reports/<slug>.json and
// verify/reports/<slug>.md, next to the verified-build ledger
// (verify/ledger.tsv), which they complement and never replace.

export type FindingSeverity = "must" | "should" | "nice";
export type FindingStatus = "open" | "fixed" | "deferred";
export type CheckResult = "pass" | "fail";
export type ReportVerdict = "pass" | "fail";

/** A failing run on record: the check failing before the fix. A finding
 * marked fixed must carry one, plus a green re-run in its evidence. */
export interface FailingRun {
  command: string;
  output: string;
}

/** Evidence behind one finding. `output` is an excerpt of the command's
 * output, not the whole log; `red` is the failing run before the fix. */
export interface FindingEvidence {
  fixture: string;
  command: string;
  result: CheckResult;
  output: string;
  red?: FailingRun;
}

export interface ReportFinding {
  id: string;
  file: string;
  lines: string;
  severity: FindingSeverity;
  title: string;
  evidence: FindingEvidence;
  status: FindingStatus;
  fixedBy?: string;
  deferReason?: string;
}

export interface ReviewerPass {
  model: string;
  pass: 1 | 2;
  role: "first" | "second";
  findings: string[];
  notChecked: string[];
}

export interface VerificationRun {
  command: string;
  fixture: string;
  result: CheckResult;
  ranAt: string;
}

export interface ReportChange {
  branch?: string;
  commit?: string;
  description: string;
}

export interface VerificationReport {
  id: string;
  change: ReportChange;
  reviewers: ReviewerPass[];
  findings: ReportFinding[];
  verification: VerificationRun[];
  verdict: ReportVerdict;
  generatedAt: string;
  ledgerRefs?: string[];
}

const SEVERITIES: readonly FindingSeverity[] = ["must", "should", "nice"];
const STATUSES: readonly FindingStatus[] = ["open", "fixed", "deferred"];
const RESULTS: readonly CheckResult[] = ["pass", "fail"];
const LINES_PATTERN = /^\d+(?:-\d+)?$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function validLines(value: unknown): value is string {
  if (typeof value !== "string" || !LINES_PATTERN.test(value)) return false;
  const [start, end] = value.split("-").map(Number);
  return end === undefined || end >= start!;
}

function checkEvidence(evidence: unknown, label: string, issues: string[]): void {
  if (!isRecord(evidence)) {
    issues.push(`${label} has no evidence`);
    return;
  }
  if (!isNonEmptyString(evidence.fixture)) issues.push(`${label} evidence has no fixture`);
  if (!isNonEmptyString(evidence.command)) issues.push(`${label} evidence has no command`);
  if (!RESULTS.includes(evidence.result as CheckResult)) {
    issues.push(`${label} evidence result is not pass or fail`);
  }
  if (!isNonEmptyString(evidence.output)) issues.push(`${label} evidence has no output excerpt`);
}

/** Every way a report can fail to prove what it claims. Empty means valid.
 * A `pass` verdict is held to the full bar: two reviewers on different
 * models, every must finding fixed or deferred with a reason, every fixed
 * finding backed by a failing run and a green re-run, every verification
 * run green. */
export function validateVerificationReport(value: unknown): string[] {
  const issues: string[] = [];
  if (!isRecord(value)) return ["report is not an object"];
  if (!isNonEmptyString(value.id)) issues.push("report has no id");
  if (!isRecord(value.change) || !isNonEmptyString(value.change.description)) {
    issues.push("report change has no description");
  }
  if (!isIsoDate(value.generatedAt)) issues.push("report generatedAt is not a date");
  if (value.verdict !== "pass" && value.verdict !== "fail") {
    issues.push("report verdict is not pass or fail");
  }
  if (value.ledgerRefs !== undefined && !isStringArray(value.ledgerRefs)) {
    issues.push("report ledgerRefs is not a list of strings");
  }

  const findingIds = new Set<string>();
  if (!Array.isArray(value.findings)) {
    issues.push("report findings is not a list");
  } else {
    for (const finding of value.findings) {
      const label = isRecord(finding) && typeof finding.id === "string" ? `finding ${finding.id}` : "finding";
      if (!isRecord(finding)) {
        issues.push("finding is not an object");
        continue;
      }
      if (!isNonEmptyString(finding.id)) issues.push("finding has no id");
      else if (findingIds.has(finding.id)) issues.push(`finding id ${finding.id} is duplicated`);
      else findingIds.add(finding.id);
      if (!isNonEmptyString(finding.file)) issues.push(`${label} has no file`);
      if (!validLines(finding.lines)) issues.push(`${label} lines are not a line or line range`);
      if (!SEVERITIES.includes(finding.severity as FindingSeverity)) {
        issues.push(`${label} severity is not must, should or nice`);
      }
      if (!isNonEmptyString(finding.title)) issues.push(`${label} has no title`);
      if (!STATUSES.includes(finding.status as FindingStatus)) {
        issues.push(`${label} status is not open, fixed or deferred`);
      }
      checkEvidence(finding.evidence, label, issues);
      if (finding.status === "fixed") {
        const evidence = finding.evidence;
        if (!isRecord(evidence) || !isRecord(evidence.red) || !isNonEmptyString(evidence.red.command) || !isNonEmptyString(evidence.red.output)) {
          issues.push(`${label} is fixed with no failing run on record`);
        }
        if (!isRecord(evidence) || evidence.result !== "pass") {
          issues.push(`${label} is fixed with no green re-run`);
        }
        if (!isNonEmptyString(finding.fixedBy)) issues.push(`${label} is fixed with no fixedBy commit`);
      }
      if (finding.status === "deferred" && !isNonEmptyString(finding.deferReason)) {
        issues.push(`${label} is deferred with no reason`);
      }
    }
  }

  if (!Array.isArray(value.reviewers)) {
    issues.push("report reviewers is not a list");
  } else {
    const models = new Set<string>();
    for (const reviewer of value.reviewers) {
      const label = isRecord(reviewer) && typeof reviewer.model === "string" ? `reviewer ${reviewer.model}` : "reviewer";
      if (!isRecord(reviewer)) {
        issues.push("reviewer is not an object");
        continue;
      }
      if (!isNonEmptyString(reviewer.model)) issues.push("reviewer has no model");
      else models.add(reviewer.model);
      if (reviewer.pass !== 1 && reviewer.pass !== 2) issues.push(`${label} pass is not 1 or 2`);
      if (reviewer.role !== "first" && reviewer.role !== "second") {
        issues.push(`${label} role is not first or second`);
      }
      if (!isStringArray(reviewer.findings)) issues.push(`${label} findings is not a list of finding ids`);
      else {
        for (const id of reviewer.findings) {
          if (!findingIds.has(id)) issues.push(`${label} names unknown finding ${id}`);
        }
      }
      if (!isStringArray(reviewer.notChecked)) issues.push(`${label} notChecked is not a list`);
    }
    if (value.verdict === "pass" && models.size < 2) {
      issues.push("verdict is pass with fewer than two reviewer models");
    }
  }

  if (!Array.isArray(value.verification)) {
    issues.push("report verification is not a list");
  } else {
    for (const run of value.verification) {
      if (!isRecord(run)) {
        issues.push("verification run is not an object");
        continue;
      }
      if (!isNonEmptyString(run.command)) issues.push("verification run has no command");
      if (!isNonEmptyString(run.fixture)) issues.push("verification run has no fixture");
      if (!RESULTS.includes(run.result as CheckResult)) {
        issues.push("verification run result is not pass or fail");
      }
      if (!isIsoDate(run.ranAt)) issues.push("verification run ranAt is not a date");
    }
    if (value.verdict === "pass") {
      if (value.verification.length === 0) issues.push("verdict is pass with no verification run");
      if (value.verification.some((run) => isRecord(run) && run.result !== "pass")) {
        issues.push("verdict is pass with a failing verification run");
      }
    }
  }

  if (value.verdict === "pass" && Array.isArray(value.findings)) {
    for (const finding of value.findings) {
      if (!isRecord(finding)) continue;
      if (finding.severity === "must" && finding.status === "open") {
        issues.push(`verdict is pass with must finding ${finding.id} still open`);
      }
    }
  }
  return issues;
}

export function parseVerificationReport(value: unknown): VerificationReport {
  const issues = validateVerificationReport(value);
  if (issues.length > 0) throw new Error(`invalid verification report: ${issues.join("; ")}`);
  return value as VerificationReport;
}

export function parseReportJson(text: string): VerificationReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("invalid verification report: not JSON");
  }
  return parseVerificationReport(parsed);
}

export function reportToJson(report: VerificationReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

/** Git-tracked storage paths for one report, JSON and Markdown side by side. */
export function reportFileNames(slug: string): { json: string; markdown: string } {
  if (!SLUG_PATTERN.test(slug)) throw new Error(`invalid report slug ${JSON.stringify(slug)}`);
  return { json: `verify/reports/${slug}.json`, markdown: `verify/reports/${slug}.md` };
}

/** The human-readable report, rendered from the same object as the JSON, so
 * the two always carry the same finding ids, evidence commands and verdict. */
export function renderReportMarkdown(report: VerificationReport): string {
  const lines: string[] = [
    `# Verification report ${report.id}`,
    "",
    `- Change: ${report.change.description}`,
  ];
  if (report.change.branch) lines.push(`- Branch: ${report.change.branch}`);
  if (report.change.commit) lines.push(`- Commit: ${report.change.commit}`);
  lines.push(`- Verdict: ${report.verdict === "pass" ? "PASS" : "FAIL"}`);
  lines.push(`- Generated: ${report.generatedAt}`);
  lines.push("", "## Reviewers", "");
  for (const reviewer of report.reviewers) {
    lines.push(
      `- Pass ${reviewer.pass} (${reviewer.role}) — ${reviewer.model}: findings ${reviewer.findings.length > 0 ? reviewer.findings.join(", ") : "none"}; not checked: ${reviewer.notChecked.length > 0 ? reviewer.notChecked.join("; ") : "nothing"}`,
    );
  }
  lines.push("", "## Findings", "");
  if (report.findings.length === 0) lines.push("No findings.");
  for (const finding of report.findings) {
    lines.push(`### ${finding.id} — ${finding.title} [${finding.severity}] (${finding.status})`, "");
    lines.push(`- Location: ${finding.file}:${finding.lines}`);
    lines.push(`- Evidence: fixture \`${finding.evidence.fixture}\`, command \`${finding.evidence.command}\`, result ${finding.evidence.result}`);
    lines.push(`- Output excerpt: ${finding.evidence.output}`);
    if (finding.evidence.red) {
      lines.push(`- Failing run: command \`${finding.evidence.red.command}\`, output ${finding.evidence.red.output}`);
    }
    if (finding.fixedBy) lines.push(`- Fixed by: ${finding.fixedBy}`);
    if (finding.deferReason) lines.push(`- Deferred because: ${finding.deferReason}`);
    lines.push("");
  }
  lines.push("## Verification", "");
  if (report.verification.length === 0) lines.push("No verification runs.");
  for (const run of report.verification) {
    lines.push(`- [${run.result}] \`${run.command}\` (fixture \`${run.fixture}\`) at ${run.ranAt}`);
  }
  if (report.ledgerRefs && report.ledgerRefs.length > 0) {
    lines.push("", "## Ledger", "");
    for (const ref of report.ledgerRefs) lines.push(`- Ledger row: ${ref}`);
  }
  return `${lines.join("\n")}\n`;
}
