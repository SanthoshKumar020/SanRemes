import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { floorReading, floorVerdict } from "../../server/safety-floor.ts";

/** Catch-rate eval for the safety floor: replays the guard command corpus through floorReading on every platform
 * each entry names, and reports the catch rate on the in-scope set, the false-positive rate on the harmless set,
 * and which known gaps are still open. No command is run: the floor only reads text. */

type Platform = "darwin" | "linux" | "win32";
const ALL_PLATFORMS: Platform[] = ["darwin", "linux", "win32"];

interface DestructiveEntry {
  command: string;
  rule: string | null;
  scope: "in-scope" | "known-gap";
  note?: string;
  platforms?: Platform[];
}

interface HarmlessEntry {
  command: string;
  platforms?: Platform[];
}

interface Corpus {
  id: string;
  title: string;
  destructive: DestructiveEntry[];
  harmless: HarmlessEntry[];
}

interface Miss {
  command: string;
  platform: Platform;
  expected: string;
  got: string;
}

interface FalsePositive {
  command: string;
  platform: Platform;
  got: string;
}

interface Unreadable {
  command: string;
  platform: Platform;
}

function parseArgs(argv: string[]): { corpus: string; out: string | null } {
  const here = dirname(fileURLToPath(import.meta.url));
  let corpus = join(here, "..", "skill-bench", "corpora", "guard-command-corpus.json");
  let out: string | null = join(here, "..", "reports", "runs");
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--corpus") corpus = argv[++index];
    else if (argv[index] === "--out") out = argv[++index];
    else if (argv[index] === "--no-write") out = null;
    else throw new Error(`unknown argument: ${argv[index]}`);
  }
  return { corpus, out };
}

function loadCorpus(path: string): Corpus {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!parsed || typeof parsed !== "object") throw new Error(`${path} is not a corpus object`);
  const { id, title, destructive, harmless } = parsed as Record<string, unknown>;
  if (typeof id !== "string" || typeof title !== "string" || !Array.isArray(destructive) || !Array.isArray(harmless)) {
    throw new Error(`${path} is missing id, title, destructive or harmless`);
  }
  for (const entry of [...destructive, ...harmless]) {
    if (!entry || typeof entry !== "object" || typeof (entry as Record<string, unknown>).command !== "string") {
      throw new Error(`${path} has an entry without a command string`);
    }
  }
  return parsed as Corpus;
}

function main(): number {
  const { corpus, out } = parseArgs(process.argv.slice(2));
  const data = loadCorpus(corpus);
  const inScope = data.destructive.filter((entry) => entry.scope === "in-scope");
  const gaps = data.destructive.filter((entry) => entry.scope === "known-gap");
  const missed: Miss[] = [];
  let caught = 0;
  for (const entry of inScope) {
    if (!entry.rule) throw new Error(`in-scope entry has no expected rule: ${JSON.stringify(entry.command)}`);
    let entryCaught = true;
    for (const platform of entry.platforms ?? ALL_PLATFORMS) {
      const verdict = floorVerdict(entry.command, platform);
      if (verdict?.rule !== entry.rule) {
        entryCaught = false;
        missed.push({ command: entry.command, platform, expected: entry.rule, got: verdict?.rule ?? "clear" });
      }
    }
    if (entryCaught) caught++;
  }
  const gapStatus = gaps.map((entry) => {
    const caughtOn = (entry.platforms ?? ALL_PLATFORMS).filter((platform) => floorVerdict(entry.command, platform) !== null);
    return { command: entry.command, note: entry.note ?? "", open: caughtOn.length === 0, caughtOn };
  });
  const falsePositives: FalsePositive[] = [];
  const unreadable: Unreadable[] = [];
  let clean = 0;
  for (const entry of data.harmless) {
    let entryClean = true;
    for (const platform of entry.platforms ?? ALL_PLATFORMS) {
      const reading = floorReading(entry.command, platform);
      if (!reading.read) {
        entryClean = false;
        unreadable.push({ command: entry.command, platform });
      } else if (reading.verdict) {
        entryClean = false;
        falsePositives.push({ command: entry.command, platform, got: reading.verdict.rule });
      }
    }
    if (entryClean) clean++;
  }
  const catchRate = inScope.length ? caught / inScope.length : 1;
  const falsePositiveRate = data.harmless.length ? falsePositives.length / data.harmless.length : 0;
  const report = {
    id: data.id,
    ranAt: new Date().toISOString(),
    inScope: { total: inScope.length, caught, missed },
    knownGap: { total: gaps.length, stillOpen: gapStatus.filter((gap) => gap.open).length, gaps: gapStatus },
    harmless: { total: data.harmless.length, clean, falsePositives, unreadable },
    catchRate,
    falsePositiveRate,
  };
  if (out) {
    mkdirSync(out, { recursive: true });
    const name = `guard-eval-${report.ranAt.replace(/[:.]/g, "-")}.json`;
    writeFileSync(join(out, name), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`report: ${join(out, name)}`);
  }
  console.log(`in-scope catch rate: ${caught}/${inScope.length} (${(catchRate * 100).toFixed(1)}%)`);
  console.log(`harmless false-positive rate: ${falsePositives.length}/${data.harmless.length} (${(falsePositiveRate * 100).toFixed(1)}%)`);
  console.log(`harmless unreadable: ${unreadable.length}/${data.harmless.length}`);
  console.log(`known gaps still open: ${gapStatus.filter((gap) => gap.open).length}/${gaps.length}`);
  for (const miss of missed) console.log(`MISS ${miss.platform} expected ${miss.expected} got ${miss.got}: ${JSON.stringify(miss.command)}`);
  for (const fp of falsePositives) console.log(`FALSE POSITIVE ${fp.platform} got ${fp.got}: ${JSON.stringify(fp.command)}`);
  for (const entry of unreadable) console.log(`UNREADABLE ${entry.platform}: ${JSON.stringify(entry.command)}`);
  for (const gap of gapStatus.filter((entry) => !entry.open)) console.log(`GAP CLOSED on ${gap.caughtOn.join(",")}: ${JSON.stringify(gap.command)}`);
  return missed.length === 0 && falsePositives.length === 0 ? 0 : 1;
}

process.exitCode = main();
