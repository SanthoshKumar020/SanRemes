# Third-party notices — SanRemes

SanRemes itself is licensed under the Apache License, Version 2.0
(Copyright 2026 Santo Square Automation / Santhoshkumar Karthikeyan — see
`LICENSE`). This file lists every third-party piece SanRemes uses, with its
source, licence, copyright holder, and where its attribution lives in the
repo. It consolidates the `NOTICE` file and the per-import attribution files
under `third_party/`. Where a licence's full text lives upstream rather than
in the repo, that is stated; where a piece is adapted rather than copied, the
entry says so.

## 1. The upstream this product is forked from

- **OpenMausBot** — <https://github.com/milind-soni/OpenMausBot> —
  Apache License, Version 2.0 — Copyright 2026 Milind Soni and OpenMausBot
  contributors. Attribution in `NOTICE`. OpenMausBot was relicensed from the
  MIT License to the Apache License, Version 2.0, with the consent of all
  contributors whose copyright was incorporated before the transition.

## 2. Agent, skill and team content (adapted, not copied verbatim)

- **agency-agents** — <https://github.com/msitarzewski/agency-agents> —
  MIT License — Copyright (c) 2025 AgentLand Contributors — full text in
  `third_party/agency-agents/LICENSE`. The 283 bot templates in
  `src/lib/agency-bots/` adapt its agent definitions and were rewritten in
  SanRemes's own words; no upstream file is included unmodified. Audit
  2026-11-29: full sweep of all 2,096 soul lines against the upstream clone;
  20 near-verbatim lines were rewritten (see §9).
- **ECC** — <https://github.com/affaan-m/ECC> — MIT License — Copyright (c)
  2026 Affaan Mustafa — full text in `third_party/ecc/LICENSE`
  (attribution in `third_party/ecc/README.md`). Skills adapted; wording is
  SanRemes's own.
- **awwwards-skill** — <https://github.com/SandroHub013/awwwards-skill> —
  MIT License — Copyright (c) 2026 Alessandro Boni — full text in
  `third_party/awwwards-skill/LICENSE`. Two skills adapt it, both rewritten
  in SanRemes's own words and re-routed to fixture verification; no upstream
  file is included unmodified. The `awwwards-audit` skill adapts its scoring
  rubric, real-browser audit procedure and anti-patterns. The `awwwards`
  skill adapts the 8-phase build method (concept through submission) and
  the 16 build references, plus a starter template written fresh from the
  documented practices. "Awwwards" is a trademark of Awwwards S.L.; the
  upstream project is an independent, unofficial reference.
- **claude-code-game-kit** — <https://github.com/affaan-m/claude-code-game-kit>
  — MIT License — Copyright (c) 2026 er2oneousbit — full text in
  `third_party/claude-code-game-kit/LICENSE` (attribution in
  `third_party/claude-code-game-kit/README.md`). 17 game-dev skills and the
  Game Dev Team System, rewritten for Copilot.
- **openmausbot-teams** — <https://github.com/milind-soni/openmausbot-teams>
  — MIT License — Copyright (c) 2026 Milind Soni and OpenMausBot
  contributors — full text in `third_party/openmausbot-teams/LICENSE`
  (added by the 2026-11-29 audit; attribution in
  `third_party/openmausbot-teams/README.md`). Six team playbooks restated in
  SanRemes's own words as prebuilt Systems.
- **agentshield** — <https://github.com/affaan-m/agentshield> — MIT License
  — Copyright (c) 2026 Affaan M — attribution in
  `third_party/agentshield/README.md`; the full licence text lives upstream.
  Patterns only: provider-key patterns in `scripts/secret-scan.mjs` and
  `docs/security/agentshield-rules.md`.
- **claude-swarm** — <https://github.com/affaan-m/claude-swarm> — MIT
  License — Copyright (c) 2026 Affaan Mustafa — attribution in
  `third_party/claude-swarm/README.md`; the full licence text lives
  upstream. Patterns only, plus the Swarm Run System documentation.
- **i-have-adhd** — <https://github.com/ayghri/i-have-adhd> — MIT
  License — attribution in `third_party/i-have-adhd/README.md`; the full
  licence text lives upstream. Its ten output rules are the default output
  style in `server/default-behaviour.ts` (verified live 2026-11-30).
- **Karpathy guidelines** — <https://github.com/multica-ai/andrej-karpathy-skills>
  — the repository declares MIT in its README but ships no LICENSE file,
  so no upstream file is included: the four working rules (Think Before
  Coding, Simplicity First, Surgical Changes, Goal-Driven Execution) are
  restated in SanRemes's own words in `server/default-behaviour.ts`,
  after the guidelines derived from Andrej Karpathy's observations on LLM
  coding pitfalls.
- **ponytail** — <https://github.com/DietrichGebert/ponytail> — MIT
  License — Copyright (c) 2026 DietrichGebert — full text in
  `third_party/ponytail/LICENSE` (attribution in
  `third_party/ponytail/README.md`). The `ponytail`, `ponytail-review`
  and `ponytail-audit` skills in `skills/` adapt its SKILL.md and
  command prompts, keeping the upstream rules and finding format and
  adding SanRemes's own paths and checks; the cost-band idea is adapted
  into the usage-insights view as a latest-run strip.
- **career-ops** — <https://github.com/career-ops-hq/career-ops> — MIT
  License — the full licence text lives upstream. Patterns adapted, not
  copied: score each role 1–5 against the CV before applying, tailor an
  ATS resume and cover letter per match, interview prep per application,
  and an application tracker. SanRemes's implementation is its own
  TypeScript (`server/jobs-scoring.ts`, the Job Bot run driver and the
  Jobs page tracker); no upstream file is included. Licence verified live
  on the repo page 2026-11-30.
- **anthropics/skills** — <https://github.com/anthropics/skills> — Apache
  License, Version 2.0 — Copyright Anthropic, PBC. The repository's README
  states the skills are open source (Apache 2.0), including the `docx`,
  `pdf`, `pptx` and `xlsx` document skills (relicensed from proprietary
  terms on 2026-11-06; verified live 2026-11-30). No upstream file is
  included unmodified. Adapted: the document-skill pattern that scripts do
  the format work and prose only instructs, realised here with SanRemes's
  own TypeScript in `server/filegen/` (`docx`, `pdf-lib`, `pptxgenjs`,
  DuckDB `read_xlsx`, plus the new `filegen_extract_text` read path) rather
  than the upstream Python scripts — the packaged app cannot rely on a
  system Python with `pypdf` or `python-pptx` installed; the `skill-creator`
  authoring skill, adapted from the upstream `skill-creator` skill; the
  `mcp-builder` skill (TypeScript-first, SanRemes's own MCP server as the
  house example), the `webapp-testing` skill (the reconnaissance-then-action
  pattern rewritten for SanRemes's fixture and doctor verification surface,
  with no Python Playwright scripts bundled), the `frontend-design` skill
  (design-lead guidance plus SanRemes's DESIGN.md constraints), the
  `canvas-design` skill (philosophy-first posters, rendered through the
  `pdf` and image-generation skills), and the `theme-factory` skill (the ten
  theme palettes and font pairings restated as data in
  `skills/theme-factory/themes/`); and the
  SKILL.md format itself (one folder per skill, `name` + `description`
  frontmatter, progressive disclosure), which the loader in
  `shared/skill-md.ts` and the validator in `shared/skill-validate.ts`
  accept natively. The full licence text lives upstream.
- **blender-skills** — <https://github.com/kevinbadi/blender-skills> —
  NO licence file ships in that repository, so no upstream file is
  included and nothing was adapted from its text: the original fourteen Blender
  Studio skills in `skills/blender-*` were written fresh in SanRemes's
  own words. What was taken is the workflow idea only — driving
  Blender through its MCP addon, camera-move skills, Poly Haven
  scenes, and Three.js export — documented in
  `docs/blender-studio.md`. The image-to-3d workflows were left out
  entirely (they need a paid Meshy key).
- **blender-skills (EL4CTEO)** — <https://github.com/EL4CTEO/blender-skills> —
  MIT License — the full licence text lives upstream. The twelve skills added
  in the blender-skills import (`skills/blender-character-rigging`,
  `blender-facial-shapekeys`, `blender-clothing`, `blender-hair-grooming`,
  `blender-simulation`, `blender-weather-fx`, `blender-asset-qa`,
  `blender-video-editing`, `blender-geometry-nodes`, `blender-retopology-uv`,
  `blender-animation`, `blender-texture-baking`) adapt its workflow coverage
  in SanRemes's own words, routed through the MCP for Blender addon instead
  of its headless scripts; no upstream file is included and no upstream
  script was copied. The fourteen original Blender Studio skills, which
  upstream does not cover, and the sixteen upstream skills that were
  skipped as duplicates, out of scope, or deferred, are listed in
  `docs/blender-skills-import-notes.md`.
  Upstream is written and tested against Blender 5.2+ (verified on 5.3);
  the SanRemes adaptations use the stable 5.x data API and flag the
  calls that need 5.2+ in the skill text.
- **100x-engineer-skill** — <https://github.com/DeadInternetStudios/100x-engineer-skill>
  — MIT License — Copyright (c) 2026 DeadInternetStudios — the full
  licence text lives upstream. The Verified Build skill in
  `skills/verified-build/` and the helpers in
  `server/verified-build/` adapt its method (six properties per work
  block, the explicit-state checker shape, the verification ledger
  with code hashes, the "must fail once on a planted bug" rule, the
  finish gate, the build / mockup / overnight / judge / grind / solo
  modes) in SanRemes's own words and SanRemes-native TypeScript; no
  upstream file is included, and the upstream command-line tool was
  not imported. See `skills/verified-build/NOTICE.md` and
  `docs/verified-build.md`. The upstream project is in beta (v0.1.4)
  and its production-volume claims are the author's own.
- **agent-reach** — <https://github.com/Panniantong/agent-reach> —
  MIT License — the full licence text lives upstream. SanRemes's
  `agent_reach` tool (`server/agent-reach.ts`,
  `server/routes/agent-reach.ts`,
  `server/drivers/agents-research-tools.ts`) and the `agent-reach` skill
  in `skills/agent-reach/` invoke the installed Agent Reach CLI as a
  subprocess; no upstream code is included, and the CLI is never
  embedded or installed by SanRemes. See
  `skills/agent-reach/NOTICE.md` and `docs/agent-reach.md`.
- **open-agent-connector** — <https://github.com/Anil-matcha/open-agent-connector> —
  Apache License, Version 2.0 — the full licence text lives upstream.
  SanRemes's Connector Hub (`server/connector-hub.ts`,
  `server/routes/connector-hub.ts`) registers the installed connector
  as one remote MCP server and talks to it over loopback; no upstream
  code is included, and the connector is never embedded, installed,
  started or updated by SanRemes. Install from the verified commit
  `3cde26911964ebbd4b7cb6206535b8629aa2a7ce` — upstream publishes no
  releases and no tags. See `docs/connector-hub.md`.
- **skillspector** — <https://github.com/NVIDIA/skillspector> —
  Apache License, Version 2.0 — the full licence text lives upstream.
  SanRemes's pre-install skill gate (`server/skillspector.ts`) runs the
  installed `skillspector` scanner as a subprocess with `--no-llm` and
  reads its JSON report; no upstream code is included, and the scanner
  is never installed by SanRemes. See `docs/skillspector.md`.

## 3. Creative-suite patterns (studied, not copied — no Rust code)

- **craft-anything** — <https://github.com/storytold/craft-anything> —
  MIT OR Apache-2.0 (dual licence, at the licensee's option) — Copyright
  (c) 2026 ArtCraft Team and the Craft Anything contributors — attribution
  in `third_party/craft-anything/README.md`. MCP toolset registration and
  the Study→Build→Check→Ready loop are SanRemes's own TypeScript.
- **artcraft** — <https://github.com/storytold/artcraft> — MIT OR
  Apache-2.0 (dual licence, at the licensee's option) — ArtCraft Team and
  the ArtCraft contributors — attribution in
  `third_party/artcraft/README.md`. Consistency builders are SanRemes's own TypeScript.
- **filmcraft** — <https://github.com/storytold/filmcraft> — MIT OR
  Apache-2.0 (dual licence, at the licensee's option) — ArtCraft Team and
  the FilmCraft contributors — attribution in
  `third_party/filmcraft/README.md`. The timeline/edit-decision model is SanRemes's own TypeScript.
- **photocraft** — <https://github.com/storytold/photocraft> — MIT OR
  Apache-2.0 (dual licence, at the licensee's option) — ArtCraft Team and
  the PhotoCraft contributors — attribution in
  `third_party/photocraft/README.md`. The image-edit surface and Pillow
  sidecar are SanRemes's own work.
- **effectcraft** — <https://github.com/storytold/effectcraft> — MIT OR
  Apache-2.0 (dual licence, at the licensee's option) — ArtCraft Team and
  the EffectCraft contributors — attribution in
  `third_party/effectcraft/README.md`. Keyframes/easings are SanRemes's own TypeScript.
- **HyperFrames** — <https://github.com/heygen-com/hyperframes> —
  Apache License 2.0 — Copyright 2026 HeyGen, Inc. — full text in
  `third_party/hyperframes/LICENSE` (attribution in
  `third_party/hyperframes/README.md`). Optional local video path: the
  CLI is resolved, never bundled, and the render-job builder plus the
  Local Video System are SanRemes's own TypeScript. Verified live
  2026-11-30. The `hyperframes` skill adapts its router, deterministic
  render contract and CLI loop in SanRemes's own words; no upstream file
  is included unmodified.
- **last30days-skill** — <https://github.com/mvanhorn/last30days-skill> —
  MIT License — Copyright (c) 2026 Matt Van Horn — full text in
  `third_party/last30days-skill/LICENSE`. The `last30days` skill adapts
  its engagement-ranked multi-source research method and cited-brief
  format in SanRemes's own words; the 127-file Python engine is not
  vendored and no upstream file is included unmodified.
- **instagram-agent-skill** — <https://github.com/Jakeschincariol/instagram-agent-skill> —
  MIT License — Copyright (c) 2026 Jake Schincariol — full text in
  `third_party/instagram-agent-skill/LICENSE`. The `instagram-agent`
  skill adapts its 13-lane Instagram pack (hook formulas, viral ranking,
  caption cut, profile rubric, humanizer, DM and repurpose lanes) in
  SanRemes's own words; its small Python scripts are ported fresh, and
  no upstream file is included unmodified.
- **humanizer** — <https://github.com/blader/humanizer> —
  MIT License — Copyright (c) 2025 Siqi Chen — full text in
  `third_party/humanizer/LICENSE`. The `humanizer` skill adapts its
  26-pattern method (from Wikipedia's Signs of AI writing), voice
  matching and 0–10 scoring in SanRemes's own words; no upstream file
  is included unmodified.
- **OpenWhispr** — <https://github.com/OpenWhispr/openwhispr> — MIT —
  Copyright (c) 2025 OpenWhispr. Dictation patterns only, studied from its
  public docs and repository: a global hotkey that dictates into any app,
  offline local transcription, a spoken-to-written dictionary, and restoring
  the clipboard after a paste. No OpenWhispr code is in this product; the
  dictate shortcut, the dictionary and the caret-aware insertion are
  SanRemes's own TypeScript.
- **VoiceStudio** — <https://github.com/debpalash/VoiceStudio> — GNU Affero
  General Public License v3.0 — an optional external voice engine SanRemes
  talks to over its local HTTP API (transcription only) when the person runs
  it separately. No VoiceStudio code is in this product; the client in
  `server/tts/voicestudio.ts` is SanRemes's own TypeScript. Its default
  OmniVoice weights are CC-BY-NC (non-commercial) and its licence must be
  accepted in VoiceStudio before its API answers.

## 4. Code adapted into the product

- **T3 Code** — MIT License — Copyright (c) 2026 T3 Tools Inc. — full text
  in `third_party/t3-code/LICENSE`; also in `NOTICE`. Adapted: the Google
  Antigravity ACP integration, selected-text citation matching, streaming
  reply rendering, the bots' browser egress gate and browser service, the
  updatable model manifest, remote access diagnosis, and the Cursor
  provider mark (the mark is Cursor's trademark, shown only to identify
  the Cursor provider).
- **Cache Tax** — <https://github.com/karanb192/claude-code-mods> — MIT
  License — Copyright (c) 2026 Karan Bansal — full text in
  `third_party/cache-tax/LICENSE`; also in `NOTICE`. The prompt-cache
  keep-warm design is ported, not copied.
- **hermes-agent** — <https://github.com/NousResearch/hermes-agent> — MIT
  License — Copyright (c) 2025 Nous Research — full text in
  `third_party/hermes-agent/LICENSE`; also in `NOTICE`. The bots' browser
  desktop view adapts its RFB client-message filter.
- **hermes-official-plugins** — <https://github.com/NousResearch/hermes-official-plugins>
  — MIT License — Copyright (c) 2026 Nous Research — the full licence text
  is reproduced in `NOTICE`. Moving a Grok Bot adapts its agent-importer
  plugin (export message, reader repairs, credential refusal, desktop
  cache reading).
- **Puppeteer** — <https://github.com/puppeteer/puppeteer> — Apache
  License, Version 2.0 — Copyright 2017 Google Inc. — full text in
  `third_party/puppeteer/LICENSE` (attribution in
  `third_party/puppeteer/README.md`); also in `NOTICE`. The browser
  driver's US keyboard layout and key-event rules come from
  puppeteer-core 24.37.5.
- **OpenCode** — <https://github.com/anomalyco/opencode> — MIT License —
  Copyright (c) 2025 opencode — full text in
  `third_party/opencode/LICENSE` (attribution in
  `third_party/opencode/README.md`); also in `NOTICE`. The model catalog's
  cache and refresh logic is adapted from it.
- **models.dev** — <https://github.com/anomalyco/models.dev> — MIT License
  — Copyright (c) 2025 models.dev — full text in
  `third_party/models-dev/LICENSE` (attribution in
  `third_party/models-dev/README.md`); also in `NOTICE`. The model provider
  catalog bundles its provider and model data.
- **Orca** — MIT License — Copyright (c) 2026 Lovecast Inc. — full text in
  `third_party/orca/LICENSE` (attribution in
  `third_party/orca/README.md`). The Google-cookie import exclusion list
  is adapted from it.
- **Vexa** — <https://github.com/vexa-ai/vexa> — Apache License, Version
  2.0 — Copyright 2025-2026 Vexa.ai Inc. and the Vexa contributors — full
  text in `third_party/vexa/LICENSE`; also in `NOTICE`. The meeting bot
  adapts parts of its Google Meet and Microsoft Teams page handling,
  rewritten in SanRemes's own code; no Vexa file is included unmodified.
- **MiniMock** — <https://github.com/minianon/MiniMock> — MIT License —
  Copyright (c) 2026 Tushar Bhardwaj — full text in
  `third_party/minimock/LICENSE`; also in `NOTICE`. The social post
  previews template adapts its post card markup and platform styling.
- **1Password SDK** — MIT License — Copyright (c) 2024 1Password — full
  text in `third_party/onepassword-sdk/LICENSE`. Neither npm package
  carries its licence text, so the upstream file is shipped in the
  installer under `licenses/` (see `electron-builder.yml`).

## 5. Libraries, drivers and runtimes (bundled or vendored)

- **hpke-js** (`@hpke/core`, `@hpke/common`) — MIT License — Copyright
  2023-2024 Ajitomi Daisuke — full texts in
  `third_party/hpke-js/core-LICENSE.txt` and
  `third_party/hpke-js/common-LICENSE.txt`; also in `NOTICE`. The secure
  phone credential transport uses it. The installer's `licenses/`
  directory ships both texts.
- **agent-browser** — <https://github.com/vercel-labs/agent-browser> —
  Apache License, Version 2.0 — Vercel — full text in
  `third_party/browser/agent-browser-LICENSE.txt` (attribution in
  `third_party/browser/README.md`). Version 0.37.0 official release
  executables on macOS and Linux; the Windows build is the OpenMausBot
  vendor build 0.36.0-omb.2 (from exact v0.36.0 commit `eb05921b`, plus
  upstream PR 1781 and a Windows-only `CREATE_NO_WINDOW` flag for the
  Chrome children and the stale-daemon taskkill; the patch is in
  `third_party/browser/agent-browser-windows-stdio.patch`). Bundled
  as the `browser-engine` resource.
- **axe-core** — Mozilla Public License, Version 2.0 — Deque Systems —
  full text in `third_party/browser/LICENSE-axe-core.txt`, with its
  third-party notices in
  `third_party/browser/LICENSE-axe-core-THIRD-PARTY.txt`. Bundled with
  agent-browser.
- **cloudflared** — <https://github.com/cloudflare/cloudflared> — Apache
  License, Version 2.0 — Cloudflare — version 2026.10.3 — attribution in
  `third_party/cloudflared/README.md` (release digests verified by
  `scripts/prepare-cloudflared.mjs`). Shipped as a separate executable;
  the installer carries its licence under `licenses/`.
- **Cua Driver** — MIT License — Copyright (c) 2025 Cua AI, Inc. — full
  text in `third_party/cua-driver/LICENSE.md` (attribution in
  `third_party/cua-driver/README.md`, SBOM in
  `third_party/cua-driver/SBOM.cdx.json`, dependency notices in
  `third_party/cua-driver/THIRD_PARTY_NOTICES.md`). Runtime 0.41.3,
  bundled by OpenMausBot. It also bundles the **Inter** font — SIL Open
  Font License, Version 1.1 — Copyright 2020 The Inter Project Authors
  (`third_party/cua-driver/Inter-OFL-1.1.txt`).
- **scrcpy server** — <https://github.com/Genymobile/scrcpy> — Apache
  License, Version 2.0 — Genymobile — server 5.0.1 — attribution in
  `third_party/scrcpy/README.md`. NOT packaged: it downloads on first use
  from the official release, only when its SHA-256 matches the recorded
  digest.
- **Playwright injected script** — Apache License, Version 2.0 — full text
  in `third_party/playwright-injected/LICENSE` (attribution in
  `third_party/playwright-injected/README.md`, upstream commit in
  `third_party/playwright-injected/UPSTREAM_COMMIT`).
- **playwright-core** — Apache License, Version 2.0 — Microsoft — version
  1.65.2, staged at packaging from npm by
  `scripts/prepare-playwright.mjs` into the `playwright-core` resource;
  its LICENSE/NOTICE travel inside the staged tree. It drives the user's
  installed Chrome/Edge; no browser binary is bundled or downloaded.
- **DuckDB** — MIT License — DuckDB (duckdb.org) — staged at packaging
  from npm (`@duckdb/node`) into `dist-native/duckdb/<platform>/node_modules`
  by `scripts/prepare-duckdb.mjs`; its licence file travels inside the
  staged node_modules tree.
- **resvg** (`resvg-js`) — Mozilla Public License, Version 2.0 — the
  resvg project — staged alongside DuckDB by the same script; its licence
  file travels inside the staged node_modules tree.
- **Android platform tools** (`adb`) — Apache License, Version 2.0 —
  Google (Android SDK Platform-Tools) — staged by
  `scripts/prepare-android-tools.mjs` into
  `dist-native/android-platform-tools`.
- **WebRTC** — BSD 3-Clause License — Copyright (c) 2011, The WebRTC
  project authors — prebuilt libraries for the Android companion app
  (`io.github.webrtc-sdk:android`) and the iOS companion app
  (`stasel/WebRTC`); also in `NOTICE`. WebRTC includes third-party
  components under their own licences, listed with the library.
- **noVNC** — Mozilla Public License, Version 2.0 — Copyright the noVNC
  authors — version 1.7.0, unmodified — attribution, licence terms and
  source location in `public/novnc-NOTICE.txt`; also in `NOTICE`.
- **Open Bot Avatar** — <https://github.com/DominikScholz/open-bot-avatar>
  — MIT License — Copyright (c) 2026 Dominik Scholz — full text in
  `packages/phone-protocol/src/open-bot-avatar/LICENSE`; also in `NOTICE`.
  Version 0.3.0, with the changes its vendored README lists.
- **Headroom** — <https://github.com/headroomlabs-ai/headroom> — Apache
  License, Version 2.0 — Headroom Labs — version 0.45.0 of the
  `headroom-ai` npm package (its licence text travels inside the staged
  node_modules tree). The TypeScript SDK compresses saved tool-result
  previews before the engine hands them to the model
  (`server/headroom.ts`); it talks to the person's own local Headroom
  proxy (http://localhost:8787) and returns the text untouched when no
  proxy answers. The proxy itself is not bundled: it comes from the
  Python `headroom-ai[proxy]` package, which the person installs
  separately if they want compression.

## 6. Fonts and icons

- **Inter** — SIL Open Font License, Version 1.1 — Copyright 2020 The
  Inter Project Authors — `third_party/cua-driver/Inter-OFL-1.1.txt`
  (bundled with the Cua Driver; see §5). No other font is bundled in the
  app itself.
- **Simple Icons** — CC0 1.0 Public Domain Dedication —
  <https://github.com/simple-icons/simple-icons> — attribution in
  `third_party/provider-icons/README.md`; also in `NOTICE`.
- **Lobe Icons** — MIT License — Copyright (c) 2023 LobeHub — full text in
  `third_party/provider-icons/LICENSE-Lobe-Icons.txt`; also in `NOTICE`
  (the Cohere provider icon).
- **Lucide** — ISC License — Copyright Lucide Contributors —
  <https://lucide.dev> — the notice is carried in
  `skills/social-posts/posts.html`; also in `NOTICE`.
- **Cursor mark** — the mark is Cursor's trademark and is shown only to
  identify the Cursor provider (see `NOTICE`).

## 7. Runtime downloads — never bundled, fetched with consent

- **ffmpeg** — NOT bundled in the installer and never staged at packaging
  (verified 2026-11-29: no ffmpeg entry in `electron-builder.yml`, no
  ffmpeg staging in `scripts/` or the packaging workflow, and no ffmpeg
  binary in the v0.1.15 installer). The Motion local provider resolves
  `ffmpeg` from the system PATH (`server/motion-local.ts`) and reports in
  plain words when it is absent. Users who install ffmpeg themselves are
  bound by its own licence (LGPL/GPL depending on the build they choose).
- **stable-diffusion.cpp** (`sd-cli`) — <https://github.com/leejet/stable-diffusion.cpp>
  — MIT License — attribution in
  `third_party/stable-diffusion-cpp/README.md`; the full licence text
  lives upstream. The binary is downloaded by the user from the official
  releases; never bundled.
- **FastSD CPU** — <https://github.com/rupeshs/fastsdcpu> — MIT License —
  attribution in `third_party/fastsdcpu/README.md`; the full licence text
  lives upstream. Only its published CPU recipe is implemented
  (`server/image/fastsdcpu.ts`, run on the stable-diffusion.cpp engine);
  the application itself is not driven or bundled.
- **Hugging Face Diffusers** — <https://github.com/huggingface/diffusers>
  — Apache License, Version 2.0 — attribution in
  `third_party/diffusers/README.md`; the full licence text lives
  upstream. Driven through a sidecar script with the user's own Python
  and torch installation; never bundled. Model weights are not bundled
  either: each checkpoint carries its own licence, and SanRemes only
  offers permissively licensed defaults (`server/image/models.ts`).
- **Pillow** (image-edit sidecar) — installed by the user via pip; never
  bundled. `server/image/edit.ts` reports plainly when Python has no
  Pillow installed; its licence is the Pillow project's own.
- **MCP for Blender** — <https://github.com/ahujasid/mcp-for-blender> —
  GNU General Public License v3.0 (from v2.4.0; MIT up to v2.3.4) —
  installed by the user on their own laptop (`uvx mcp-for-blender`)
  and never bundled: SanRemes only talks to it over a local socket,
  which does not link GPL code into the Apache-2.0 product. The
  Blender Studio skills in `skills/blender-*` drive it; see
  `docs/blender-studio.md`. Poly Haven assets it fetches are CC0.

## 8. Deliberately NOT in the product

- **VoiceStudio** (debpalash/VoiceStudio) — GNU Affero General Public
  License v3.0 — its code is deliberately NOT embedded: SanRemes only calls
  the VoiceStudio the person runs separately, over its local HTTP API
  (AGPL forbids embedding in Apache-2.0 SanRemes). Its default OmniVoice
  weights are CC-BY-NC (non-commercial).
- **JARVIS** (`affaan-m/JARVIS`) — no licence shown — avoided entirely:
  no code and no patterns reused (a face-identification product).
- **duh** (multi-model consensus) — GNU Affero General Public License
  v3.0 — patterns only in documentation; no code (AGPL forbids embedding
  in Apache-2.0 SanRemes).
- **ComfyUI** — GNU General Public License v3.0 — patterns only; no code
  (`docs/image-generation-local.md` records the exclusion).
- **tiptour-macos** — licence ambiguous (the README carries an MIT badge
  while GitHub reports NOASSERTION) — patterns only; verify the LICENSE
  file before reusing anything.
- **OmniSkill `logo-design` skill** — bundles 1,432 real trademarks that
  its MIT licence does not cover — not imported.
- **xlsx / docx** (Anthropic document skills) — source-available and
  proprietary — not redistributed.
- **Freefall** (walidboulanouar/freefall) — MIT License — concepts only
  (push-to-talk voice+screen, Dry-run/Background/Drive/Guide modes,
  companion overlay, planner/fast-decision split, MCP screen/act tools);
  `server/next-agent/freefall.ts` is an original SanRemes implementation,
  no upstream code copied.

## 9. Audit notes (2026-11-29, after v0.1.15)

- This file was created by the licence audit of 2026-11-29, consolidating
  `NOTICE` and the 31 directories under `third_party/`.
- Fixed by the audit: `third_party/openmausbot-teams/LICENSE` (full MIT
  text, Copyright (c) 2026 Milind Soni and OpenMausBot contributors —
  verified byte-identical to the repo's own MIT template except for the
  copyright line).
- Fixed by the audit: 20 near-verbatim soul lines in the agency catalog
  were rewritten in SanRemes's own words (8 files under
  `src/lib/agency-bots/`). A full sweep of all 283 templates / 2,096 soul
  lines against the upstream clone now shows 0 verbatim matches of 60
  characters or more. MIT would have permitted verbatim copying with the
  notice included; the rewrites uphold the `NOTICE` claim that the
  templates are rewritten in SanRemes's own words.
- Verified by the audit: the `NOTICE` attribution is intact; no GPL/AGPL
  licence text exists in the tree — the only occurrences of the phrase
  "GNU General Public License" are inside MPL-2.0's own "Secondary
  License" definitions (axe-core's licence file and the Cua Driver's
  dependency notices), which merely name the GPL; no code from JARVIS,
  duh, ComfyUI or tiptour-macos is present; ffmpeg is not bundled.
- Copyright-holder lines filled in from upstream 2026-11-29: artcraft, effectcraft and filmcraft now name their holders (see §3).
- Observation, not a finding: the given-name "Jarvis" appears in test
  fixtures and the bot given-names list (`src/data/given-names/male.json`)
  — a common fictional-assistant name, not the affaan-m/JARVIS product.
  No action required.
