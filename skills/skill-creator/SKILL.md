---
name: skill-creator
description: "Help the person turn a repeated job into a reusable skill for the System gallery: write the SKILL.md, its references, scripts and assets, then validate it. Use when the person asks to make a skill, turn a workflow into a System, or fix a skill that fails validation."
tools: filegen_extract_text
cost-tier: free
---

# Skill creator

A skill is a folder the model loads only when a task matches it. It teaches the model a job it
cannot do from its general instructions alone: a repeatable workflow, a format with strict rules,
or a tool with sharp edges. Build one when the person does the same job more than twice, or when
they ask for a System that behaves the same way every time.

Do not build a skill for a one-off question, for knowledge the model already has, or for a job
that is one short instruction. A skill that says what the model already knows costs context on
every task it triggers on.

## Folder layout

One folder per skill, named exactly like the skill, with `SKILL.md` at its root:

```text
skills/my-skill/
  SKILL.md            # instructions + frontmatter; under 500 lines
  manifest.json       # id, name, version, trigger terms
  references/         # detail the model reads only when the task needs it
  scripts/            # runnable work: deterministic operations live here
  assets/             # templates and examples the skill fills in
```

A new bundled skill is picked up by `loadBundledSkills` from its folder alone: a `manifest.json`
whose `id` matches the folder, and a `SKILL.md` with valid frontmatter. Nothing else registers it.

## Frontmatter

Only two fields are required. Everything else is optional, and a skill written for another host
loads without them.

```yaml
---
name: my-skill
description: What the skill does, and when to use it, in the third person.
---
```

- `name`: lowercase, hyphens for spaces, 1–64 characters, equal to the folder name.
- `description`: the trigger. It must say what the skill does **and when to use it** — a
  "when …" clause, specific enough that the model can tell this skill from the others. Name the
  formats, tools or situations, never just "helps with documents". Third person, at least 40
  characters. `references/authoring-guide.md`, beside this guide, has examples of triggers that
  are too vague and ones that work.

SanRemes-only fields, all optional:

- `tools`: the model tools the skill needs, comma-separated slugs, for example `filegen_pdf`.
- `permissions`: the permissions it needs, comma-separated slugs, for example `read-files`.
- `cost-tier`: `free`, `low`, `medium` or `high`.

## Writing the body

- Say what the skill does first, then when to use it and when not to. The "do not use it for"
  lines matter as much as the trigger: they stop the model picking this skill for a neighbour's job.
- Put the deterministic work in `scripts/`, not in prose. A script that reads, converts or checks a
  file is exact every time; a paragraph asking the model to do the same work is exact never. Prose
  instructs; scripts execute. The document skills are the pattern: their `server/filegen` code does
  the format work, and their SKILL.md files only say which tool to call.
- Keep `SKILL.md` under 500 lines. Anything the model needs only sometimes goes in `references/`
  and is named there ("Read `references/formats.md` before …"). Templates go in `assets/`.
- Never promise what the skill cannot do. List the limits plainly, in the skill, before the person
  finds them by trying.
- Write the way the skill will be used: short sentences, one idea per bullet, examples the person
  can copy. No preamble about what a skill is.

## Validating

Check the skill before it ships, with the validator in `shared/skill-validate.ts`:

- `validateSkillMd(text, folderName)` — frontmatter present, name valid and matching the folder,
  description present, specific and carrying a "when" clause, SKILL.md under the line limit.
- `findTriggerOverlaps(skills)` — no two installed skills trigger on the same words. When it
  flags a pair, narrow one description's "when" clause until the model can tell them apart; do
  not widen both.
- `validateInstalledSkills(skills)` — the whole installed set at once, each skill by name.

A skill that fails validation does not ship. Fix the text; do not loosen the validator.

## Testing

A skill ships with a test that proves it works, in its own folder:

- The manifest is valid and its `id` matches the folder (`parseSkillManifest`).
- The skill is discovered by `loadBundledSkills` and its instructions contain the frontmatter name.
- Every deterministic operation the skill promises has a round-trip test: build a file, read it
  back, check the content is really there. The document skills' `generate-sample.ts` files are
  the pattern — a sample the test builds and verifies end to end.
- The skill passes `validateInstalledSkills` together with the installed set, with no overlaps.

## When the input is invalid

If the person describes a skill with no clear trigger ("help with stuff"), ask what task it is
for and when they would reach for it, before writing anything. If two of their skills would
trigger on the same words, say so and ask which one owns the trigger. Never write a skill that
overlaps an installed one and leave the choice to the model.
