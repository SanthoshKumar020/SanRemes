# Skills

A skill is a folder the model loads only when a task matches it. SanRemes
follows the Agent Skills open standard (agentskills.io, Apache-2.0): one
folder per skill, `SKILL.md` at its root, YAML frontmatter with `name` +
`description`, optional `scripts/`, `references/`, `assets/`.

## How a skill loads

Three levels, implemented in `server/skill-progressive-load.ts`:

1. **Discovery** — at startup the loader scans `skills/` (bundled) and the
   user skills directory and reads frontmatter metadata only: name +
   description, about 100 tokens per skill. The body is never read here.
2. **Activation** — on a trigger match (a `manifest.json` trigger term,
   or an explicit `/name`), the SKILL.md body loads into context, under
   a token budget: 5,000 tokens per body, 20,000 per turn. A body is in
   context only when its trigger matched; everything else stays visible
   as the `<sanremes-skill-index>` catalogue so the model can call a
   skill by name mid-turn.
3. **On demand** — `scripts/`, `references/`, and `assets/` load only
   when the body points at them, one level deep.

The turn path uses `selectActivatedSkills` (same trigger and capability
routing as before, plus `/name` and the budget) and renders matched
bodies plus the index.

## House rules

- Frontmatter: spec fields only (`name`, `description`, `license`,
  `compatibility`, `metadata`, `allowed-tools`). SanRemes extras live
  in `manifest.json` (trigger terms, capabilities, version, enabled
  flag) or in the spec-legal `metadata:` map — never as Claude-Code-only
  frontmatter such as `disable-model-invocation` or `context: fork`,
  which the validator rejects.
- Description formula: `<capability>. Use when <specific triggers>.`
  150–500 characters, concrete nouns, one line.
- SKILL.md under 500 lines and under 5,000 tokens. Long detail goes in
  `references/`, deterministic work in `scripts/` (Python stdlib first;
  anything over ~5 lines of if/then logic must be a script, not prose),
  templates in `assets/`.
- Security, before any import path: the loader never executes `!` shell
  lines on load, and never runs a script at load time. The pre-install
  scan (`scanSkillText`) flags pipe-to-shell, split download-and-execute,
  silent POSTs, authority overrides, base64 blobs, and invisible
  characters; a flagged skill needs a human approval before it can run,
  and the approval card shows the skill's scripts in full. A skill's
  declared tools are checked against the host allow-list at activation.
- Private facts stay out: no credentials, salaries, addresses, or
  named-person blocklists in a shareable skill. A skill reads those
  from a named private file in the user skills directory and marks
  missing facts as gaps instead of inventing them.
- Name equals folder. Validate with `validateSkillMd` (and
  `skills-ref validate` for a spec check); test trigger and non-trigger
  phrasing per skill, following `skills/ship-review-skills.test.ts`.
