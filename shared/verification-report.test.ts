import { describe, expect, it } from "vitest";

import {
  parseReportJson,
  renderReportMarkdown,
  reportFileNames,
  reportToJson,
  validateVerificationReport,
  type VerificationReport,
} from "./verification-report";

function validReport(): VerificationReport {
  return {
    id: "ship-2026-12-03-login-fix",
    change: { branch: "fix/login-race", commit: "abc1234", description: "Fix login race in session refresh" },
    reviewers: [
      { model: "model-first", pass: 1, role: "first", findings: ["F-1"], notChecked: [] },
      { model: "model-second", pass: 2, role: "second", findings: ["F-1"], notChecked: ["load under 100 users"] },
    ],
    findings: [
      {
        id: "F-1",
        file: "server/session.ts",
        lines: "120-134",
        severity: "must",
        title: "Session refresh races with logout",
        evidence: {
          fixture: "session-refresh",
          command: "npx vitest run server/session.test.ts",
          result: "pass",
          output: "12 passed",
          red: { command: "npx vitest run server/session.test.ts", output: "1 failed: session survives logout" },
        },
        status: "fixed",
        fixedBy: "def5678",
      },
      {
        id: "F-2",
        file: "server/session.ts",
        lines: "88",
        severity: "should",
        title: "Retry delay is a magic number",
        evidence: {
          fixture: "session-refresh",
          command: "npx vitest run server/session.test.ts",
          result: "pass",
          output: "12 passed",
        },
        status: "open",
      },
    ],
    verification: [
      { command: "npx vitest run server/session.test.ts", fixture: "session-refresh", result: "pass", ranAt: "2026-12-03T10:00:00.000Z" },
    ],
    verdict: "pass",
    generatedAt: "2026-12-03T10:05:00.000Z",
    ledgerRefs: ["P-3"],
  };
}

describe("validateVerificationReport", () => {
  it("passes a valid report", () => {
    expect(validateVerificationReport(validReport())).toEqual([]);
  });

  it("fails a finding with missing evidence", () => {
    const report = validReport();
    report.findings[1]!.evidence = { fixture: "", command: "", result: "pass", output: "" };
    const issues = validateVerificationReport(report);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((issue) => issue.includes("F-2") && issue.includes("evidence"))).toBe(true);
  });

  it("fails a pass verdict with a must finding still open", () => {
    const report = validReport();
    report.findings[0]!.status = "open";
    const issues = validateVerificationReport(report);
    expect(issues).toContain("verdict is pass with must finding F-1 still open");
  });

  it("fails a deferred must finding with no reason, passes with one", () => {
    const report = validReport();
    report.findings[0]!.status = "deferred";
    expect(validateVerificationReport(report).some((issue) => issue.includes("deferred with no reason"))).toBe(true);
    report.findings[0]!.deferReason = "Risk accepted: logout path is being removed next week";
    expect(validateVerificationReport(report)).toEqual([]);
  });

  it("fails a fixed finding with no failing run on record", () => {
    const report = validReport();
    delete report.findings[0]!.evidence.red;
    const issues = validateVerificationReport(report);
    expect(issues).toContain("finding F-1 is fixed with no failing run on record");
  });

  it("fails a fixed finding with no green re-run", () => {
    const report = validReport();
    report.findings[0]!.evidence.result = "fail";
    const issues = validateVerificationReport(report);
    expect(issues).toContain("finding F-1 is fixed with no green re-run");
  });

  it("fails a pass verdict with fewer than two reviewer models", () => {
    const report = validReport();
    report.reviewers[1]!.model = "model-first";
    const issues = validateVerificationReport(report);
    expect(issues).toContain("verdict is pass with fewer than two reviewer models");
  });

  it("fails a pass verdict with a failing verification run", () => {
    const report = validReport();
    report.verification[0]!.result = "fail";
    const issues = validateVerificationReport(report);
    expect(issues).toContain("verdict is pass with a failing verification run");
  });

  it("allows a fail verdict from a single reviewer", () => {
    const report = validReport();
    report.verdict = "fail";
    report.reviewers = [report.reviewers[0]!];
    expect(validateVerificationReport(report)).toEqual([]);
  });

  it("rejects duplicated finding ids and unknown reviewer findings", () => {
    const report = validReport();
    report.findings[1]!.id = "F-1";
    report.reviewers[0]!.findings = ["F-9"];
    const issues = validateVerificationReport(report);
    expect(issues).toContain("finding id F-1 is duplicated");
    expect(issues.some((issue) => issue.includes("unknown finding F-9"))).toBe(true);
  });
});

describe("report JSON and Markdown round-trip", () => {
  it("parses its own JSON back to the same report", () => {
    const report = validReport();
    expect(parseReportJson(reportToJson(report))).toEqual(report);
  });

  it("rejects text that is not JSON and JSON that is not a valid report", () => {
    expect(() => parseReportJson("not json")).toThrow("not JSON");
    expect(() => parseReportJson(JSON.stringify({ id: "x" }))).toThrow("invalid verification report");
  });

  it("renders Markdown carrying the same finding ids and evidence commands", () => {
    const report = validReport();
    const markdown = renderReportMarkdown(parseReportJson(reportToJson(report)));
    for (const finding of report.findings) {
      expect(markdown).toContain(finding.id);
      expect(markdown).toContain(finding.evidence.command);
      expect(markdown).toContain(finding.title);
    }
    expect(markdown).toContain("Verdict: PASS");
    expect(markdown).toContain("model-first");
    expect(markdown).toContain("model-second");
    expect(markdown).toContain("Ledger row: P-3");
  });
});

describe("reportFileNames", () => {
  it("places JSON and Markdown side by side under verify/reports", () => {
    expect(reportFileNames("login-fix")).toEqual({
      json: "verify/reports/login-fix.json",
      markdown: "verify/reports/login-fix.md",
    });
  });

  it("rejects slugs that are not lowercase hyphenated names", () => {
    expect(() => reportFileNames("Login Fix")).toThrow("invalid report slug");
    expect(() => reportFileNames("../escape")).toThrow("invalid report slug");
  });
});
