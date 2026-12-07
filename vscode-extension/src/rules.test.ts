import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import test from "node:test";
import { loadRules, parseSkillFrontmatter } from "./rules";

test("parseSkillFrontmatter reads name and description only", () => {
  assert.deepEqual(parseSkillFrontmatter("---\nname: review\ndescription: Review code.\n---\nBody"), {
    name: "review",
    description: "Review code.",
  });
  assert.deepEqual(parseSkillFrontmatter("No frontmatter here."), {});
});

function tempWorkspace(): { root: string; readFile: (p: string) => string | null; listDir: (p: string) => string[]; isDir: (p: string) => boolean } {
  const root = mkdtempSync(path.join(tmpdir(), "sanremes-rules-"));
  return {
    root,
    readFile: (p: string) => {
      try {
        return readFileSync(p, "utf8");
      } catch {
        return null;
      }
    },
    listDir: (p: string) => {
      try {
        return readdirSync(p);
      } catch {
        return [];
      }
    },
    isDir: (p: string) => {
      try {
        return existsSync(p) && statSync(p).isDirectory();
      } catch {
        return false;
      }
    },
  };
}

test("loadRules merges workspace rules, AGENTS.md and skills in precedence order", () => {
  const ws = tempWorkspace();
  mkdirSync(path.join(ws.root, ".sanremes", "rules"), { recursive: true });
  mkdirSync(path.join(ws.root, ".claude", "skills", "review"), { recursive: true });
  writeFileSync(path.join(ws.root, ".sanremes", "rules", "style.md"), "Use tabs.");
  writeFileSync(path.join(ws.root, "AGENTS.md"), "Be concise.");
  writeFileSync(
    path.join(ws.root, ".claude", "skills", "review", "SKILL.md"),
    "---\nname: review\ndescription: Review code.\n---\nCheck the tests.",
  );
  const bundle = loadRules([ws.root], ws);
  assert.deepEqual(
    bundle.sources.map((source) => source.kind),
    ["workspace-rules", "agents-md", "skill"],
  );
  assert.match(bundle.block, /precedence: \.sanremes\/rules\/\* over AGENTS\.md over skills/);
  assert.ok(bundle.block.indexOf("Use tabs.") < bundle.block.indexOf("Be concise."));
  assert.ok(bundle.block.indexOf("Be concise.") < bundle.block.indexOf("Check the tests."));
  assert.match(bundle.block, /Skill review/);
});

test("loadRules returns an empty block when the workspace has no rules", () => {
  const ws = tempWorkspace();
  const bundle = loadRules([ws.root], ws);
  assert.deepEqual(bundle.sources, []);
  assert.equal(bundle.block, "");
});

test("loadRules skips subdirectories inside the rules folder", () => {
  const ws = tempWorkspace();
  mkdirSync(path.join(ws.root, ".sanremes", "rules", "nested"), { recursive: true });
  writeFileSync(path.join(ws.root, ".sanremes", "rules", "a.md"), "Rule A.");
  const bundle = loadRules([ws.root], ws);
  assert.equal(bundle.sources.length, 1);
  assert.equal(bundle.sources[0].path, ".sanremes/rules/a.md");
});
