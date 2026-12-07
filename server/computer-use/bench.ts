import { ObservationCoordinator } from "../computer-observation.ts";
import { actionForCall, guardedExecuteBatch, guardedExecuteTool, type TargetDescriber, type TargetDescription } from "./driver.ts";
import { ComputerUseGate } from "./gate.ts";
import { ComputerUsePermissions } from "./permissions.ts";
import type { ToolContext } from "../browser/dispatch.ts";
import type { ToolResult } from "../browser/shape.ts";
import type { Tab } from "../browser/tabs.ts";
import type { ToolCall } from "../browser/tools.ts";

export const BENCH_VERSION = 1;

export const FIXTURE_PAGE = "https://example.com/page";

export const OBSERVE_FRAMES = ["initial", "initial", "after-click", "after-click", "after-submit", "after-submit", "after-submit"] as const;

export interface TimingStats {
  median: number;
  p95: number;
  min: number;
  max: number;
}

export interface TaskResult {
  id: string;
  name: string;
  iterations: number;
  wallMs: TimingStats;
  agentMs: TimingStats | null;
  envMs: TimingStats | null;
  describeMs: TimingStats | null;
  counts: Record<string, number>;
  modelCostUsd: number | null;
  modelTokens: number | null;
  notes: string;
}

export interface BenchReport {
  meta: {
    tool: string;
    version: number;
    commit: string;
    date: string;
    node: string;
    platform: string;
    iterations: number;
    driverMs: number;
    mode: "fixture";
  };
  tasks: TaskResult[];
  totals: { wallMsMedian: number; agentMsMedian: number | null; envMsMedian: number | null };
}

export interface BenchOptions {
  iterations?: number;
  driverMs?: number;
  only?: readonly string[];
  commit?: string;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function summarize(samples: readonly number[]): TimingStats {
  if (samples.length === 0) return { median: NaN, p95: NaN, min: NaN, max: NaN };
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;
  return { median: round1(sorted[Math.floor(sorted.length / 2)]!), p95: round1(at(95)), min: round1(sorted[0]!), max: round1(sorted.at(-1)!) };
}

function summarizeOrNull(samples: readonly number[]): TimingStats | null {
  return samples.length ? summarize(samples) : null;
}

interface A11yNode {
  ref: string;
  role: string;
  label?: string;
  fieldType?: string;
  hints?: string[];
}

const A11Y_TREE: readonly A11yNode[] = [
  { ref: "e1", role: "banner", label: "Example store" },
  { ref: "e2", role: "navigation", label: "Main menu" },
  { ref: "e3", role: "textbox", label: "Search", fieldType: "text", hints: ["search"] },
  { ref: "e4", role: "button", label: "Search" },
  { ref: "e5", role: "link", label: "Home" },
  { ref: "e6", role: "link", label: "Catalogue" },
  { ref: "e7", role: "link", label: "About" },
  { ref: "e8", role: "heading", label: "Featured" },
  { ref: "e9", role: "combobox", label: "Country", fieldType: "select", hints: ["country"] },
  { ref: "e10", role: "textbox", label: "Email", fieldType: "email", hints: ["email"] },
  { ref: "e11", role: "textbox", label: "Password", fieldType: "password", hints: ["password"] },
  { ref: "e12", role: "button", label: "View details" },
  { ref: "e13", role: "button", label: "Add to cart" },
  { ref: "e14", role: "button", label: "Checkout" },
  { ref: "e15", role: "img", label: "Product photo" },
  { ref: "e16", role: "link", label: "Reviews" },
  { ref: "e17", role: "button", label: "Show more" },
  { ref: "e18", role: "checkbox", label: "Gift wrap" },
  { ref: "e19", role: "textbox", label: "Quantity", fieldType: "number", hints: ["quantity"] },
  { ref: "e20", role: "button", label: "Apply coupon" },
  { ref: "e21", role: "link", label: "Shipping" },
  { ref: "e22", role: "link", label: "Returns" },
  { ref: "e23", role: "button", label: "Save for later" },
  { ref: "e24", role: "heading", label: "Details" },
  { ref: "e25", role: "textbox", label: "First name", fieldType: "text", hints: ["given-name"] },
  { ref: "e26", role: "textbox", label: "Last name", fieldType: "text", hints: ["family-name"] },
  { ref: "e27", role: "textbox", label: "Address", fieldType: "text", hints: ["street-address"] },
  { ref: "e28", role: "textbox", label: "City", fieldType: "text", hints: ["address-level2"] },
  { ref: "e29", role: "textbox", label: "Postcode", fieldType: "text", hints: ["postal-code"] },
  { ref: "e30", role: "button", label: "Continue" },
  { ref: "e31", role: "button", label: "Back" },
  { ref: "e32", role: "link", label: "Privacy" },
  { ref: "e33", role: "link", label: "Terms" },
  { ref: "e34", role: "button", label: "Sign in" },
  { ref: "e35", role: "button", label: "Create account" },
  { ref: "e36", role: "heading", label: "Your order" },
  { ref: "e37", role: "row", label: "Subtotal" },
  { ref: "e38", role: "row", label: "Delivery" },
  { ref: "e39", role: "row", label: "Total" },
  { ref: "e40", role: "button", label: "Place order" },
  { ref: "e41", role: "link", label: "Help" },
  { ref: "e42", role: "button", label: "Close" },
  { ref: "e43", role: "dialog", label: "Confirm" },
  { ref: "e44", role: "button", label: "Yes, delete" },
  { ref: "e45", role: "button", label: "Cancel" },
  { ref: "e46", role: "textbox", label: "Notes", fieldType: "text", hints: ["notes"] },
  { ref: "e47", role: "button", label: "Send" },
  { ref: "e48", role: "status", label: "Saved" },
];

class SplitTimer {
  envMs = 0;
  describeMs = 0;

  async timeEnv<T>(work: () => Promise<T>): Promise<T> {
    const at = performance.now();
    try {
      return await work();
    } finally {
      this.envMs += performance.now() - at;
    }
  }

  async timeDescribe<T>(work: () => Promise<T>): Promise<T> {
    const at = performance.now();
    try {
      return await work();
    } finally {
      this.describeMs += performance.now() - at;
    }
  }
}

function fakeTab(id: string, url: string): Tab {
  return { id, page: { url: () => url } } as unknown as Tab;
}

function fakeContext(tabs: Record<string, Tab>, active: Tab | null): ToolContext {
  return {
    tabs: { get: (id: string) => tabs[id] },
    active: () => active,
  } as unknown as ToolContext;
}

function grantedGate(): ComputerUseGate {
  const permissions = new ComputerUsePermissions();
  permissions.grant(FIXTURE_PAGE);
  return new ComputerUseGate(permissions);
}

interface TurnFixture {
  context: ToolContext;
  gate: ComputerUseGate;
  run: (context: ToolContext, call: ToolCall) => Promise<ToolResult>;
  describe: TargetDescriber;
  screenshot: () => Promise<ToolResult>;
  calls: () => number;
}

function treeDescriber(timer: SplitTimer): TargetDescriber {
  return async (_tab, target) =>
    timer.timeDescribe(async () => {
      if (target === null) {
        const focused = A11Y_TREE.find((node) => node.fieldType === "text");
        return focused ? { label: focused.label, fieldType: focused.fieldType, fieldHints: focused.hints } : null;
      }
      const node = A11Y_TREE.find((entry) => entry.ref === target.ref);
      if (!node) return null;
      const description: TargetDescription = {};
      if (node.label !== undefined) description.label = node.label;
      if (node.fieldType !== undefined) description.fieldType = node.fieldType;
      if (node.hints !== undefined) description.fieldHints = node.hints;
      return description;
    });
}

function turnFixture(timer: SplitTimer, driverMs: number, failAt?: number): TurnFixture {
  const context = fakeContext({}, fakeTab("t1", FIXTURE_PAGE));
  const gate = grantedGate();
  let calls = 0;
  const run = async (_context: ToolContext, call: ToolCall): Promise<ToolResult> =>
    timer.timeEnv(async () => {
      calls += 1;
      if (driverMs > 0) await new Promise((resolve) => setTimeout(resolve, driverMs));
      if (failAt !== undefined && calls === failAt) return { content: [{ type: "text", text: "broke" }], isError: true };
      if (call.name === "agent_browser_screenshot") return { content: [{ type: "image", data: "aGVsbG8=", mimeType: "image/png" }] };
      return { content: [{ type: "text", text: "ran" }] };
    });
  const describe = treeDescriber(timer);
  const screenshot = () => guardedExecuteTool(context, { name: "agent_browser_screenshot", input: {} }, gate, run, describe);
  return { context, gate, run, describe, screenshot, calls: () => calls };
}

interface Iteration {
  wallMs: number;
  agentMs: number | null;
  envMs: number | null;
  describeMs: number | null;
  counts: Record<string, number>;
}

async function runTurn(timer: SplitTimer, driverMs: number, failAt?: number): Promise<Iteration> {
  const fixture = turnFixture(timer, driverMs, failAt);
  const calls: ToolCall[] = [
    { name: "agent_browser_open", input: { url: FIXTURE_PAGE } },
    { name: "agent_browser_click", input: { ref: "e12" } },
    { name: "agent_browser_type", input: { ref: "e3", text: "hello" } },
    { name: "agent_browser_press", input: { key: "Enter" } },
  ];
  const started = performance.now();
  const { results, stopped } = await guardedExecuteBatch(fixture.context, calls, fixture.gate, fixture.screenshot, fixture.run, fixture.describe);
  const wallMs = performance.now() - started;
  const screenshots = results.reduce((sum, result) => sum + result.content.filter((part) => part.type === "image").length, 0);
  return {
    wallMs,
    agentMs: wallMs - timer.envMs,
    envMs: timer.envMs,
    describeMs: timer.describeMs,
    counts: { calls: fixture.calls(), results: results.length, screenshots, gateDecisions: fixture.gate.history().length, stopped: stopped ? 1 : 0 },
  };
}

async function runObserve(): Promise<Iteration> {
  const coordinator = new ObservationCoordinator();
  const started = performance.now();
  for (const [index, frame] of OBSERVE_FRAMES.entries()) {
    if (index === 1 || index === 2 || index === 4) coordinator.noteAction();
    coordinator.observeFrame(frame, null);
  }
  const wallMs = performance.now() - started;
  const metrics = coordinator.metrics;
  if (metrics.screenshotsCaptured !== OBSERVE_FRAMES.length || metrics.screenshotsSentToModel >= metrics.screenshotsCaptured) {
    throw new Error("observation fixture failed to capture every frame or suppress a duplicate");
  }
  return {
    wallMs,
    agentMs: null,
    envMs: null,
    describeMs: null,
    counts: {
      frames: OBSERVE_FRAMES.length,
      screenshotsCaptured: metrics.screenshotsCaptured,
      screenshotsSentToModel: metrics.screenshotsSentToModel,
      computerActions: metrics.computerActions,
    },
  };
}

async function runGround(timer: SplitTimer): Promise<Iteration> {
  const context = fakeContext({}, fakeTab("t1", FIXTURE_PAGE));
  const describe = treeDescriber(timer);
  const calls: ToolCall[] = [
    { name: "agent_browser_click", input: { ref: "e12" } },
    { name: "agent_browser_fill", input: { ref: "e3", text: "hello", submit: true } },
    { name: "agent_browser_type", input: { text: "hello" } },
    { name: "agent_browser_select", input: { ref: "e9", values: ["GB"] } },
    { name: "agent_browser_hover", input: { ref: "e7" } },
    { name: "agent_browser_drag", input: { from: { ref: "e12" }, to: { x: 10, y: 20 } } },
  ];
  const started = performance.now();
  for (const call of calls) await actionForCall(context, call, describe);
  const wallMs = performance.now() - started;
  return { wallMs, agentMs: wallMs, envMs: 0, describeMs: timer.describeMs, counts: { calls: calls.length } };
}

interface TaskDefinition {
  id: string;
  name: string;
  notes: string;
  run: (timer: SplitTimer, driverMs: number) => Promise<Iteration>;
}

const TASK_DEFINITIONS: readonly TaskDefinition[] = [
  {
    id: "turn-open-click-type",
    name: "One model turn: open, click, type, press, closing screenshot",
    notes: "End-to-end turn through the real gate and batch. Environment time is the stub driver's simulated round-trip.",
    run: (timer, driverMs) => runTurn(timer, driverMs),
  },
  {
    id: "turn-stop-on-error",
    name: "Turn that stops at a failed type, still taking the closing screenshot",
    notes: "Error path: the batch stops at the first failure and never acts on the page it left behind.",
    run: (timer, driverMs) => runTurn(timer, driverMs, 3),
  },
  {
    id: "observe-frames",
    name: "Observation dedup over a fixed frame sequence",
    notes: "Observation only: no model decision and no driver execution in this fixture, so no agent/environment split.",
    run: () => runObserve(),
  },
  {
    id: "ground-targets",
    name: "Grounding click, fill, type, select, hover and drag in the accessibility tree",
    notes: "Decision only: every call is grounded in the synthetic tree, no driver runs, so environment time is zero.",
    run: (timer) => runGround(timer),
  },
];

export const BENCH_TASK_IDS: readonly string[] = TASK_DEFINITIONS.map((task) => task.id);

function taskResult(definition: TaskDefinition, iterations: Iteration[]): TaskResult {
  const wall = summarize(iterations.map((iteration) => iteration.wallMs));
  const agent = summarizeOrNull(iterations.map((iteration) => iteration.agentMs).filter((value): value is number => value !== null));
  const env = summarizeOrNull(iterations.map((iteration) => iteration.envMs).filter((value): value is number => value !== null));
  const describe = summarizeOrNull(iterations.map((iteration) => iteration.describeMs).filter((value): value is number => value !== null));
  const counts: Record<string, number> = {};
  for (const iteration of iterations) {
    for (const [key, value] of Object.entries(iteration.counts)) counts[key] = (counts[key] ?? 0) + value;
  }
  for (const key of Object.keys(counts)) counts[key] = Math.round((counts[key]! / iterations.length) * 10) / 10;
  return {
    id: definition.id,
    name: definition.name,
    iterations: iterations.length,
    wallMs: wall,
    agentMs: agent,
    envMs: env,
    describeMs: describe,
    counts,
    modelCostUsd: null,
    modelTokens: null,
    notes: definition.notes,
  };
}

/** Runs the task set in its fixed order, the same fixtures every time, so runs are comparable. */
export async function runBench(options: BenchOptions = {}): Promise<BenchReport> {
  const iterations = Math.max(1, Math.trunc(options.iterations ?? 5));
  const driverMs = Math.max(0, options.driverMs ?? 5);
  const selected = TASK_DEFINITIONS.filter((task) => options.only === undefined || options.only.includes(task.id));
  if (selected.length === 0) throw new Error(`no tasks selected; task ids: ${BENCH_TASK_IDS.join(", ")}`);
  const tasks: TaskResult[] = [];
  for (const definition of selected) {
    const runs: Iteration[] = [];
    for (let i = 0; i < iterations; i++) runs.push(await definition.run(new SplitTimer(), driverMs));
    tasks.push(taskResult(definition, runs));
  }
  const sum = (pick: (task: TaskResult) => number | null) => {
    let total: number | null = null;
    for (const task of tasks) {
      const value = pick(task);
      if (value !== null) total = (total ?? 0) + value;
    }
    return total === null ? null : round1(total);
  };
  return {
    meta: {
      tool: "bench-computer-use",
      version: BENCH_VERSION,
      commit: options.commit ?? "unknown",
      date: new Date().toISOString(),
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      iterations,
      driverMs,
      mode: "fixture",
    },
    tasks,
    totals: {
      wallMsMedian: round1(tasks.reduce((total, task) => total + task.wallMs.median, 0)),
      agentMsMedian: sum((task) => task.agentMs?.median ?? null),
      envMsMedian: sum((task) => task.envMs?.median ?? null),
    },
  };
}

function timingCell(timing: TimingStats | null): string {
  return timing === null ? "—" : `${timing.median} (p95 ${timing.p95})`;
}

export function renderMarkdown(report: BenchReport): string {
  const lines = [
    "# Computer-use speed bench",
    "",
    `Commit \`${report.meta.commit}\`, ${report.meta.date}, ${report.meta.platform}, Node ${report.meta.node}, ${report.meta.iterations} iterations per task, simulated driver ${report.meta.driverMs} ms per call, mode: ${report.meta.mode}.`,
    "",
    "| Task | Wall ms (median, p95) | Agent ms | Env ms |",
    "| --- | --- | --- | --- |",
  ];
  for (const task of report.tasks) {
    lines.push(`| ${task.name} | ${timingCell(task.wallMs)} | ${timingCell(task.agentMs)} | ${timingCell(task.envMs)} |`);
  }
  lines.push(
    "",
    `One full pass (sum of wall medians): ${report.totals.wallMsMedian} ms.`,
    "",
    "## How to read it",
    "",
    "- Wall is the whole task; agent is the deciding code (gate, grounding, batch); env is the driver and the observation capture.",
    "- Model cost is null: no model runs in fixture mode. Screenshots sent to the model are the cost proxy; see `screenshotsSentToModel` in the JSON counts.",
    "- Environment time is simulated: the stub driver sleeps `--driver-ms` per call. Raise it to approximate a slower real driver; the agent-side numbers are the real measurements.",
    "- These numbers are harness overhead on this machine, not a live desktop. The baseline that matters is the same harness on the Windows laptop (see docs/verification/computer-use-speed.md).",
    "",
  );
  return lines.join("\n");
}
