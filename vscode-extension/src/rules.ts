/** Workspace rules and skills, merged into one block for the system prompt.
 * Reads come through injected functions so tests use temp dirs and the host
 * supplies real file reads. Precedence: workspace rules beat AGENTS.md,
 * which beats skills — the block says so at the top. */

export type RuleSourceKind = "workspace-rules" | "agents-md" | "skill";

export interface RuleSource {
  kind: RuleSourceKind;
  path: string;
  name?: string;
  content: string;
}

export interface RulesBundle {
  sources: RuleSource[];
  /** The block to append to the system prompt; empty when nothing was found. */
  block: string;
}

export interface RulesFileAccess {
  readFile: (absolutePath: string) => string | null;
  /** Names inside a directory, files and folders alike. */
  listDir: (absolutePath: string) => string[];
  /** True when the path is a directory. */
  isDir?: (absolutePath: string) => boolean;
}

export const RULES_DIR = ".sanremes/rules";
export const AGENTS_FILE = "AGENTS.md";
export const SKILLS_DIR = ".claude/skills";

/** Frontmatter of a SKILL.md: the name and one-line description between the
 * leading --- lines. Anything else in the block is ignored. */
export function parseSkillFrontmatter(text: string): { name?: string; description?: string } {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const out: { name?: string; description?: string } = {};
  for (const line of match[1].split("\n")) {
    const field = line.match(/^(name|description):\s*(.+)$/);
    if (field?.[1] === "name") out.name = field[2].trim();
    if (field?.[1] === "description") out.description = field[2].trim();
  }
  return out;
}

function joinPath(folder: string, name: string): string {
  return `${folder.replace(/\/+$/, "")}/${name}`;
}

export function loadRules(folders: string[], access: RulesFileAccess): RulesBundle {
  const sources: RuleSource[] = [];
  const isDir = access.isDir ?? (() => false);
  for (const folder of folders) {
    const rulesDir = joinPath(folder, RULES_DIR);
    for (const name of access.listDir(rulesDir).sort()) {
      const absolute = joinPath(rulesDir, name);
      if (isDir(absolute)) continue;
      const content = access.readFile(absolute);
      if (content !== null && content.trim()) {
        sources.push({ kind: "workspace-rules", path: `${RULES_DIR}/${name}`, content: content.trim() });
      }
    }
    const agents = access.readFile(joinPath(folder, AGENTS_FILE));
    if (agents !== null && agents.trim()) {
      sources.push({ kind: "agents-md", path: AGENTS_FILE, content: agents.trim() });
    }
    const skillsDir = joinPath(folder, SKILLS_DIR);
    for (const name of access.listDir(skillsDir).sort()) {
      const skillFile = joinPath(joinPath(skillsDir, name), "SKILL.md");
      const content = access.readFile(skillFile);
      if (content !== null && content.trim()) {
        const frontmatter = parseSkillFrontmatter(content);
        sources.push({ kind: "skill", path: `${SKILLS_DIR}/${name}/SKILL.md`, name: frontmatter.name ?? name, content: content.trim() });
      }
    }
  }
  if (sources.length === 0) return { sources, block: "" };
  const order: Record<RuleSourceKind, number> = { "workspace-rules": 0, "agents-md": 1, skill: 2 };
  const sorted = [...sources].sort((a, b) => order[a.kind] - order[b.kind] || a.path.localeCompare(b.path));
  const lines = ["[Workspace rules — precedence: .sanremes/rules/* over AGENTS.md over skills.]"];
  for (const source of sorted) {
    const label = source.kind === "skill" ? `Skill ${source.name ?? source.path}` : source.path;
    lines.push(`--- ${label} ---`);
    lines.push(source.content);
  }
  return { sources: sorted, block: lines.join("\n") };
}
