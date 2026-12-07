/** The code index: symbol extraction, incremental updates, and ranked queries — over temp-dir trees. */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, test } from "node:test";
import {
  EMBEDDINGS_GAP,
  buildIndex,
  extractSymbols,
  indexStats,
  indexablePath,
  queryIndex,
  updateFile,
  type IndexedFile,
} from "./codeIndex";

async function readTree(root: string): Promise<IndexedFile[]> {
  const out: IndexedFile[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) out.push({ path: path.relative(root, full).split(path.sep).join("/"), content: await readFile(full, "utf8") });
    }
  };
  await walk(root);
  return out;
}

async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "sanremes-codeindex-"));
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
  }
  return root;
}

describe("code index", () => {
  test("extracts exported TypeScript symbols with their lines and kinds", () => {
    const symbols = extractSymbols("src/etl.ts", [
      "export function loadOrders() {",
      "  return 1;",
      "}",
      "export class OrderStore {",
      "}",
      "export interface Order {",
      "  id: string;",
      "}",
      "export type OrderId = string;",
      "const helper = () => 1;",
      "export const MAX_ORDERS = 100;",
      "// export function notReal() {",
      "",
    ].join("\n"));
    assert.deepEqual(symbols.map((symbol) => [symbol.name, symbol.kind, symbol.line, symbol.exported]), [
      ["loadOrders", "function", 1, true],
      ["OrderStore", "class", 4, true],
      ["Order", "interface", 6, true],
      ["OrderId", "type", 9, true],
      ["helper", "function", 10, false],
      ["MAX_ORDERS", "const", 11, true],
    ]);
  });

  test("extracts Python classes and functions", () => {
    const symbols = extractSymbols("etl/orders.py", [
      "class OrderLoader:",
      "    pass",
      "",
      "def load_orders():",
      "    pass",
      "",
      "async def fetch_page():",
      "    pass",
      "",
      "MAX_RETRIES = 3",
      "",
    ].join("\n"));
    assert.deepEqual(symbols.map((symbol) => [symbol.name, symbol.kind]), [
      ["OrderLoader", "class"],
      ["load_orders", "function"],
      ["fetch_page", "function"],
      ["MAX_RETRIES", "const"],
    ]);
  });

  test("builds over a tree, skips unindexed kinds, and ranks exact matches first", async () => {
    const root = await makeTree({
      "src/etl/orders.ts": "export function loadOrders() {}\nexport function loadCustomers() {}\n",
      "src/etl/customers.ts": "export function loadCustomers() {}\n",
      "notes.md": "# Orders\n",
      "data/orders.json": "{\"a\": 1}",
    });
    try {
      const index = buildIndex(await readTree(root));
      assert.deepEqual(indexStats(index), { files: 3, symbols: 3 });
      const hits = queryIndex(index, "loadOrders");
      assert.equal(hits[0]!.symbol, "loadOrders");
      assert.equal(hits[0]!.score, 3);
      assert.equal(hits[0]!.path, "src/etl/orders.ts");
      const prefix = queryIndex(index, "load");
      assert.equal(prefix.length, 3);
      assert.ok(prefix.every((hit) => hit.score === 2));
      const byPath = queryIndex(index, "customers");
      assert.ok(byPath.some((hit) => hit.path === "src/etl/customers.ts"));
      assert.deepEqual(queryIndex(index, ""), []);
      assert.deepEqual(queryIndex(index, "nope"), []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("an update re-indexes one file and a null content drops it", async () => {
    const root = await makeTree({ "src/a.ts": "export function first() {}\n" });
    try {
      let index = buildIndex(await readTree(root));
      assert.equal(queryIndex(index, "first").length, 1);
      index = updateFile(index, "src/a.ts", "export function second() {}\n");
      assert.deepEqual(queryIndex(index, "first"), []);
      assert.equal(queryIndex(index, "second")[0]!.symbol, "second");
      index = updateFile(index, "src/a.ts", null);
      assert.deepEqual(indexStats(index), { files: 0, symbols: 0 });
      index = updateFile(index, "src/a.ts", "x".repeat(600 * 1024));
      assert.deepEqual(indexStats(index), { files: 0, symbols: 0 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("only indexed extensions are indexed", () => {
    assert.equal(indexablePath("src/a.ts"), true);
    assert.equal(indexablePath("src/a.py"), true);
    assert.equal(indexablePath("src/a.png"), false);
    assert.equal(indexablePath("Makefile"), false);
  });

  test("the embeddings gap is stated", () => {
    assert.ok(EMBEDDINGS_GAP.includes("No embeddings"));
    assert.ok(EMBEDDINGS_GAP.includes("zero new dependencies"));
  });
});
