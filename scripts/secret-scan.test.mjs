import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { isAllowlisted, loadAllowlist, parseAllowlist, scanFiles, scanText } from "./secret-scan.mjs";

describe("scanText", () => {
  it("flags an AWS key and a GitHub token, and redacts them from the preview", () => {
    const findings = scanText("key = AKIAIOSFODNN7EXAMPLE\ntoken = ghp_abcdefghijklmnopqrstuvwxyz0123456789\nclean line\n", "config.txt");
    expect(findings.map((finding) => finding.pattern)).toEqual(["aws-access-key", "github-token"]);
    for (const finding of findings) {
      expect(finding.preview).not.toContain("AKIAIOSFODNN7EXAMPLE");
      expect(finding.preview).not.toContain("ghp_");
      expect(finding.preview).toContain("[secret]");
    }
  });

  it("flags a private key block and a long api-key assignment", () => {
    const findings = scanText("-----BEGIN RSA PRIVATE KEY-----\napi_key = \"abcdefghijklmnopqrstuvwxyz0123456789\"\n", "keys.txt");
    expect(findings.map((finding) => finding.pattern)).toEqual(["private-key", "api-key-assignment"]);
  });

  it("passes clean text and short values", () => {
    expect(scanText("api_key = \"test\"\npassword = \"hunter2\"\n", "test.txt")).toEqual([]);
  });

  it("flags provider keys adapted from AgentShield", () => {
    // Keys are built by concatenation so this file never holds a flaggable
    // literal of its own.
    const tail = "aB1cD2eF3gH4iJ5kL6mN7oP8";
    const findings = scanText(
      `sk-ant-${tail}\n` +
      `sk-proj-${tail}\n` +
      `sk-${tail}\n` +
      `xai-${tail}\n` +
      `lin_api_${tail}\n` +
      `CLOUDFLARE_API_TOKEN = "${tail}"\n` +
      `aws_secret_access_key = "${tail}qR9sT0uV1wX2yZ3aB4c"\n`,
      "keys.txt",
    );
    expect(findings.map((finding) => finding.pattern)).toEqual([
      "anthropic-api-key",
      "openai-api-key",
      "openai-legacy-api-key",
      "xai-api-key",
      "linear-api-key",
      "cloudflare-api-token",
      "aws-secret-key",
    ]);
  });

  it("skips provider keys that name themselves fixtures", () => {
    const findings = scanText(
      "sk-ant-test-0123456789abcdef\n" +
      `sk-ant-${"A".repeat(25)}\n` +
      "sk-proj-abcdefghij0123456789\n" +
      "xai-fake-0123456789abcdef\n",
      "fixture.txt",
    );
    expect(findings).toEqual([]);
  });
});

describe("allowlist", () => {
  it("parses entries and matches by file and pattern", () => {
    const allowlist = parseAllowlist({ entries: [{ file: "a.test.ts", pattern: "github-token", reason: "fake" }] });
    expect(isAllowlisted({ file: "a.test.ts", pattern: "github-token" }, allowlist)).toBe(true);
    expect(isAllowlisted({ file: "a.test.ts", pattern: "aws-access-key" }, allowlist)).toBe(false);
    expect(isAllowlisted({ file: "b.test.ts", pattern: "github-token" }, allowlist)).toBe(false);
    expect(parseAllowlist({})).toEqual([]);
    expect(parseAllowlist("junk")).toEqual([]);
  });

  it("loads an allowlist file, and tolerates a missing or broken one", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-secret-scan-"));
    try {
      expect(loadAllowlist(join(root, "missing.json"))).toEqual([]);
      const path = join(root, "allow.json");
      writeFileSync(path, "{broken");
      expect(loadAllowlist(path)).toEqual([]);
      writeFileSync(path, JSON.stringify({ entries: [{ file: "x", pattern: "y" }] }));
      expect(loadAllowlist(path)).toEqual([{ file: "x", pattern: "y" }]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("scanFiles", () => {
  it("scans files on disk and marks allowlisted findings", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-secret-scan-"));
    try {
      const dirty = join(root, "dirty.txt");
      const clean = join(root, "clean.txt");
      writeFileSync(dirty, "token = ghp_abcdefghijklmnopqrstuvwxyz0123456789\n");
      writeFileSync(clean, "hello\n");
      const findings = scanFiles([dirty, clean], [{ file: dirty, pattern: "github-token" }]);
      expect(findings).toEqual([{ file: dirty, line: 1, pattern: "github-token", preview: "token = [secret]", allowlisted: true }]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("skips binary files", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-secret-scan-"));
    try {
      const binary = join(root, "blob.bin");
      writeFileSync(binary, Buffer.from([0x00, 0x41, 0x4b, 0x49, 0x41, 0x49, 0x4f, 0x53, 0x46, 0x4f, 0x44, 0x4e, 0x4e, 0x37, 0x45, 0x58, 0x41, 0x4d, 0x50, 0x4c, 0x45]));
      expect(scanFiles([binary])).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
