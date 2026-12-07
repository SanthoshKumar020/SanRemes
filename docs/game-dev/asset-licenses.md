# Asset licenses

Source: adapted from the claude-code-game-kit SOP-04 (assets and
licensing) and `core/docs/ASSET_LOG.md`
(https://github.com/affaan-m/claude-code-game-kit, MIT).

## The rule

Every asset in the game has known provenance and a license
compatible with release. An asset with an unknown license does not
go in at all. An asset whose license forbids redistribution, or
forbids the way the game uses it, never ships — not even as a
placeholder that "will be replaced later". Placeholders that are
allowed to stay in a build are marked `PLACEHOLDER` in the log and
replaced before release.

## The license log

The log lives in the game project (the kit calls it the asset log).
One row per asset, filled in before the asset is imported — never
after the game already uses it.

| Field | What goes there |
|---|---|
| File | Path of the asset in the project |
| Source URL | The exact page the asset came from |
| Author | Who made it, as the source names them |
| License | The license as stated on that page (CC0, CC BY 4.0, …) |
| Attribution | The exact attribution text, if the license requires it |
| AI-assisted | Tool, date, prompt summary, how much hand editing happened |
| Modified | Yes/no, and what changed |
| Date logged | When the row was added |

Keep the license evidence with the row: the license text, or a
screenshot of the asset page, saved in the project and named by
asset. A site's general "everything here is free" claim is not
evidence; the license is verified on the specific asset's page,
including commercial use, modification, redistribution, attribution
wording, and any "no AI training" or "no game engine
redistribution" clauses.

## How `game-asset-intake` enforces it

- Find candidates from the project's resources index first.
  Prefer CC0, then CC BY.
- Verify the license on the specific asset page before importing.
  Quote the exact terms; never summarize a license as "free for
  commercial use" without seeing the text.
- Log the asset before importing it. An unknown license stops the
  intake: the asset does not go in.
- AI-assisted assets are logged with the generator's account plan
  or tier at generation time — commercial terms often depend on
  it — and the store's current AI disclosure rules are checked
  before submission.
- Credits are generated from the log, and the release check
  verifies the credits against it. A game with an unlogged asset
  is not ready to ship.

## Cloning is not a source

Recreating a commercial game with AI is a private learning
exercise only. Its name, UI, characters, maps, logos, sounds and
art belong to someone else, and a "clone with a new name" is still
a copy if the look is recognizable. Never ship it. Use the
exercise to learn techniques, then apply them to an original game.
