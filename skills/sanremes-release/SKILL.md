---
name: sanremes-release
description: "Ship a SanRemes Windows release end to end, verifying the build, pushing, creating the GitHub release with all three Windows files, and verifying the published artefacts. Use when the user asks for a release, a new version, to ship or publish vX.Y.Z, or to verify a release's installer files."
license: Apache-2.0
compatibility: Windows 11; Node.js; git + gh CLI; Electron + electron-updater
cost-tier: low
---

# SanRemes Release

Ship a SanRemes Windows release, and prove it shipped. A release is not
done when the workflow is green — it is done when the three Windows files
are downloadable from the release page and `latest.yml` resolves.

## When to use it, and when not to

Use it when the user asks for a release, a version bump, or a release
verification. Do not use it for a normal merge or push with no release —
that is the plain git workflow. Do not use it to decide *what* goes in a
release — that is the repo-review triage skill.

## 1. Build alone, check the exit code

Run `npm run build` alone and check its exit code before `git push`.
Never pipe build output through `grep | head` — the pipeline's exit code
is `head`'s, which once pushed a CSS-Modules-broken commit. Same trap
with CI watches: `gh run watch | tail` masks a failed run; always check
the unpiped `gh run watch` exit code. Or run
`scripts/check-build.py`, which runs the build unpiped and reports the
exit code. If the build fails, stop. Vercel keeps the previous good
deploy, but the fix still costs a round trip.

## 2. Push

If the VM restarted since the last push, `git push` may fail with
"could not read Username" — the `hatch-git` wrapper's global config is
wiped by a restart. Fix: `GIT_CONFIG_GLOBAL=/home/hatch/.gitconfig
git push`. Verify with `git ls-remote origin master`. Never use
`git stash` across worktrees — it is repo-global and cross-contaminates;
use temp commits instead.

## 3. Release the three Windows files

Create the GitHub release (package-win.yml `workflow_dispatch`, or
`gh release create`) and attach **all three** files: the `.exe`, the
`.exe.blockmap`, and `latest.yml`. Shipping only the `.exe` breaks every
installed app's in-app updater ("Update failed — the update files are
missing or invalid"). Then run `scripts/verify-release.py <version>`,
which checks all three files exist on the release and that `latest.yml`
downloads from the release URL. Exit 0 means verified; anything else
means the release is not done — fix the missing file, do not declare
success.

## 4. Distribution

Distribution is website-only (`sanremes-website.vercel.app`) — never
share the exe directly. Exception: a Show HN / GitHub link. Say the
version, the download link, and the verification result in one message.

## Safety boundaries

- Never pay for anything; never publish a release the user did not ask for.
- Never claim a release is verified unless `verify-release.py` exited 0.
- If a step fails, report the exact failing command and exit code and
  stop — do not retry the same step through another tool.
