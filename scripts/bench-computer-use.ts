#!/usr/bin/env -S node --experimental-strip-types
// The computer-use speed bench, on offline fixtures only: the real gate, batch and observation code run against a
// stub driver and a synthetic accessibility tree, never a live desktop or a real model. Prints one JSON object to
// stdout (and --out), and a short Markdown summary to stderr (and --md), so runs are comparable across machines.
//   node --experimental-strip-types scripts/bench-computer-use.ts [--iterations 5] [--driver-ms 5]
//     [--only turn-open-click-type,turn-stop-on-error,observe-frames,ground-targets] [--out FILE] [--md FILE]
// The numbers measure harness-side overhead on this machine. The baseline that matters is the same harness on the
// Windows laptop; see docs/verification/computer-use-speed.md.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { BENCH_TASK_IDS, renderMarkdown, runBench } from "../server/computer-use/bench.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({
  options: {
    iterations: { type: "string", default: "5" },
    "driver-ms": { type: "string", default: "5" },
    only: { type: "string" },
    out: { type: "string" },
    md: { type: "string" },
  },
});
const only = values.only === undefined ? undefined : values.only.split(",").map((id) => id.trim()).filter(Boolean);
if (only !== undefined) for (const id of only) if (!BENCH_TASK_IDS.includes(id)) throw new Error(`unknown task ${id}; task ids: ${BENCH_TASK_IDS.join(", ")}`);
let commit = "unknown";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
} catch { /* not a checkout */ }

const report = await runBench({ iterations: Number(values.iterations), driverMs: Number(values["driver-ms"]), only, commit });
const json = `${JSON.stringify(report, null, 2)}\n`;
if (values.out) writeFileSync(values.out, json);
process.stdout.write(json);
const markdown = renderMarkdown(report);
if (values.md) writeFileSync(values.md, markdown);
process.stderr.write(markdown);
