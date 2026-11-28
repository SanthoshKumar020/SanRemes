---
name: video-catalog
description: "A curated reference list of video-making repos and skills: look up which tool fits before picking one. Use when the person asks which video tool to use, or wants the list of video repos and skills."
---

# Video Catalog

A reference list, not a runtime feature. Nothing here runs, renders or downloads. When the
person asks which video tool fits a job, look the job up in `catalog.md`, compare the
candidates, and recommend one — then use that tool's own skill to do the work.

Source: curated from Awesome Claude Video Skills
(https://github.com/zhuyansen/awesome-claude-video-skills), whose own license is undeclared
(GitHub reports it as NOASSERTION). This list re-states facts about public repos — names,
links and license status — and copies no text from that project.

## When to use this skill

- The person asks "which video tool should I use for this?" or "what video skills exist?"
- A job does not fit any SanRemes video skill, and the right next step is to find the tool
  that does fit it.
- The person wants to compare two video tools before choosing.

Do not use it to do the work itself. Once a tool is picked, switch to that tool's skill:
`video-shorts`, `ffmpeg`, `motion-graphics`, `threejs`, `ghost-editor` or `reel-style`.

## How to recommend

1. **Name the job first.** Cutting footage, rendering motion graphics, a 3D scene, a
   talking-head edit and a style clone are different jobs with different tools.
2. **Read the catalog entry.** Check what the tool actually does, what it needs, and its
   license status — especially whether a license is declared at all. A tool with no
   license declared cannot have its text reused; only its capability can be described.
3. **Recommend one tool, with the reason.** One sentence for why it fits, one for what it
   needs (keys, installs, machine), and one for what it cannot do.
4. **Check the license before reusing anything.** MIT, Unlicense and Apache-2.0 tools can
   have their work adapted with attribution kept. A tool with no declared license gets an
   original implementation, never a copy.

## Keeping the catalog honest

- Every entry names the repo, its URL and its license status as last checked. A license
  status marked "undeclared" means no license file was found in the repo at the time of
  checking — re-check before reusing its text.
- Star counts are a rough signal of adoption, not quality. A small tool that does exactly
  the job beats a large one that does not.
- If a repo's README no longer matches its catalog entry, say so and go by the README.
