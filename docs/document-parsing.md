# Enhanced document parsing (LiteParse)

PDFs and images are parsed locally with LiteParse (`@llamaindex/liteparse`,
Apache-2.0) instead of the plain text layer: tables come back as Markdown
tables, headings survive as Markdown headings, and scanned pages are OCR'd.
The Markdown feeds the heading-aware RAG chunker directly
(`server/rag-chunk.ts` splits on headings), and every parsed document is
kept under `<data>/documents/` as a `document`-kind RAG source
(`server/rag-documents.ts`).

## Switching it on

Off by default. Settings → AI & models → Enhanced document parsing. The
switch alone enables LiteParse with its bundled Tesseract backend — no
download, no licence acceptance. The OCRia-nano-1 weights are a second,
separate opt-in on the same row: the licence summary is shown there, and
downloading them accepts it.

## Licence (OCRia-nano-1 weights)

The LiteParse library is Apache-2.0. The OCRia-nano-1 weights are under a
modified Open RAIL-M licence: free for personal use and for organisations
under $2M yearly revenue *and* under $2M total funding, and forbidden in a
competing document-parsing product at any size. That is why the weights are
never bundled in the repo or the installer: they are downloaded on demand
from Hugging Face into the LiteParse model directory
(`%LOCALAPPDATA%\liteparse\models` on Windows, `~/.cache/liteparse/models`
elsewhere, `LITEPARSE_MODEL_DIR` overrides) only after the person accepts
the licence in Settings. The full licence:
https://huggingface.co/llamaindex/OCRia-nano-1/blob/main/LICENSE

## Fallback chain

LiteParse+OCRia (accepted and downloaded) → LiteParse+Tesseract (always) →
unpdf (when LiteParse cannot load or parse). Each step down degrades
accuracy, never availability: a missing native module or a missing model
directory returns the caller to the unpdf path. An explicitly requested
OCRia parse with absent weights retries once as Tesseract. A first parse in
a process loads the ONNX models (seconds, once); later parses reuse the
loaded parser. Parses time out at 60s so a rogue document never stalls a
turn.

## Measured (local test, 2026-12-06, this VM)

Three generated fixtures, LiteParse 2.22.0 vs the unpdf path:

| Fixture | unpdf | LiteParse+Tesseract | LiteParse+OCRia-nano-1 |
| --- | --- | --- | --- |
| Born-digital, 3 pages | all lines, flat text | same lines + headings/lists | same |
| Table-heavy, 1 page | 0/31 cells structured (words present, no tables) | 21/21 + 10/10 cells in Markdown tables | 21/21 + 10/10 |
| Scanned, 2 pages | 0 words (hard fail) | all words, scrambled order (0.652 word ratio) | 0.996 word ratio, correct order |

Steady-state per-page time (in-process repeats, measured while a 4-thread
local model held a full CPU): born-digital 0.2s, table page 1.7s, scanned
1.4s — all under 2s. First parse in a fresh process costs 7–15s (model
load). Peak RSS 685 MB (OCRia, scanned), 259 MB (Tesseract), 100 MB
(unpdf) — all under 1 GB. The Electron load test (Electron 43.7.9, Linux
binary) loads the native module and parses end to end with no rebuild;
the Windows prebuild uses the same napi-rs mechanism.

## Limits

- Office files stay on mammoth / the ZIP reader / DuckDB: LiteParse needs
  LibreOffice for them, which is not acceptable on the target laptop.
- Charts are not extracted (no chart model); handwriting and heavily
  degraded scans stay weak.
- Parsed documents are keyed by attachment filename, which is a UUID for
  chat uploads — the stored title is the UUID, not the original name.
- Removing an attachment does not remove its parsed copy from
  `<data>/documents/`; the store is capped at 200 files (oldest pruned).
- The RAG turn path is not wired yet (`docs/rag.md`): parsed documents
  join the corpus the moment it is.
