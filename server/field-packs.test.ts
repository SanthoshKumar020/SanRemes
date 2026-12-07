import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIELD_PACKS, fieldPack, isFieldPackId } from "./field-packs/index.ts";

/** The template ids as written in the sources, read as text: importing the
 * bot gallery would pull its extensionless client imports into this
 * NodeNext program, so the check reads the literals instead. */
function templateIds(): Set<string> {
  const ids = new Set<string>();
  const dirs = ["../src/lib/agency-bots", "../src/lib"];
  const files: string[] = [];
  for (const dir of dirs) {
    for (const name of readdirSync(new URL(dir, import.meta.url))) {
      if (name.endsWith(".ts")) files.push(join(new URL(dir, import.meta.url).pathname, name));
    }
  }
  for (const file of files) {
    for (const match of readFileSync(file, "utf8").matchAll(/id: "(agency-[a-z0-9-]+|[a-z-]+)"/g)) ids.add(match[1]!);
  }
  return ids;
}

const templateIdsSet = templateIds();

describe("field packs", () => {
  it("ships seven packs, one per field", () => {
    expect(FIELD_PACKS.map((pack) => pack.id).sort()).toEqual(
      ["clinic", "marketing-agency", "restaurant", "saas", "school", "services", "shop"].sort(),
    );
    expect(new Set(FIELD_PACKS.map((pack) => pack.id)).size).toBe(7);
    for (const pack of FIELD_PACKS) {
      expect(isFieldPackId(pack.id)).toBe(true);
      expect(fieldPack(pack.id)).toBe(pack);
    }
    expect(fieldPack("nope")).toBeNull();
    expect(isFieldPackId("nope")).toBe(false);
  });

  it("gives every pack departments, vocabulary, KPIs, and a watchlist", () => {
    for (const pack of FIELD_PACKS) {
      expect(pack.departments.length).toBeGreaterThanOrEqual(4);
      expect(pack.label.trim()).not.toBe("");
      expect(pack.blurb.trim()).not.toBe("");
      for (const key of ["customer", "customerPlural", "unit", "unitPlural", "money"] as const) {
        expect(pack.vocabulary[key].trim()).not.toBe("");
      }
      expect(pack.kpis.length).toBeGreaterThanOrEqual(3);
      expect(pack.watchlist.length).toBeGreaterThanOrEqual(1);
      const names = pack.departments.map((dept) => dept.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("staffs every role with a real bot template, tools, a checklist, and done criteria", () => {
    for (const pack of FIELD_PACKS) {
      for (const dept of pack.departments) {
        expect(dept.roles.length).toBeGreaterThanOrEqual(1);
        expect(dept.goal.trim()).not.toBe("");
        expect(dept.lead.trim()).not.toBe("");
        expect(dept.starterWorkflow.steps.length).toBeGreaterThanOrEqual(2);
        for (const role of dept.roles) {
          expect(templateIdsSet.has(role.botTemplateId), `${pack.id}/${dept.name}/${role.role}: unknown template ${role.botTemplateId}`).toBe(true);
          expect(role.allowedTools.length).toBeGreaterThanOrEqual(1);
          expect(role.checklist.length).toBeGreaterThanOrEqual(1);
          expect(role.doneCriteria.length).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("adapts vocabulary and KPIs per field", () => {
    expect(fieldPack("clinic")?.vocabulary.customer).toBe("patient");
    expect(fieldPack("shop")?.vocabulary.customer).toBe("customer");
    expect(fieldPack("shop")?.vocabulary.unit).toBe("bill");
    expect(fieldPack("restaurant")?.vocabulary.unit).toBe("cover");
    expect(fieldPack("school")?.vocabulary.customer).toBe("student");
    expect(fieldPack("saas")?.kpis.some((kpi) => kpi.label === "MRR")).toBe(true);
    expect(fieldPack("shop")?.kpis.some((kpi) => kpi.label === "Today's sales (₹)")).toBe(true);
    expect(fieldPack("clinic")?.kpis.some((kpi) => kpi.label === "Appointments today")).toBe(true);
    expect(fieldPack("restaurant")?.watchlist.some((item) => item.includes("Food cost"))).toBe(true);
    expect(fieldPack("shop")?.watchlist.some((item) => item.includes("GST"))).toBe(true);
  });
});
