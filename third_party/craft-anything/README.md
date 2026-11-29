# Craft Anything (storytold/craft-anything) — attribution

Source: https://github.com/storytold/craft-anything — **MIT OR Apache-2.0**
(dual licence), Copyright (c) 2026 ArtCraft Team and the Craft Anything
contributors. Version studied: **0.6.1**, `main`, cloned read-only at depth 1
on 2026-11-29 (last push 2026-11-29T08:51:37Z). **45,366 stars**, verified
against the GitHub API on 2026-11-29. The full licence texts live upstream
(`LICENSE-MIT`, `LICENSE-APACHE`); **no Craft Anything code is copied into
this repo** — the binary is an external program the person installs, so no
licence choice is forced on SanRemes. Upstream's own rule agrees: programs
only run as separate processes may have any licence
(`docs/licences.md`).

## What it is

A pure-Rust reverse-engineering engine with a desktop app, a CLI and an MCP
server, all driven by one engine. Every tool is a CLI subcommand and an MCP
tool: `craft-anything-cli commands` lists them all, `craft-anything-cli mcp`
serves them over stdio, `craft-anything-cli rebuild <target> "<request>"`
runs the whole workflow headless. Upstream claims **320 tools** (300 in the
engine, the rest from the AI and setup layers); `docs/tools.md` in the
checkout lists **310 engine tools** in 17 toolsets — the two counts disagree
by ten, and neither was counted here.

## What was studied

- The **Study → Build → Check → Ready** workflow: Study inspects the
  original (pages at every width, code, files, how it runs); Build has a
  coding agent build a new project; Check compares the build with the
  original and lists what does not match yet; Ready opens, plays or
  previews the result, or takes a change request and refines it.
  Refinement rounds default to 2 (`--rounds`, `rebuild`); each round fixes
  what the last check found, and a comparison another builder turn cannot
  resolve is kept unverified and never retried.
- The **Check loop**: website checks at three screen widths
  (`web_site_capture`, `web_page_screenshot_take`, `web_snapshots_compare`,
  `web_pixels_compare`, `app_rebuild_claim_check`, `app_coverage_evaluate`,
  `app_ledger_build`); each check round is recorded under the project's
  `checks/` folder beside `craft.json`, `capture/`, `app/`,
  `investigation.cany/` and `inbox/`.
- The **MCP server surface**: `craft-anything-cli mcp [--all-tools]
  [--restricted] [--allow-web] [--allow-capture] [--inbox <dir>]
  [--target <json>]`, plus the global `--deep` / `--clean-room` and
  `--allow-run` switches. Restricted mode turns off machine-acting tools
  and leaves web and capture tools off by default.
- **Clean room (the default)**: nothing inside the original is read — no
  code, files or page source. Only what a visitor can see: screenshots,
  visible text, measured layout, colours, fonts, spacing, opened menus.
  Tools that would look inside are refused until Deep mode is turned on
  (`settings_set deep_mode true`, or `--deep` for one run).
- **Responsible use** (upstream README, in full): "Use Craft Anything on
  software you own or are allowed to examine. It never bypasses DRM,
  logins or anti-cheat. Rebuilds recreate layout, style and behaviour from
  evidence; the agent is told not to copy logos, photos or text unless you
  confirm you own them or have permission." SanRemes adopts the same
  rules: clean-room rebuilds only, never clones of proprietary products.

## What was ported

- **MCP wiring** — `server/craft-anything/craft-anything.ts`: binary
  discovery (configured path, `SANREMES_CRAFT_ANYTHING`, PATH), a
  plain-words missing-binary refusal in the sd.cpp pattern, and a
  `StdioMcpSpec` builder for the `craft-anything-cli mcp --restricted`
  server. Registration goes through the existing stored-server path
  (`parseStoredMcpServer`, Apps → MCP servers), the same path every
  bot-owned MCP server uses — craft-anything sits **alongside** the other
  MCP servers, replacing none of them. There is no REA MCP wiring in this
  repo at base commit 7072eddd (searched: no `rea` server, config or doc
  exists); when one lands, this toolset coexists with it through the same
  registration path.
- **Check-loop pattern** — `server/build-check/check-loop.ts`: pure
  functions over supplied observations (`checkBuild`, `compareText`,
  `compareOutline`, `compareMeasurements`, `compareScreenshot`,
  `refinePlan`, default 2 rounds). The workflow mapping is in
  `docs/agents/craft-anything-check-loop.md`.

## What was deliberately NOT ported

- **The Rust engine and its 320 tools** — no Rust code was copied. There
  is no Rust toolchain on this machine (verified 2026-11-29: `cargo` and
  `rustc` both absent), and none was installed.
- **The desktop app, Deep-mode tooling and Ghidra integration** — Deep
  mode reads a target's code and files; SanRemes only wires the clean-room
  default, and `--deep` is never passed by this code.
- **Generated pictures and 3D models** — upstream generates them with a
  fal.ai key, which is paid; SanRemes uses no paid APIs or keys for this.
- **Asset / logo / text copying** — forbidden by the responsible-use rules
  above; the check loop reports differences, it never copies the original.

## Installing it (the person's step, never automatic)

Requires Rust **1.97 or newer**. Either download a prebuilt
`craft-anything-cli` from
https://github.com/storytold/craft-anything/releases, or build it:

```sh
git clone https://github.com/storytold/craft-anything && cd craft-anything
cargo install --path apps/craft-anything-cli
craft-anything-cli doctor   # checks the install, coding agents and engines
```

Then put the binary on PATH, or set `SANREMES_CRAFT_ANYTHING` to its full
path. With no binary, the tools refuse in plain words and say where to get
one. Upstream's agent rules say an MCP entry point must refuse to start
without `--automation-read-root` and `--automation-write-root`; the
`mcp` subcommand in the 0.6.1 checkout carries no such flags, so verify
the current flags with `craft-anything-cli mcp --help` at install time
rather than trusting this note.
