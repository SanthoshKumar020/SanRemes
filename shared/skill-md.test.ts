import { describe, expect, it } from "vitest";

import { parseSkillMd } from "./skill-md.ts";

const VALID = `---
name: pdf
description: "Build a real .pdf document from headings and tables. Use when the person asks for a PDF or a printable handout."
---

# PDF documents
`;

describe("parseSkillMd loader", () => {
  it("loads a valid skill with name and description", () => {
    const parsed = parseSkillMd(VALID);
    expect(parsed).toMatchObject({ name: "pdf", description: expect.stringContaining("printable handout") });
    if ("error" in parsed) throw new Error("unreachable");
    expect(parsed.body).toContain("# PDF documents");
  });

  it("rejects a skill with no frontmatter", () => {
    expect(parseSkillMd("# No frontmatter here\n")).toMatchObject({ error: expect.stringContaining("no YAML frontmatter") });
  });

  it("rejects malformed frontmatter: a bad name and a missing description", () => {
    expect(parseSkillMd(`---\nname: Not A Name\ndescription: x\n---\n`)).toMatchObject({ error: expect.stringContaining("not a valid skill name") });
    expect(parseSkillMd(`---\nname: pdf\n---\n`)).toMatchObject({ error: expect.stringContaining("description is required") });
  });

  it("reads the optional SanRemes frontmatter fields", () => {
    const parsed = parseSkillMd(`---
name: pdf
description: "Build a real .pdf document from headings and tables. Use when the person asks for a PDF or a printable handout."
tools: filegen_pdf, filegen_extract_text
permissions: read-files, write-files
cost-tier: free
---

# PDF documents
`);
    expect(parsed).toMatchObject({
      tools: ["filegen_pdf", "filegen_extract_text"],
      permissions: ["read-files", "write-files"],
      costTier: "free",
    });
  });

  it("drops optional fields in the wrong shape instead of rejecting the skill", () => {
    const parsed = parseSkillMd(`---
name: pdf
description: "Build a real .pdf document from headings and tables. Use when the person asks for a PDF or a printable handout."
tools: "not a list, just prose with spaces"
cost-tier: expensive
---

# PDF documents
`);
    expect(parsed).not.toHaveProperty("error");
    if ("error" in parsed) throw new Error("unreachable");
    expect(parsed.tools).toBeUndefined();
    expect(parsed.costTier).toBeUndefined();
  });

  it("ignores unknown frontmatter keys", () => {
    const parsed = parseSkillMd(`---
name: pdf
description: "Build a real .pdf document from headings and tables. Use when the person asks for a PDF or a printable handout."
future-field: something another host understands
---

# PDF documents
`);
    expect(parsed).toMatchObject({ name: "pdf" });
  });
});
