import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  findTriggerOverlaps,
  SKILL_MD_MAX_LINES,
  validateInstalledSkills,
  validateSkillMd,
} from "./skill-validate.ts";

const skill = (description: string, extra = "") => `---
name: pdf
description: ${JSON.stringify(description)}
---
${extra}
# PDF documents
`;

const TRIGGER = "Build a real .pdf document from headings and tables. Use when the person asks for a PDF or a printable handout.";

describe("validateSkillMd", () => {
  it("passes a well-formed skill", () => {
    expect(validateSkillMd(skill(TRIGGER), "pdf")).toEqual([]);
  });

  it("fails when the frontmatter is missing", () => {
    expect(validateSkillMd("# No frontmatter\n")).toContainEqual(
      expect.objectContaining({ code: "missing-frontmatter" }),
    );
  });

  it("fails when the description is missing or too short to be a trigger", () => {
    expect(validateSkillMd(skill("Make PDFs."))).toContainEqual(
      expect.objectContaining({ code: "description-too-short" }),
    );
  });

  it("fails when the description never says when to use the skill", () => {
    expect(validateSkillMd(skill("Build a real .pdf document from headings, tables and lists for printing."))).toContainEqual(
      expect.objectContaining({ code: "description-no-trigger" }),
    );
  });

  it("fails when the folder does not match the frontmatter name", () => {
    expect(validateSkillMd(skill(TRIGGER), "word")).toContainEqual(
      expect.objectContaining({ code: "name-folder-mismatch" }),
    );
  });

  it(`fails when SKILL.md passes ${SKILL_MD_MAX_LINES} lines`, () => {
    const long = skill(TRIGGER, `${"Detail line.\n".repeat(SKILL_MD_MAX_LINES)}`);
    expect(validateSkillMd(long)).toContainEqual(expect.objectContaining({ code: "skill-too-long" }));
  });
});

describe("findTriggerOverlaps", () => {
  const pdf = { name: "pdf", description: TRIGGER };
  const word = {
    name: "word",
    description: "Build a real .docx document from headings and tables. Use when the person asks for a Word document or a .docx file to read and edit.",
  };

  it("does not flag the document skills, whose triggers name different formats", () => {
    expect(findTriggerOverlaps([pdf, word])).toEqual([]);
  });

  it("flags two skills triggering on the same words", () => {
    const copy = {
      name: "pdf-copy",
      description: "Build a real .pdf document from headings and tables. Use when the person asks for a PDF, a printable handout, or a fixed-layout document.",
    };
    const overlaps = findTriggerOverlaps([pdf, copy]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]).toMatchObject({ a: "pdf", b: "pdf-copy" });
    expect(overlaps[0]!.similarity).toBeGreaterThanOrEqual(0.5);
  });
});

describe("validateInstalledSkills", () => {
  it("passes the bundled document skills, the skill creator and the anthropics skills with no overlaps", () => {
    const names = ["pdf", "word", "excel", "powerpoint", "skill-creator", "mcp-builder", "webapp-testing", "frontend-design", "canvas-design", "theme-factory"];
    const skills = names.map((name) => ({
      name,
      raw: readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8"),
    }));
    expect(validateInstalledSkills(skills)).toEqual([]);
  });

  it("reports each installed skill by name", () => {
    expect(readdirSync(join(process.cwd(), "skills", "pdf"))).toContain("SKILL.md");
    const issues = validateInstalledSkills([{ name: "pdf", raw: skill("Make PDFs.") }]);
    expect(issues).toContainEqual(expect.objectContaining({ skill: "pdf", code: "description-too-short" }));
  });
});
