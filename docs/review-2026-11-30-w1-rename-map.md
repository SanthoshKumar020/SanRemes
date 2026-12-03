# W1 rename map — "Workspace" means six things (review 2026-11-30)

Verdict: **implemented, en.json values only.** The eight keys whose English
still said "workspace" had **no translation in any of the 16 other locales**,
so changing their English strands nothing and `pnpm i18n:check` stays green.
The change also turns the first test in `src/locales/words.test.ts` green —
it was failing on exactly these eight keys at the triage commit.

Rule the rename follows (already in the repo, `src/locales/words.test.ts`
and `src/locales/everyday-words.test.ts`): user-facing English says
"installation" for a server installation, or leaves "workspace" out. Only
three keys keep the word, as the owner's own name for what ＋ adds to the
rail (`OWNER_WORKSPACE` in `words.test.ts`). Key names, identifiers, IPC
channels and error codes keep "workspace" — only values changed.

## Meanings

### 1. A server installation (fleet / hosted) — already renamed, no change

| Locale key | Value |
|---|---|
| `settings.section.workspaces` | "Installations" |
| `workspaces.title`, `workspaces.subtitle`, `workspaces.colWorkspace`, `workspaces.new`, `workspaces.create`, … | "Installation(s) …" |

Files: the Settings Installations section and the fleet screens that use
`workspaces.*`.

### 2. A named setup on this computer — already renamed, no change

| Locale key | Value |
|---|---|
| `connectedWorkspaces.localTitle` | "Environments on this computer" |
| `connectedWorkspaces.localSubtitle` | "Separate setups on this computer, …" |
| `connectedWorkspaces.*` (switch / forget / create) | "environment" throughout |

Deliberately kept, owner's own word (`OWNER_WORKSPACE` allowlist):

| Locale key | Value | Where |
|---|---|---|
| `rail.local` | "New workspace on this computer" | rail ＋ choice |
| `rail.localNumbered` | "Workspace {count}" | its first name, user-changeable |
| `native.menu.newLocal` | "New workspace on this computer…" | Server menu entry |

### 3. A department (Team filter) — renamed

The filter lists department names (`departmentNames(state)` in
`src/components/TeamPage.tsx`); "workspace" never meant anything else here.

| Locale key | Old | New |
|---|---|---|
| `team.filter.workspace` | "Workspace" | "Department" |
| `team.filter.allWorkspaces` | "All workspaces" | "All departments" |
| `team.filter.noWorkspace` | "No workspace" | "No department" |

Files: `src/components/TeamPage.tsx`, `src/components/TeamPage.test.ts`
(mock catalog and `selectByLabel` updated to "Department").

### 4. A company's shared folder — renamed

The Company Project Workspace view shows one company's folder
(`company.workspaceRoot`, set by `CompanyWizard.tsx`, rendered by
`src/components/company/CompanyWorkspaceView.tsx`). The review suggested
keeping "Workspace" for this meaning, but the vocabulary guard forbids the
word in English copy outright, so it becomes "Company folder".

| Locale key | Old | New |
|---|---|---|
| `company.workspace` | "Workspace" | "Company folder" |
| `company.workspaceRoot` | "Workspace folder" | "Company folder" |
| `workspace.title` | "Workspace" | "Company folder" |
| `workspace.noFolder` | "No workspace folder bound yet." | "No company folder bound yet." |
| `workspace.loadError` | "Could not load the workspace." | "Could not load the company folder." |

Files: `src/components/company/CompanySection.tsx` (button label),
`src/components/company/CompanyWorkspaceView.tsx` (empty and error states),
`src/components/team-meeting/TeamMeetingView.tsx` (aside `aria-label`).
`company.workspaceRoot` has no `t()` call site — dead copy, renamed with
the rest so the guard stays green. The `workspace.*` key prefix and the
`workspaceRoot` field name are identifiers and stay.

### 5. A private desktop (local VM) — already renamed, no change

| Locale key | Value |
|---|---|
| `vm.workspace.localVm` | "Private desktop" |
| `vm.workspace.viewTitle`, `vm.workspace.closeView`, … | "Private desktop …" |

Files: `src/components/LocalVmWorkspace.tsx` and the `vm.workspace.*` screens.

### 6. A bot's working folder — already renamed, no change

| Locale key | Value |
|---|---|
| `attach.outsideWorkspace`, `attach.imageOutsideWorkspace`, `attach.previewOutsideWorkspace` | "… working folder …" |
| `botOverview.line.privateWorkspace` | "Works in its own private folder." |
| `server.workspace.applyTitle` | "Apply {count} file changes?" |

## Residuals (not renamed)

- `server/routes/workspace.ts:128` returns the API error `"no workspace
  folder bound yet"` — a server-side error string, not locale copy.
- `electron/environments.cjs` and the rail keep the `workspace-local` id
  and `place.local` label for This computer; identifiers, not copy.
- The three allowlisted keys in meaning 2 above.

## Verification

- `pnpm i18n:check` passes (17 languages; the eight keys have no
  translations to go stale).
- `src/locales/words.test.ts` "English copy says Organization and
  installation…" passes. Its em-dash test
  (`onboarding.first.subtitle`) still fails — pre-existing, unrelated to
  this rename.
