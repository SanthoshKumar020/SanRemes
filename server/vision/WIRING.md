# SmolVLM2 local vision — wiring

The bot can describe a picture or a video frame on the person's own machine,
with no key and no network at describe time. The model is SmolVLM2-500M
(HuggingFaceTB/SmolVLM2-500M-Video-Instruct, Apache-2.0), converted to
LiteRT-LM by litert-community (`litert-community/SmolVLM2-500M`, 363 MB) and
run by the `litert-lm` Python package (tested: 0.20.0, Python 3.12).

## How the bot calls it

```ts
import { describeImage, smolVlm2Status } from "./smolvlm2.ts";

const status = smolVlm2Status();
if (!status.available) {
  // Show status.reason in plain words. Do not try to work around it.
  return;
}
const result = await describeImage(imagePath, "Describe this picture in one sentence.");
if (result.ok) {
  // result.text is the description, result.ms is how long it took.
}
```

`describeImage` never downloads anything and never calls the network. It
spawns one short-lived Python process per picture: the model loads fresh each
time (about 1.5 s) and the whole call takes about 4 s on a 1.5-CPU, 6 GB
machine. A video frame is just a picture: extract it with ffmpeg first (as
`server/motion-local.ts` already does for rendering) and pass the still.

Answers are greedy (top-k 1, temperature 0), so the same image and prompt
give the same answer. The runner contract is one JSON object on stdout:
`{"ok": true, "text": "..."}` or `{"ok": false, "error": "..."}`.

## Turning it on: download on demand, with approval

The model is not bundled with the app and not downloaded by any check or
describe call. The person approves the download first, then the app calls
`downloadModel()` exactly once:

```ts
import { downloadModel } from "./smolvlm2.ts";

const downloaded = await downloadModel();
if (!downloaded.ok) {
  // Show downloaded.reason. Nothing was left behind on a failed download.
}
```

`downloadModel` streams the 363 MB file from Hugging Face into the model
directory, verifies its size (363,085,824 bytes) and SHA-256
(`7b432bbc…5043f74e`, see `smolvlm2.ts`), and only then moves it into place.
A file that is already downloaded and verified returns `{ ok: true, already:
true }` without downloading again. An interrupted download is discarded, not
kept: the `litert-lm` CLI is known to reuse an incomplete cached file without
checking its size, so this module checks size and checksum itself every time.

The model directory defaults to `<data dir>/vision/smolvlm2` (the data dir
is `SANREMES_DATA_DIR`, else `~/.sanremes`). Override it with
`SANREMES_SMOLVLM2_DIR`. The Python side needs a Python with `litert-lm`
installed; the module looks for `SANREMES_SMOLVLM2_PYTHON`, then
`<model dir>/venv/bin/python`, then `python3`, then `python` on PATH, and
probes each with `import litert_lm`. Set the venv up with:

```
python3 -m venv <model dir>/venv
<model dir>/venv/bin/pip install litert-lm
```

The runtime is a Python package, not a system install, so the person (or the
installer, later) creates that venv; the module never installs anything
itself.

## What was measured on this VM (2026-11-29, 1.5 shared CPUs, 6 GB RAM, no GPU)

| Step | Time |
|---|---|
| `pip install litert-lm` | 41 s (litert-lm 0.20.0) |
| Model download (363 MB) | 2 min 15 s |
| Engine load (per describe call) | ~1.3 s |
| One describe call, end to end | 3.7–4.5 s |
| Peak memory of one describe call | ~790 MB RSS |

Verbatim test outputs (greedy decoding, repeat runs identical):

- EP6 cover, "Describe this picture in one sentence.": `An animated
  character holding a camera with the text "Episode 6" in the top left
  corner.`
- Train-station keyframe at 30 s, "Describe what is happening in this video
  frame in one sentence.": `A man in a dark coat is holding a book to a
  woman in a yellow coat.`

Both answers are usable but basic, and both have a real error: the cover's
"EPISODE 6" text is centred, not in the top left corner, and the frame shows
the woman holding the books while the man holds the umbrella — the model
swapped who holds what. Treat its answers as a rough caption, never as
ground truth, and never trust text it claims to read off a sign.

## Known limits

- The model sometimes invents text on signs. Its answers are basic, not
  deep reasoning, and it can misattribute who is doing what in a scene (seen
  in testing above).
- English only.
- One image per call. There is no video mode in this module: for a clip,
  describe a few extracted frames instead. The base model is a
  Video-Instruct checkpoint, but the LiteRT file used here exposes the image
  path only.
- The `litert-lm` CLI (`litert-lm run --prompt ...`) hung on this VM: no
  output in 600 s and near-zero CPU. The Python API (`import litert_lm`)
  works fine, so the module shells to the Python runner, never to the CLI.
- ONNX fallback: no clean generic ONNX checkpoint for this exact model was
  found. The only ONNX release is a fine-tune of the older SmolVLM-500M for
  in-browser use, not a drop-in for this model, so there is no ONNX path in
  this module. If LiteRT ever stops working, the fallback is the base model
  through Hugging Face Transformers on CPU, which was not tested here.
- The packaged server does not yet copy `smolvlm2-run.py` next to the
  bundled server (see `scripts/bundle-server.mjs`, which copies other
  assets the same way). Until that copy step exists, `smolVlm2Status`
  reports the runner as missing on packaged builds and describe refuses.
  Source runs are unaffected.
- `downloadModel`'s success path is not covered by the unit tests: it needs
  the real 363 MB download. Its failure paths (unreachable host, bad
  checksum) are tested with a stubbed fetch.

## Attribution

SmolVLM2 by Hugging Face (HuggingFaceTB/SmolVLM2-500M-Video-Instruct),
Apache-2.0. LiteRT-LM conversion by litert-community
(litert-community/SmolVLM2-500M), Apache-2.0. LiteRT-LM runtime by Google.
