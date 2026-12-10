// Verifies every ready-made template and writes server/template-verification-report.json.
// Offline layers (static, routing, prompt) run in-process; the dry-run layer boots a
// disposable fixture server per batch (one workspace holds at most 100 bots, so the 322
// templates run in batches of 90) and, per template, creates a bot from the template,
// applies its soul, sends its first "try asking" prompt, and checks the turn settles with
// a non-empty reply and the soul reached the model. Fake engine, no live model, no user data.
//
//   node --experimental-strip-types scripts/verify-templates.mts [--smoke N] [--only id,...]
//     [--resume] [--offline]
//
// --smoke N runs the first N templates; --only runs the named ids; --resume reuses passing
// results from the existing report and dry-runs only the rest; --offline skips the dry-run
// layer. Exit code 1 while any template or collection check fails.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

register("./auto-pick-alias-hooks.mts", import.meta.url);

const { READY_BOTS } = await import("../src/lib/ready-bots.ts");
const { launchVerificationServer, runControlOmb } = await import("./control-sanremes.ts");
const {
  allTemplatesHash,
  collectionChecks,
  soulSnippet,
  summarizeResults,
  templatePasses,
  verifyTemplatesOffline,
} = await import("../server/template-verification.ts");
import type {
  TemplateCheck,
  TemplateVerificationReport,
  TemplateVerificationResult,
} from "../server/template-verification.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const jsonPath = join(root, "server", "template-verification-report.json");
const mdPath = join(root, "server", "template-verification-report.md");

// One workspace holds at most 100 bots, so the dry-run restarts the fixture in batches.
const DRY_RUN_BATCH_SIZE = 90;

const SCOPE = "Offline verification only. The dry-run layer proves each template creates a bot, "
  + "applies its soul, and completes a turn end to end against a fake engine; it does NOT prove "
  + "a live model's answer is correct, good, or complete. Live-model correctness cannot be "
  + "verified offline and is never claimed here.";

function flag(name: string): string | undefined {
  const eq = process.argv.find((entry) => entry.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const index = process.argv.indexOf(name);
  if (index >= 0 && index + 1 < process.argv.length) return process.argv[index + 1];
  return undefined;
}

function commit(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function version(): string {
  return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function dryRunTemplate(
  bot: (typeof READY_BOTS)[number],
  baseUrl: string,
  dumpPath: string,
): Promise<{ checks: TemplateCheck[]; dryRunMs: number }> {
  const started = Date.now();
  const checks: TemplateCheck[] = [];
  const fail = (name: string, detail: string) => {
    checks.push({ layer: "dry-run", name, pass: false, detail });
    return { checks, dryRunMs: Date.now() - started };
  };
  const ok = (name: string, detail: string) => checks.push({ layer: "dry-run", name, pass: true, detail });

  let botId: string;
  try {
    const created = (await runControlOmb(["new-bot", "--name", bot.name, "--title", bot.title, "--url", baseUrl])) as {
      bot?: { id?: string };
    };
    if (!created.bot?.id) return fail("bot-created", "new-bot returned no bot id");
    botId = created.bot.id;
    ok("bot-created", `bot ${botId} created from the template`);
  } catch (error) {
    return fail("bot-created", errorMessage(error));
  }

  try {
    const res = await fetch(`${baseUrl}/api/bots/${botId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ description: bot.description, soul: bot.soul }),
    });
    if (!res.ok) return fail("profile-applied", `PATCH /api/bots/${botId} answered ${res.status}`);
    ok("profile-applied", "title, description, and soul applied to the bot");
  } catch (error) {
    return fail("profile-applied", errorMessage(error));
  }

  let replyText = "";
  try {
    const ran = (await runControlOmb([
      "run", "--bot", botId, "--text", bot.tryAsking[0]!, "--wait", "turn", "--timeout", "30", "--url", baseUrl,
    ])) as { ok?: boolean; reply?: { text?: string }; reason?: string };
    if (ran.ok !== true) return fail("turn-settled", `turn did not settle: ${ran.reason ?? "no reason given"}`);
    ok("turn-settled", "turn settled");
    replyText = ran.reply?.text?.trim() ?? "";
    if (!replyText) return fail("reply-non-empty", "turn settled with no reply text");
    ok("reply-non-empty", `reply received (${replyText.length} chars)`);
  } catch (error) {
    return fail("turn-settled", errorMessage(error));
  }

  try {
    if (!existsSync(dumpPath)) return fail("soul-reached-model", "fake engine wrote no dump for the turn");
    const dump = JSON.parse(readFileSync(dumpPath, "utf8")) as { systemPrompt?: string };
    const snippet = soulSnippet(bot);
    if (!dump.systemPrompt?.includes(snippet)) {
      return fail("soul-reached-model", "the soul's text is missing from the dumped system prompt");
    }
    ok("soul-reached-model", "the soul's text reached the model in the system prompt");
  } catch (error) {
    return fail("soul-reached-model", errorMessage(error));
  }

  return { checks, dryRunMs: Date.now() - started };
}

function markdownReport(report: TemplateVerificationReport): string {
  const lines = [
    "# Template verification report",
    "",
    `Generated ${report.generatedAt} at commit ${report.commit}, version ${report.version}.`,
    "",
    report.scope,
    "",
    `## Summary — ${report.summary.passed} of ${report.summary.total} templates pass`,
    "",
    "| Source | Passed | Total |",
    "| --- | ---: | ---: |",
    ...Object.entries(report.summary.bySource).map(([source, counts]) => `| ${source} | ${counts.passed} | ${counts.total} |`),
    "",
    "| Layer | Passed | Total |",
    "| --- | ---: | ---: |",
    ...Object.entries(report.summary.byLayer).map(([layer, counts]) => `| ${layer} | ${counts.passed} | ${counts.total} |`),
    "",
  ];
  if (report.failures.length === 0) {
    lines.push("No failing templates.", "");
  } else {
    lines.push("## Failures", "");
    for (const failure of report.failures) {
      lines.push(`### ${failure.id} (${failure.source})`, "");
      for (const entry of failure.failedChecks) {
        lines.push(`- [${entry.layer}] ${entry.name}: ${entry.detail}`);
      }
      lines.push("");
    }
  }
  lines.push("## Collection checks", "");
  for (const entry of report.collectionChecks) {
    lines.push(`- ${entry.pass ? "pass" : "FAIL"} ${entry.name}: ${entry.detail}`);
  }
  lines.push("", "Re-run with `node --experimental-strip-types scripts/verify-templates.mts`.");
  return `${lines.join("\n")}\n`;
}

const smoke = flag("--smoke") ? Number(flag("--smoke")) : undefined;
const only = flag("--only")?.split(",").map((entry) => entry.trim()).filter(Boolean);
const resume = process.argv.includes("--resume");
const offline = process.argv.includes("--offline");

let selected = READY_BOTS;
if (only) selected = READY_BOTS.filter((bot) => only.includes(bot.id));
if (smoke !== undefined) selected = selected.slice(0, smoke);
if (selected.length === 0) throw new Error("no templates selected");

const previous = resume && existsSync(jsonPath)
  ? (JSON.parse(readFileSync(jsonPath, "utf8")) as TemplateVerificationReport)
  : undefined;
const previousById = new Map(previous?.results.map((result) => [result.id, result]) ?? []);

const offlineResults = verifyTemplatesOffline(selected);
const results: TemplateVerificationResult[] = [];
for (const offlineResult of offlineResults) {
  const bot = selected.find((candidate) => candidate.id === offlineResult.id)!;
  const reused = previousById.get(bot.id);
  const reusable = reused?.pass === true
    && reused.checks.some((entry) => entry.layer === "dry-run" && entry.pass)
    && JSON.stringify(reused.checks.filter((entry) => entry.layer !== "dry-run")) === JSON.stringify(offlineResult.checks);
  if (reusable) {
    results.push(reused);
    continue;
  }
  results.push({ ...offlineResult, checks: [...offlineResult.checks] });
}

if (!offline) {
  const pending = results.filter((result) => !result.checks.some((entry) => entry.layer === "dry-run"));
  let done = results.length - pending.length;
  for (let start = 0; start < pending.length; start += DRY_RUN_BATCH_SIZE) {
    const batch = pending.slice(start, start + DRY_RUN_BATCH_SIZE);
    const fixture = await launchVerificationServer();
    try {
      for (const result of batch) {
        const bot = selected.find((candidate) => candidate.id === result.id)!;
        const { checks, dryRunMs } = await dryRunTemplate(bot, fixture.info.url, fixture.fixtureDumpPath);
        result.checks = [...result.checks, ...checks];
        result.dryRunMs = dryRunMs;
        result.pass = templatePasses(result.checks);
        done += 1;
        process.stdout.write(`\r${done}/${results.length} dry-run: ${bot.id} ${result.pass ? "pass" : "FAIL"}`);
      }
    } finally {
      await fixture.close();
    }
  }
  process.stdout.write("\n");
} else {
  for (const result of results) result.pass = templatePasses(result.checks);
}

const summary = summarizeResults(results);
const failures = results
  .filter((result) => !result.pass)
  .map((result) => ({
    id: result.id,
    source: result.source,
    failedChecks: result.checks.filter((entry) => !entry.pass),
  }));
const report: TemplateVerificationReport = {
  generatedAt: new Date().toISOString(),
  commit: commit(),
  version: version(),
  scope: SCOPE,
  templateCount: READY_BOTS.length,
  templateHash: allTemplatesHash(),
  collectionChecks: collectionChecks(),
  summary,
  failures,
  results,
};

writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(mdPath, markdownReport(report));

const collectionFailed = report.collectionChecks.filter((entry) => !entry.pass);
console.log(`templates: ${summary.passed}/${summary.total} pass (${summary.failed} fail)`);
for (const [layer, counts] of Object.entries(summary.byLayer)) {
  console.log(`  ${layer}: ${counts.passed}/${counts.total} checks pass`);
}
if (failures.length > 0) {
  console.log("failing templates:");
  for (const failure of failures) console.log(`  ${failure.id}: ${failure.failedChecks.map((entry) => entry.name).join(", ")}`);
}
if (collectionFailed.length > 0) {
  console.log("failing collection checks:");
  for (const entry of collectionFailed) console.log(`  ${entry.name}: ${entry.detail}`);
}
console.log(`report: server/template-verification-report.json (+ .md)`);
process.exitCode = summary.failed > 0 || collectionFailed.length > 0 ? 1 : 0;
