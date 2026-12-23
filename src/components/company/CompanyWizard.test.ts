import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const wizard = readFileSync(new URL("./CompanyWizard.tsx", import.meta.url), "utf8");

describe("CompanyWizard default path", () => {
  it("makes the free MCP route primary and the Apps route advanced secondary", () => {
    expect(wizard).toContain('data-connect-path={freeMcpTool(entry.slug) ? "free-mcp" : "apps"}');
    expect(wizard).toContain("company.connectFree");
    expect(wizard).toContain('data-connect-path="advanced"');
    expect(wizard).toContain("company.connectAdvanced");
    expect(wizard).toContain("company.connectAdvancedHint");
    expect(wizard).not.toMatch(/connector hub/i);
  });

  it("reads both inventories so a free-MCP connection shows Connected", () => {
    expect(wizard).toContain("readCompanyConnections");
    expect(wizard).toContain("applyCompanyConnectionRead");
  });

  it("labels limited, experimental and broken tools in its rows", () => {
    expect(wizard).toContain("companyToolStanding");
    expect(wizard).toContain("companyToolStandingKey");
  });
});
