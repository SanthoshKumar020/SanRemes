import { describe, expect, it } from "vitest";
import { SKILLS_2027, buildSkillPrompt, routeSkill } from "./skills-2027";

describe("skills 2027", () => {
  it("has exactly 30 unique skills", () => {
    expect(SKILLS_2027).toHaveLength(30);
    expect(new Set(SKILLS_2027.map((s) => s.id)).size).toBe(30);
  });
  it("routes goals to the right skill", () => {
    expect(routeSkill("technical SEO audit").id).toBe("seo-pack");
    expect(routeSkill("tailor my resume").id).toBe("job-search");
    expect(routeSkill("make a reel video").id).toBe("video-montage");
    expect(routeSkill("something else").id).toBe("superpowers");
  });
  it("every skill carries the approval guardrail", () => {
    for (const s of SKILLS_2027) {
      expect(s.guardrails.join(" ")).toContain("human approval");
    }
  });
  it("builds a prompt with guardrails", () => {
    const p = buildSkillPrompt(routeSkill("marketing leads"), "get clinic leads");
    expect(p).toContain("Marketing Skills");
    expect(p).toContain("human approves");
  });
});
