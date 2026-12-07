import { describe, expect, it } from "vitest";

import {
  CORE_SKILLS,
  estimateTokens,
  leanLoadSkills,
  measureLeanLoad,
  renderLeanSkillInstructions,
  withinBudget,
  type LeanSkillEntry,
} from "./skill-lean-load.ts";
import { renderSkillInstructions, type BundledSkill } from "./skill-library.ts";

function skill(id: string, description: string, body: string): BundledSkill {
  return {
    manifest: {
      id,
      name: id,
      version: "1.0.0",
      description,
      defaultEnabled: true,
      triggerTerms: [id],
      requiredCapabilities: [],
    },
    instructions: `---\nname: ${id}\ndescription: ${description}\n---\n\n${body}`,
    directory: `/skills/${id}`,
  };
}

const officeHours = skill("office-hours", "Validate a raw idea.", "Six forcing questions, one at a time.");
const planReview = skill("plan-review", "Review a written plan.", "A three-person panel verdict.");
const shipReview = skill("ship-review", "Review a change before merge.", "Reads the code it touches.");
const financeBudget = skill("finance-budget", "Track a budget.", "Every line of spending, reconciled.");
const excel = skill("excel", "Work a spreadsheet.", "Rows, columns, and formulas.");

describe("leanLoadSkills", () => {
  it("names exactly the three pack skills as the core set", () => {
    expect([...CORE_SKILLS]).toEqual(["office-hours", "plan-review", "ship-review"]);
  });

  it("loads core skills in full even when nothing selected them", () => {
    const entries = leanLoadSkills([officeHours, planReview, shipReview, financeBudget], []);
    for (const entry of entries.slice(0, 3)) {
      expect(entry.core).toBe(true);
      expect(entry.selected).toBe(false);
      expect(entry.fullText).not.toBeNull();
    }
    expect(entries[0].fullText).toContain("Six forcing questions");
    expect(entries[1].fullText).toContain("three-person panel");
    expect(entries[2].fullText).toContain("Reads the code");
  });

  it("loads a trigger-selected non-core skill in full", () => {
    const entries = leanLoadSkills([officeHours, financeBudget, excel], [financeBudget]);
    const budget = entries.find((entry) => entry.id === "finance-budget")!;
    expect(budget.core).toBe(false);
    expect(budget.selected).toBe(true);
    expect(budget.fullText).toContain("Every line of spending");
  });

  it("loads a non-core, unselected skill as frontmatter only", () => {
    const entries = leanLoadSkills([officeHours, financeBudget, excel], [financeBudget]);
    const sheet = entries.find((entry) => entry.id === "excel")!;
    expect(sheet.fullText).toBeNull();
    expect(sheet.name).toBe("excel");
    expect(sheet.description).toBe("Work a spreadsheet.");
  });

  it("falls back to the manifest when the frontmatter cannot be read", () => {
    const broken: BundledSkill = {
      manifest: {
        id: "broken",
        name: "Broken",
        version: "1.0.0",
        description: "Manifest description.",
        defaultEnabled: true,
        triggerTerms: ["broken"],
        requiredCapabilities: [],
      },
      instructions: "no frontmatter here",
      directory: "/skills/broken",
    };
    const [entry] = leanLoadSkills([broken], []);
    expect(entry.name).toBe("Broken");
    expect(entry.description).toBe("Manifest description.");
    expect(entry.fullText).toBeNull();
  });
});

describe("renderLeanSkillInstructions", () => {
  it("renders full-text entries exactly as the existing renderer does", () => {
    const entries = leanLoadSkills([officeHours, financeBudget], [financeBudget]);
    expect(renderLeanSkillInstructions(entries)).toBe(renderSkillInstructions([officeHours, financeBudget]));
  });

  it("renders full-text entries with their root when asked", () => {
    const entries = leanLoadSkills([officeHours, financeBudget], []);
    expect(renderLeanSkillInstructions(entries, { includeRoot: true })).toBe(
      renderSkillInstructions([officeHours], { includeRoot: true }) +
        `\n\n<sanremes-skill-index>\n- finance-budget: Track a budget.\n</sanremes-skill-index>`,
    );
  });

  it("lists frontmatter-only skills in the index without their body text", () => {
    const entries = leanLoadSkills([officeHours, financeBudget, excel], []);
    const rendered = renderLeanSkillInstructions(entries);
    expect(rendered).toContain("<sanremes-skill-index>");
    expect(rendered).toContain("- finance-budget: Track a budget.");
    expect(rendered).toContain("- excel: Work a spreadsheet.");
    expect(rendered).not.toContain("Every line of spending");
    expect(rendered).not.toContain("Rows, columns, and formulas.");
  });

  it("renders nothing when there are no skills", () => {
    expect(renderLeanSkillInstructions([])).toBe("");
    expect(renderLeanSkillInstructions(leanLoadSkills([], []))).toBe("");
  });

  it("omits the index when every skill is full text", () => {
    const entries: LeanSkillEntry[] = leanLoadSkills([officeHours], []);
    expect(renderLeanSkillInstructions(entries)).not.toContain("sanremes-skill-index");
  });
});

describe("estimateTokens", () => {
  it("estimates chars/4, the skill bench's estimator", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcde")).toBe(2);
    expect(estimateTokens("x".repeat(1000))).toBe(250);
  });
});

describe("measureLeanLoad", () => {
  it("reports the saving against all-full and the cost against matched-only", () => {
    const skills = [officeHours, planReview, shipReview, financeBudget, excel];
    const measurement = measureLeanLoad(skills, [financeBudget]);
    expect(measurement.allFullTokens).toBeGreaterThan(measurement.leanTokens);
    expect(measurement.savedVsAllFull).toBe(measurement.allFullTokens - measurement.leanTokens);
    expect(measurement.savedVsAllFullPct).toBeGreaterThan(0);
    expect(measurement.savedVsAllFullPct).toBeLessThanOrEqual(1);
    expect(measurement.matchedOnlyTokens).toBe(estimateTokens(renderSkillInstructions([financeBudget])));
    expect(measurement.leanTokens).toBe(
      estimateTokens(renderLeanSkillInstructions(leanLoadSkills(skills, [financeBudget]))),
    );
    expect(measurement.addedVsMatchedOnly).toBe(measurement.leanTokens - measurement.matchedOnlyTokens);
  });

  it("costs nothing extra when the core set is the whole catalogue", () => {
    const skills = [officeHours, planReview, shipReview];
    const measurement = measureLeanLoad(skills, []);
    expect(measurement.leanTokens).toBe(measurement.allFullTokens);
    expect(measurement.savedVsAllFull).toBe(0);
  });
});

describe("withinBudget", () => {
  it("answers the caller's budget", () => {
    expect(withinBudget(4000, 4000)).toBe(true);
    expect(withinBudget(4001, 4000)).toBe(false);
  });
});
