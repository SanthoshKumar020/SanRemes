/**
 * Vote-verify measurement harness. Runs the frozen VV01-VV12 code-task set
 * through two arms on the same tasks: (a) single-shot generation, (b) vote@3
 * with the repair loop from `server/agent-patterns/vote-verify.ts`. The brain
 * is the local qwen3:4b via llama-server (see the pre-registration in
 * ~/workspace/vote-verify-build-notes.md); verification is `node --test` in a
 * fresh temp dir per candidate, never a model judgement.
 *
 * Usage (llama-server must already be running on port 11435):
 *   node --experimental-strip-types evals/vote-verify/run.ts [--arm single|vote|both] [--only VV01,VV05] [--smoke]
 * Results append to $VOTE_VERIFY_RESULTS (default ~/workspace/vote-verify-results);
 * completed task+arm pairs are skipped, so an interrupted run resumes.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir, appendFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { extractCodeBlock, runVoteVerify, type Verification } from "../../server/agent-patterns/vote-verify.ts";
import { VOTE_VERIFY_TASKS, type VoteVerifyEvalTask } from "./tasks.ts";

const execFileAsync = promisify(execFile);

const LLAMA_URL = process.env["VOTE_VERIFY_LLAMA_URL"] ?? "http://127.0.0.1:11435/v1/chat/completions";
const MODEL = "qwen3";
const MAX_TOKENS = 500;
const SINGLE_TEMPERATURE = 0;
const VERIFY_TIMEOUT_MS = 30_000;
const MODEL_TIMEOUT_MS = 900_000;

const RESULTS_DIR = process.env["VOTE_VERIFY_RESULTS"] ?? join(homedir(), "workspace", "vote-verify-results");
const RESULTS_FILE = join(RESULTS_DIR, "results.json");
const LEDGER_FILE = join(RESULTS_DIR, "ledger.jsonl");

interface TaskArmResult {
  task: string;
  arm: "single" | "vote";
  passed: boolean;
  roundsUsed: number | null;
  generations: number;
  verifications: number;
  promptTokens: number;
  completionTokens: number;
  wallMs: number;
  startedAt: string;
  finishedAt: string;
}

interface ModelCall {
  task: string;
  arm: string;
  round: number;
  temperature: number;
  promptTokens: number;
  completionTokens: number;
  wallMs: number;
  at: string;
}

/** Plain HTTP POST: unlike the global fetch, this carries no 300 s headers timeout, which fired while the local server was CPU-starved. */
function postChat(body: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(LLAMA_URL);
    const req = httpRequest(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.setTimeout(MODEL_TIMEOUT_MS, () => req.destroy(new Error(`llama request timed out after ${MODEL_TIMEOUT_MS}ms`)));
    req.on("error", reject);
    req.end(body);
  });
}

async function callModel(taskId: string, arm: string, round: number, prompt: string, temperature: number): Promise<{ code: string; promptTokens: number; completionTokens: number }> {
  const started = Date.now();
  const body = JSON.stringify({
    model: MODEL,
    messages: [
      { role: "system", content: "You are a JavaScript programmer. Reply with code only." },
      { role: "user", content: prompt },
    ],
    temperature,
    max_tokens: MAX_TOKENS,
    stream: false,
  });
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const { status, text } = await postChat(body);
      if (status < 200 || status >= 300) throw new Error(`llama-server HTTP ${status}`);
      const data = JSON.parse(text) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = data.choices?.[0]?.message?.content ?? "";
      const call: ModelCall = {
        task: taskId,
        arm,
        round,
        temperature,
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        wallMs: Date.now() - started,
        at: new Date().toISOString(),
      };
      await appendFile(LEDGER_FILE, `${JSON.stringify(call)}\n`);
      return { code: extractCodeBlock(content), promptTokens: call.promptTokens, completionTokens: call.completionTokens };
    } catch (error) {
      lastError = error;
      console.error(`model call ${taskId}/${arm} attempt ${attempt} failed: ${error instanceof Error ? error.message : String(error)}`);
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function verifyCode(code: string, testSource: string): Promise<Verification> {
  const dir = await mkdtemp(join(tmpdir(), "vv-verify-"));
  try {
    await writeFile(join(dir, "solution.js"), code);
    await writeFile(join(dir, "solution.test.js"), testSource);
    try {
      const { stdout, stderr } = await execFileAsync("node", ["--test", "solution.test.js"], {
        cwd: dir,
        timeout: VERIFY_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
      });
      return { passed: true, output: `${stdout}\n${stderr}`.slice(-2000) };
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string; killed?: boolean; code?: number | null };
      const output = `${failure.stdout ?? ""}\n${failure.stderr ?? ""}`.trim();
      return {
        passed: false,
        output: (failure.killed ? "verifier timed out\n" : "") + output.slice(-2000),
      };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function loadResults(): Promise<TaskArmResult[]> {
  try {
    return JSON.parse(await readFile(RESULTS_FILE, "utf8")) as TaskArmResult[];
  } catch {
    return [];
  }
}

async function saveResults(results: readonly TaskArmResult[]): Promise<void> {
  await mkdir(RESULTS_DIR, { recursive: true });
  await writeFile(RESULTS_FILE, `${JSON.stringify(results, null, 2)}\n`);
}

function parseArgs(): { arm: "single" | "vote" | "both"; only: Set<string> | null } {
  const args = process.argv.slice(2);
  let arm: "single" | "vote" | "both" = "both";
  let only: Set<string> | null = null;
  for (const arg of args) {
    if (arg.startsWith("--arm=")) {
      const value = arg.slice("--arm=".length);
      if (value === "single" || value === "vote" || value === "both") arm = value;
    } else if (arg.startsWith("--only=")) {
      only = new Set(arg.slice("--only=".length).split(",").map((item) => item.trim()));
    } else if (arg === "--smoke") {
      only = new Set(["VV01"]);
    }
  }
  return { arm, only };
}

function summarize(results: readonly TaskArmResult[], arm: "single" | "vote"): void {
  const rows = results.filter((row) => row.arm === arm);
  if (rows.length === 0) return;
  const passed = rows.filter((row) => row.passed).length;
  const promptTokens = rows.reduce((sum, row) => sum + row.promptTokens, 0);
  const completionTokens = rows.reduce((sum, row) => sum + row.completionTokens, 0);
  const wallMs = rows.reduce((sum, row) => sum + row.wallMs, 0);
  const rounds = rows.map((row) => row.roundsUsed ?? 0);
  console.log(`\n[${arm}] ${passed}/${rows.length} passed (${((passed / rows.length) * 100).toFixed(1)}%)`);
  console.log(`[${arm}] tokens: prompt ${promptTokens} + completion ${completionTokens} = ${promptTokens + completionTokens}`);
  console.log(`[${arm}] wall: ${(wallMs / 1000).toFixed(0)}s total, ${(wallMs / rows.length / 1000).toFixed(0)}s mean per task`);
  console.log(`[${arm}] generations: ${rows.reduce((sum, row) => sum + row.generations, 0)}, verifications: ${rows.reduce((sum, row) => sum + row.verifications, 0)}`);
  if (arm === "vote") {
    const distribution = new Map<number, number>();
    for (const round of rounds) distribution.set(round, (distribution.get(round) ?? 0) + 1);
    console.log(`[${arm}] rounds used: ${[...distribution.entries()].sort((a, b) => a[0] - b[0]).map(([round, count]) => `${round}r x${count}`).join(", ")}`);
  }
}

async function runSingle(task: VoteVerifyEvalTask): Promise<TaskArmResult> {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const generated = await callModel(task.id, "single", 1, task.prompt, SINGLE_TEMPERATURE);
  const verification = await verifyCode(generated.code, task.test);
  return {
    task: task.id,
    arm: "single",
    passed: verification.passed,
    roundsUsed: null,
    generations: 1,
    verifications: 1,
    promptTokens: generated.promptTokens,
    completionTokens: generated.completionTokens,
    wallMs: Date.now() - started,
    startedAt,
    finishedAt: new Date().toISOString(),
  };
}

async function runVote(task: VoteVerifyEvalTask): Promise<TaskArmResult> {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  let generations = 0;
  const result = await runVoteVerify({
    task: task.prompt,
    generate: async (prompt, temperature) => {
      generations += 1;
      return callModel(task.id, "vote", Math.ceil(generations / 3), prompt, temperature);
    },
    verify: (code) => verifyCode(code, task.test),
  });
  return {
    task: task.id,
    arm: "vote",
    passed: result.passed,
    roundsUsed: result.roundsUsed,
    generations: result.generations,
    verifications: result.verifications,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    wallMs: Date.now() - started,
    startedAt,
    finishedAt: new Date().toISOString(),
  };
}

async function main(): Promise<void> {
  const { arm, only } = parseArgs();
  await mkdir(RESULTS_DIR, { recursive: true });
  const results = await loadResults();
  const done = new Set(results.map((row) => `${row.task}:${row.arm}`));
  const tasks = VOTE_VERIFY_TASKS.filter((task) => only === null || only.has(task.id));
  console.log(`vote-verify measurement: ${tasks.length} tasks, arm=${arm}, model=${MODEL} via ${LLAMA_URL}`);
  console.log(`results: ${RESULTS_FILE} (${results.length} task-arm pairs already recorded)`);
  for (const task of tasks) {
    if ((arm === "single" || arm === "both") && !done.has(`${task.id}:single`)) {
      console.log(`\n${task.id} single-shot...`);
      const row = await runSingle(task);
      results.push(row);
      await saveResults(results);
      console.log(`${task.id} single-shot: ${row.passed ? "PASS" : "FAIL"} (${(row.wallMs / 1000).toFixed(0)}s, ${row.promptTokens + row.completionTokens} tokens)`);
    }
    if ((arm === "vote" || arm === "both") && !done.has(`${task.id}:vote`)) {
      console.log(`\n${task.id} vote@3...`);
      const row = await runVote(task);
      results.push(row);
      await saveResults(results);
      console.log(`${task.id} vote@3: ${row.passed ? "PASS" : "FAIL"} in ${row.roundsUsed} round(s) (${(row.wallMs / 1000).toFixed(0)}s, ${row.promptTokens + row.completionTokens} tokens, ${row.generations} generations)`);
    }
  }
  summarize(results, "single");
  summarize(results, "vote");
  const single = results.filter((row) => row.arm === "single");
  const vote = results.filter((row) => row.arm === "vote");
  if (single.length > 0 && vote.length > 0 && single.length === vote.length) {
    const singleRate = single.filter((row) => row.passed).length / single.length;
    const voteRate = vote.filter((row) => row.passed).length / vote.length;
    const gap = (voteRate - singleRate) * 100;
    const singleTokens = single.reduce((sum, row) => sum + row.promptTokens + row.completionTokens, 0);
    const voteTokens = vote.reduce((sum, row) => sum + row.promptTokens + row.completionTokens, 0);
    console.log(`\nVERDICT (threshold: vote beats single by >= 5pp, or matches at lower cost): gap ${gap >= 0 ? "+" : ""}${gap.toFixed(1)}pp, tokens single ${singleTokens} vs vote ${voteTokens}`);
    console.log(gap >= 5 || (voteRate >= singleRate && voteTokens < singleTokens) ? "KEEP" : "DISCARD");
  }
}

await main();
