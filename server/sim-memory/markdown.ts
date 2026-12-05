import { parseSimMemory, type SimAttempt, type SimMemory, type SimProblem } from "./sim.ts";

/**
 * The Markdown view of a SIM ledger: readable, editable, searchable and
 * linked, with the JSON ledger remaining the machine-readable source of
 * truth. Free-text values are JSON strings, so any content (quotes,
 * newlines, commas, unicode) round-trips exactly. Problem headings are
 * bare ids (`## P1`), so the index and alias `#p1` anchors resolve.
 *
 * Layout:
 *   # Self-Improvement Memory
 *   Carried from: "v0.1.38/copilot" (or null)
 *   Next problem id: P7
 *   ## Problems — one `- [P1](#p1): "name"` bullet per problem
 *   ## Aliases — one `- P6 → [P5](#p5)` bullet per merged id (omitted when empty)
 *   ## P1 — Root cause, Opened round, then `### Attempt N` subsections
 *     with Round / Sample / Accepted / Backfilled / Domain / What scalars,
 *     Files / Predicted / Fixed / Missed as indented `- "item"` bullets
 *     (no bullets means empty), and Score as `passed/total` or `not recorded`.
 */
function renderList(label: string, items: readonly string[]): string[] {
  if (items.length === 0) return [`${label}:`];
  return [`${label}:`, ...items.map((item) => `  - ${JSON.stringify(item)}`)];
}

function renderAttempt(attempt: SimAttempt, index: number): string[] {
  return [
    `### Attempt ${index + 1}`,
    "",
    `Round: ${attempt.round}`,
    `Sample: ${JSON.stringify(attempt.sample)}`,
    `Accepted: ${attempt.accepted ? "yes" : "no"}`,
    `Backfilled: ${attempt.backfilled ? "yes" : "no"}`,
    `Domain: ${JSON.stringify(attempt.domain)}`,
    `What: ${JSON.stringify(attempt.what)}`,
    ...renderList("Files", attempt.files),
    ...renderList("Predicted", attempt.predicted),
    ...renderList("Fixed", attempt.fixed),
    ...renderList("Missed", attempt.missed),
    `Score: ${attempt.total === 0 ? "not recorded" : `${attempt.passed}/${attempt.total}`}`,
  ];
}

function renderProblem(problem: SimProblem): string[] {
  const lines = [
    `## ${problem.id}`,
    "",
    `Root cause: ${JSON.stringify(problem.name)}`,
    `Opened round: ${problem.opened_round}`,
  ];
  problem.attempts.forEach((attempt, index) => {
    lines.push("", ...renderAttempt(attempt, index));
  });
  return lines;
}

/** Renders a SIM ledger as Markdown. Deterministic: the same ledger always renders the same text. */
export function renderSimMarkdown(sim: SimMemory): string {
  const lines = [
    "# Self-Improvement Memory",
    "",
    `Carried from: ${sim.carried_from === null ? "null" : JSON.stringify(sim.carried_from)}`,
    `Next problem id: P${sim.next_id}`,
    "",
    "## Problems",
    "",
  ];
  if (sim.problems.length === 0) {
    lines.push("No problems recorded yet.");
  } else {
    for (const problem of sim.problems) {
      lines.push(`- [${problem.id}](#${problem.id.toLowerCase()}): ${JSON.stringify(problem.name)}`);
    }
  }
  const aliasEntries = Object.entries(sim.aliases);
  if (aliasEntries.length > 0) {
    lines.push("", "## Aliases", "");
    for (const [from, to] of aliasEntries) {
      lines.push(`- ${from} → [${to}](#${to.toLowerCase()})`);
    }
  }
  for (const problem of sim.problems) {
    lines.push("", ...renderProblem(problem));
  }
  return `${lines.join("\n")}\n`;
}

function jsonStringField(value: string, what: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch {
    throw new Error(`SIM Markdown: ${what} must be a JSON string`);
  }
  if (typeof parsed !== "string") throw new Error(`SIM Markdown: ${what} must be a JSON string`);
  return parsed;
}

function intField(value: string, what: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || String(parsed) !== value) throw new Error(`SIM Markdown: ${what} must be a whole number`);
  return parsed;
}

function yesNoField(value: string, what: string): boolean {
  if (value === "yes") return true;
  if (value === "no") return false;
  throw new Error(`SIM Markdown: ${what} must be "yes" or "no"`);
}

/** Parses Markdown written in the rendered format back into a SIM ledger. Throws on any malformed input; the JSON ledger is never touched when parsing fails. */
export function parseSimMarkdown(text: string): SimMemory {
  const lines = text.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  let index = 0;

  const peek = (): string | undefined => lines[index];
  const take = (): string => {
    const line = lines[index];
    if (line === undefined) throw new Error("SIM Markdown ends unexpectedly");
    index += 1;
    return line;
  };
  const skipBlanks = (): void => {
    while (peek() === "") index += 1;
  };
  const expectLine = (line: string, what: string): void => {
    const got = take();
    if (got !== line) throw new Error(`SIM Markdown: expected ${what}, got "${got}"`);
  };
  const field = (label: string): string => {
    const got = take();
    const prefix = `${label}: `;
    if (!got.startsWith(prefix)) throw new Error(`SIM Markdown: expected a "${label}:" line, got "${got}"`);
    return got.slice(prefix.length);
  };
  const listField = (label: string): string[] => {
    const got = take();
    if (got !== `${label}:`) throw new Error(`SIM Markdown: expected a "${label}:" line, got "${got}"`);
    const items: string[] = [];
    while (peek() !== undefined && peek()!.startsWith("  - ")) {
      items.push(jsonStringField(take().slice("  - ".length), `${label} item`));
    }
    return items;
  };

  skipBlanks();
  expectLine("# Self-Improvement Memory", "the '# Self-Improvement Memory' title");
  skipBlanks();
  const carriedRaw = field("Carried from");
  const carried_from = carriedRaw === "null" ? null : jsonStringField(carriedRaw, "Carried from");
  const nextRaw = field("Next problem id");
  const nextMatch = /^P(\d+)$/.exec(nextRaw);
  if (!nextMatch) throw new Error(`SIM Markdown: "Next problem id" must look like "P7", got "${nextRaw}"`);
  const next_id = intField(nextMatch[1]!, "Next problem id");
  if (next_id < 1) throw new Error('SIM Markdown: "Next problem id" must be P1 or higher');
  skipBlanks();
  expectLine("## Problems", "the '## Problems' heading");

  skipBlanks();
  const indexEntries: { id: string; name: string }[] = [];
  if (peek() === "No problems recorded yet.") {
    take();
  } else {
    while (peek() !== undefined && peek()!.startsWith("- [")) {
      const bullet = take();
      const split = bullet.indexOf("): ");
      if (!bullet.startsWith("- [") || split < 0) throw new Error(`SIM Markdown: malformed problem bullet "${bullet}"`);
      const link = bullet.slice("- [".length, split);
      const anchorAt = link.indexOf("](#");
      if (anchorAt < 0) throw new Error(`SIM Markdown: malformed problem bullet "${bullet}"`);
      const id = link.slice(0, anchorAt);
      if (id.length === 0) throw new Error(`SIM Markdown: problem bullet has an empty id "${bullet}"`);
      if (link.slice(anchorAt + 2) !== `#${id.toLowerCase()}`) {
        throw new Error(`SIM Markdown: problem bullet for ${id} links to the wrong anchor "${bullet}"`);
      }
      indexEntries.push({ id, name: jsonStringField(bullet.slice(split + 3), "problem name") });
    }
    if (indexEntries.length === 0) throw new Error("SIM Markdown: '## Problems' needs bullets or 'No problems recorded yet.'");
  }

  const aliases: Record<string, string> = {};
  skipBlanks();
  if (peek() === "## Aliases") {
    take();
    skipBlanks();
    let aliasLines = 0;
    while (peek() !== undefined && peek()!.startsWith("- ")) {
      const bullet = take();
      const match = /^- (\S+) → \[([^\]]+)\]\(#[^)]+\)$/.exec(bullet);
      if (!match) throw new Error(`SIM Markdown: malformed alias bullet "${bullet}"`);
      aliases[match[1]!] = match[2]!;
      aliasLines += 1;
    }
    if (aliasLines === 0) throw new Error("SIM Markdown: '## Aliases' needs at least one bullet");
  }

  const problems: SimProblem[] = [];
  for (const entry of indexEntries) {
    skipBlanks();
    expectLine(`## ${entry.id}`, `the '## ${entry.id}' heading`);
    skipBlanks();
    const name = jsonStringField(field("Root cause"), "Root cause");
    if (name !== entry.name) throw new Error(`SIM Markdown: index and section disagree on the name of ${entry.id}`);
    const opened_round = intField(field("Opened round"), "Opened round");
    if (opened_round < 0) throw new Error('SIM Markdown: "Opened round" must be 0 or higher');
    const attempts: SimAttempt[] = [];
    for (;;) {
      skipBlanks();
      const head = peek();
      if (head === undefined || !head.startsWith("### Attempt ")) break;
      const attemptMatch = /^### Attempt (\d+)$/.exec(head);
      if (!attemptMatch) throw new Error(`SIM Markdown: malformed attempt heading "${head}"`);
      if (intField(attemptMatch[1]!, "Attempt number") !== attempts.length + 1) {
        throw new Error(`SIM Markdown: attempts must be numbered from 1 in order, got "${head}"`);
      }
      take();
      skipBlanks();
      const round = intField(field("Round"), "Round");
      if (round < 0) throw new Error('SIM Markdown: "Round" must be 0 or higher');
      const sample = jsonStringField(field("Sample"), "Sample");
      const accepted = yesNoField(field("Accepted"), "Accepted");
      const backfilled = yesNoField(field("Backfilled"), "Backfilled");
      const domain = jsonStringField(field("Domain"), "Domain");
      const what = jsonStringField(field("What"), "What");
      const files = listField("Files");
      const predicted = listField("Predicted");
      const fixed = listField("Fixed");
      const missed = listField("Missed");
      const scoreRaw = field("Score");
      let passed = 0;
      let total = 0;
      if (scoreRaw !== "not recorded") {
        const scoreMatch = /^(\d+)\/(\d+)$/.exec(scoreRaw);
        if (!scoreMatch) throw new Error(`SIM Markdown: "Score" must look like "4/5" or "not recorded", got "${scoreRaw}"`);
        passed = intField(scoreMatch[1]!, "Score passed");
        total = intField(scoreMatch[2]!, "Score total");
        if (total < 1) throw new Error('SIM Markdown: "Score" total must be 1 or higher when recorded');
      }
      attempts.push({ round, sample, accepted, backfilled, what, files, predicted, fixed, missed, passed, total, domain });
    }
    problems.push({ id: entry.id, name, opened_round, attempts });
  }
  for (const target of Object.values(aliases)) {
    if (!problems.some((problem) => problem.id === target)) {
      throw new Error(`SIM Markdown: alias target "${target}" has no problem section`);
    }
  }
  skipBlanks();
  if (index < lines.length) throw new Error(`SIM Markdown: unexpected content "${lines[index]}"`);
  return parseSimMemory({ next_id, carried_from, aliases, problems });
}

/** The problems whose name, attempt text, files or predicted/fixed/missed tasks contain the query. A blank query returns every problem. */
export function searchSim(sim: SimMemory, query: string): SimProblem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...sim.problems];
  const haystack = (problem: SimProblem): string =>
    [
      problem.name,
      ...problem.attempts.flatMap((attempt) => [
        attempt.what,
        attempt.sample,
        attempt.domain,
        ...attempt.files,
        ...attempt.predicted,
        ...attempt.fixed,
        ...attempt.missed,
      ]),
    ]
      .join("\n")
      .toLowerCase();
  return sim.problems.filter((problem) => haystack(problem).includes(needle));
}
