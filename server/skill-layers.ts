// skill-layers: writable skill derivatives over the source skill
// library, with three-way review of source updates. A derivative never
// overwrites its source: it lives beside it, in the data dir, with a
// snapshot of the source it was made from. When the source updates, the
// review shows three texts — source-old, source-new, derivative — and
// the person accepts, merges, or keeps the derivative. A merge is never
// computed here: the merged text is supplied by the caller. The source
// library is read from the skills dir (SANREMES_SKILLS_DIR, else
// <cwd>/skills), the same root server/skill-library.ts loads from.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const SKILL_DERIVATIVES_DIR = "skill-derivatives";

export interface SkillDerivative {
  name: string;
  sourceSnapshot: string;
  sourceHash: string;
  derivative: string;
  createdAt: number;
  updatedAt: number;
}

export interface SkillUpdate {
  name: string;
  changed: boolean;
}

export interface ThreeWay {
  name: string;
  sourceOld: string;
  sourceNew: string | null;
  derivative: string;
}

export interface SkillLayersOptions {
  listSources?: () => string[];
  readSource?: (name: string) => string | null;
  dataDir?: string;
  now?: () => number;
}

function defaultSkillsRoot(): string {
  return process.env.SANREMES_SKILLS_DIR ?? join(process.cwd(), "skills");
}

function defaultListSources(): string[] {
  const root = defaultSkillsRoot();
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(root, name, "SKILL.md")))
    .sort();
}

function defaultReadSource(name: string): string | null {
  const path = join(defaultSkillsRoot(), name, "SKILL.md");
  if (!existsSync(path)) return null;
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

export function skillDerivativeHash(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function isSafeName(name: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,127}$/.test(name);
}

export function createSkillLayers(options: SkillLayersOptions = {}): {
  sources(): string[];
  createDerivative(name: string, content: string): { derivative: SkillDerivative } | { error: string };
  updateDerivative(name: string, content: string): { derivative: SkillDerivative } | { error: string };
  removeDerivative(name: string): boolean;
  getDerivative(name: string): SkillDerivative | null;
  listDerivatives(): SkillDerivative[];
  checkUpdates(): SkillUpdate[];
  threeWay(name: string): { threeWay: ThreeWay } | { error: string };
  resolve(name: string, decision: "accept" | "merge" | "keep", merged?: string): { derivative: SkillDerivative } | { error: string };
} {
  const dataDir = options.dataDir ?? DATA_DIR;
  const now = options.now ?? Date.now;
  const listSources = options.listSources ?? defaultListSources;
  const readSource = options.readSource ?? defaultReadSource;
  const dir = join(dataDir, SKILL_DERIVATIVES_DIR);

  function derivativePath(name: string): string {
    return join(dir, `${name}.json`);
  }

  function readDerivative(name: string): SkillDerivative | null {
    const path = derivativePath(name);
    if (!existsSync(path)) return null;
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
      if (!parsed || typeof parsed !== "object") return null;
      return parsed as SkillDerivative;
    } catch {
      return null;
    }
  }

  function writeDerivative(record: SkillDerivative): void {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileAtomic(derivativePath(record.name), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }

  return {
    sources() {
      return listSources();
    },

    createDerivative(name, content) {
      if (!isSafeName(name)) return { error: `Bad skill name ${name}.` };
      if (!content.trim()) return { error: "A derivative needs content." };
      if (readDerivative(name)) return { error: `A derivative of ${name} already exists; update it instead.` };
      const source = readSource(name);
      if (source === null) return { error: `I do not know a source skill called ${name}.` };
      const record: SkillDerivative = {
        name,
        sourceSnapshot: source,
        sourceHash: skillDerivativeHash(source),
        derivative: content,
        createdAt: now(),
        updatedAt: now(),
      };
      writeDerivative(record);
      return { derivative: record };
    },

    updateDerivative(name, content) {
      if (!content.trim()) return { error: "A derivative needs content." };
      const record = readDerivative(name);
      if (!record) return { error: `No derivative of ${name} exists yet.` };
      const updated: SkillDerivative = { ...record, derivative: content, updatedAt: now() };
      writeDerivative(updated);
      return { derivative: updated };
    },

    removeDerivative(name) {
      const path = derivativePath(name);
      if (!existsSync(path)) return false;
      rmSync(path);
      return true;
    },

    getDerivative(name) {
      return readDerivative(name);
    },

    listDerivatives() {
      if (!existsSync(dir)) return [];
      return readdirSync(dir)
        .filter((file) => file.endsWith(".json"))
        .map((file) => readDerivative(file.slice(0, -".json".length)))
        .filter((record): record is SkillDerivative => record !== null)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    checkUpdates() {
      return this.listDerivatives().map((record) => {
        const current = readSource(record.name);
        return { name: record.name, changed: current !== null && skillDerivativeHash(current) !== record.sourceHash };
      });
    },

    threeWay(name) {
      const record = readDerivative(name);
      if (!record) return { error: `No derivative of ${name} exists yet.` };
      return { threeWay: { name, sourceOld: record.sourceSnapshot, sourceNew: readSource(name), derivative: record.derivative } };
    },

    resolve(name, decision, merged) {
      const record = readDerivative(name);
      if (!record) return { error: `No derivative of ${name} exists yet.` };
      if (decision === "keep") return { derivative: record };
      const current = readSource(name);
      if (current === null) return { error: `The source skill ${name} is gone; there is nothing to accept or merge against.` };
      if (decision === "accept") {
        const updated: SkillDerivative = { ...record, sourceSnapshot: current, sourceHash: skillDerivativeHash(current), updatedAt: now() };
        writeDerivative(updated);
        return { derivative: updated };
      }
      if (!merged || !merged.trim()) return { error: "Merging needs the merged text supplied — it is never computed here." };
      const updated: SkillDerivative = { ...record, derivative: merged, sourceSnapshot: current, sourceHash: skillDerivativeHash(current), updatedAt: now() };
      writeDerivative(updated);
      return { derivative: updated };
    },
  };
}
