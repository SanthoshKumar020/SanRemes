export interface Skill {
  name: string; goal: string; requires: string[]; steps: string[]; params: Record<string, string>;
  verify: string[]; provenance: Array<{ url: string; learnedAt: string; note?: string }>;
  version: number; runs: number; passes: number; lastFailure?: string;
}
export class SkillLibrary {
  private skills = new Map<string, Skill>();
  add(skill: Omit<Skill, "version" | "runs" | "passes"> & Partial<Pick<Skill, "version" | "runs" | "passes">>): Skill {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(skill.name)) throw new Error("skill name must be lowercase-hyphenated");
    if (!skill.steps.length || !skill.verify.length) throw new Error("skill needs steps and a verifier");
    const prev = this.skills.get(skill.name);
    const stored: Skill = { version: (prev?.version ?? 0) + 1, runs: prev?.runs ?? 0, passes: prev?.passes ?? 0, ...skill };
    this.skills.set(skill.name, stored);
    return stored;
  }
  get(name: string): Skill | undefined { return this.skills.get(name); }
  list(): Skill[] { return [...this.skills.values()]; }
  recordRun(name: string, passed: boolean, failure?: string): Skill {
    const s = this.skills.get(name); if (!s) throw new Error(`unknown skill ${name}`);
    s.runs += 1; if (passed) s.passes += 1; else s.lastFailure = failure;
    return s;
  }
  successRate(name: string): number | null { const s = this.skills.get(name); return !s || s.runs === 0 ? null : s.passes / s.runs; }
  search(query: string): Skill[] {
    const words = query.toLowerCase().split(/\W+/).filter(Boolean);
    return [...this.skills.values()]
      .map((s) => ({ s, score: words.filter((w) => `${s.name} ${s.goal} ${s.steps.join(" ")}`.toLowerCase().includes(w)).length }))
      .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.s);
  }
  toJSON(): string { return JSON.stringify([...this.skills.values()]); }
  static fromJSON(json: string): SkillLibrary {
    const lib = new SkillLibrary();
    for (const s of JSON.parse(json) as Skill[]) lib.skills.set(s.name, s);
    return lib;
  }
}
