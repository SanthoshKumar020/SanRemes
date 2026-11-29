# PhotoCraft — third-party attribution

## Source

- Project: PhotoCraft — "Image editing; an open-source, clean-room
  reimplementation of Adobe Photoshop, rebuilt in pure Rust."
- Repository: https://github.com/storytold/photocraft
- Authors: ArtCraft Team and the PhotoCraft contributors.
- Licence: dual-licensed **MIT OR Apache-2.0**, at the licensee's
  option (see `LICENSE-MIT` and `LICENSE-APACHE` in the upstream repo;
  required notices in its `NOTICE` file).
- Stars: 82,041 at the time of study (2026-11-29, per the task brief;
  not re-verified live).
- Status: early alpha.

## What was studied

The README and the source layout of a read-only clone
(`git clone --depth 1 https://github.com/storytold/photocraft`):
the editing model — 16 adjustment layers, transform, filters,
selections, background removal (cutout), PSD support, and the
command-registry automation model (500+ engine commands drivable
from UI, CLI, JSON control channel or MCP server). See
`docs/image/photocraft-edit-pipeline.md` for the operation-by-operation
mapping.

## What was ported vs not

- **Ported:** the *model*, not the code. SanRemes implements the
  feasible edit step on generated images — crop, resize, rotate,
  flip, brightness/contrast/saturation/sharpness, grayscale,
  autocontrast and five named filter presets — with Pillow in
  `server/image/edit.ts` + `server/image/edit-run.py`. No PhotoCraft
  code was copied: PhotoCraft is Rust, SanRemes's edit surface is
  TypeScript + a Python Pillow sidecar, and there is no Rust toolchain
  on this machine.
- **Not ported:** layers, masks, blend modes, selections, background
  removal, per-channel Curves/Levels, the filter library, PSD I/O,
  and the command-registry/MCP automation model. Each gap is listed
  in `docs/image/photocraft-edit-pipeline.md` with what it would need.

## Licence notes

PhotoCraft's code is dual MIT / Apache-2.0; this study copies no
code, so no licence obligation attaches to the SanRemes edit module
beyond this attribution. The ArtCraft name, wordmark and logos are
trademarks of the ArtCraft Team and are not used here.
