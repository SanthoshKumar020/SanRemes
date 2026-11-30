# Authoring guide — detail for the skill creator

Read this when writing or fixing a skill. The SKILL.md beside it is the short version; this
file holds the rules and the examples.

## The description is the trigger

The model decides which skill to load from the frontmatter `description` alone. It must carry
both halves: what the skill does, and when to use it. The validator requires at least 40
characters and a "when" clause; the examples below show why the length rule alone is not
enough.

Too vague — the model cannot tell this skill from any other document skill:

```yaml
description: Helps with documents and files.
```

Still too vague — it says what, but never when:

```yaml
description: Builds a real .pdf document from headings, paragraphs, bullet lists and tables.
```

Works — format, job, and the moment to reach for it:

```yaml
description: "Build a real .pdf document from headings, paragraphs, bullet lists and tables, paginated on A4 with page numbers. Use when the person asks for a PDF, a printable handout, or a fixed-layout document."
```

Name the formats, file extensions, tools or situations in the trigger. "A Word document" is a
trigger; "a document" is not. Third person throughout: "Use when the person asks for …", never
"Use when you ask for …".

## Overlap

Two skills overlap when their trigger clauses share at least half their significant words
(`findTriggerOverlaps`, threshold 0.5). Words every description repeats — "the person asks
for", "a file", "a document" — do not count. When a pair is flagged, narrow one description:
name the format or the situation the other one does not cover. Do not add the same words to
both descriptions to "help" the model choose; that is what caused the flag.

## Progressive disclosure

`SKILL.md` is what the model always reads: under 500 lines, the job, the triggers, the entry
points, the limits. Everything else loads only when the task needs it:

- `references/` — detail: format rules, edge cases, worked examples. Name the file from
  SKILL.md at the point the model needs it ("Read `references/formats.md` before …").
- `scripts/` — runnable work. A script is the only place deterministic work happens: reading
  a file format, converting it, checking it. If the same operation can be done by a script and
  by a paragraph, the script wins.
- `assets/` — templates and examples the skill fills in, such as the SKILL.md template in
  `assets/skill-template.md`.

A skill that is SKILL.md alone is fine when the job is small. Do not invent reference files
to look complete.

## Frontmatter reference

Required:

| Field         | Rule                                                        |
| ------------- | ----------------------------------------------------------- |
| `name`        | Lowercase, hyphens for spaces, 1–64 characters, equals the folder name. |
| `description` | What the skill does and when to use it; third person; at least 40 characters; carries a "when" clause. |

Optional, SanRemes-only — a skill written for another host loads without them, and a value
in the wrong shape is dropped rather than rejecting the skill:

| Field         | Rule                                                        |
| ------------- | ----------------------------------------------------------- |
| `tools`       | Comma-separated model tool slugs, for example `filegen_pdf, filegen_extract_text`. |
| `permissions` | Comma-separated permission slugs, for example `read-files, write-files`. |
| `cost-tier`   | One of `free`, `low`, `medium`, `high`.                    |
| `license`     | The skill's licence, when it has one.                       |
| `tags`        | Comma-separated browsing tags, at most 8.                   |

Unknown frontmatter keys are ignored, so a skill carrying another host's fields still loads.

## Checklist before a skill ships

1. Folder name equals the frontmatter `name`.
2. `validateSkillMd` passes: frontmatter present, description specific with a "when" clause,
   SKILL.md under 500 lines.
3. `findTriggerOverlaps` finds no overlap with the installed set.
4. `manifest.json` is valid and its `id` matches the folder; `triggerTerms` is non-empty.
5. Every deterministic operation has a round-trip test that builds a file and reads it back.
6. The limits are written in the skill, plainly, before the person meets them.
