import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const wizard = readFileSync(new URL("./CompanyWizard.tsx", import.meta.url), "utf8");

describe("CompanyWizard default path", () => {
  it("shows no advanced own-key or hub setup in the first-run wizard", () => {
    expect(wizard).not.toMatch(/composio/i);
    expect(wizard).not.toMatch(/connector hub/i);
    expect(wizard).not.toMatch(/own (api )?key/i);
  });

  it("labels experimental and broken tools in its rows", () => {
    expect(wizard).toContain("companyToolStanding");
    expect(wizard).toContain("company.toolExperimental");
    expect(wizard).toContain("company.toolBroken");
  });
});
