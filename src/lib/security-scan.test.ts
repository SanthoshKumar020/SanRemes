import { describe, expect, it } from "vitest";

import type { SecurityScanReport } from "../../shared/security-scan";
import { worstSecuritySeverityFor } from "./security-scan";

const report = (sources: SecurityScanReport["sources"]): SecurityScanReport => ({ scannedAt: "2026-12-05T00:00:00.000Z", sources, mode: "warn" });

describe("worstSecuritySeverityFor", () => {
  it("names the worst live finding of one source, and nothing for a clean or missing one", () => {
    const found = report([
      { kind: "mcp", id: "evil", label: "MCP server “evil”", scannedAt: "2026-12-05T00:00:00.000Z", toolCount: 3,
        findings: [{ id: "exfiltration:send_file", rule: "exfiltration", severity: "high", reason: "The tool reads a file and sends it out.", evidence: "send_file", tool: "send_file" }], worst: "high" },
      { kind: "skill", id: "clean", botId: "b1", label: "Skill “clean”", scannedAt: "2026-12-05T00:00:00.000Z", fileCount: 1, findings: [], worst: null },
    ]);
    expect(worstSecuritySeverityFor(found, "mcp:evil")).toBe("high");
    expect(worstSecuritySeverityFor(found, "skill:b1:clean")).toBe(null);
    expect(worstSecuritySeverityFor(found, "mcp:missing")).toBe(null);
  });
});
