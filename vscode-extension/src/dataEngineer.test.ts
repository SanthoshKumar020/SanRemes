/** Data-engineer helpers: SQL prompt packs, dbt schema parsing, notebook actions and scaffolding — over temp-dir files. */
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, test } from "node:test";
import {
  JUPYTER_EXECUTE_CELL_COMMAND,
  NO_LIVE_DB_NOTE,
  SQL_DRY_RUN_CHECKS,
  airflowDagTemplate,
  dbtModelTemplate,
  notebookAction,
  parseDbtManifest,
  parseSchemaYml,
  schemaSummaryText,
  sqlPromptPack,
} from "./dataEngineer";

describe("SQL prompt pack", () => {
  test("every task says there is no live connection and names the dialect", () => {
    for (const task of ["generate", "explain", "dry-run"] as const) {
      const prompt = sqlPromptPack({ task, question: "orders by day", dialect: "Spark SQL", schemaSummary: "orders(id INT)" });
      assert.ok(prompt.includes(NO_LIVE_DB_NOTE), task);
      assert.ok(prompt.includes("Spark SQL"), task);
      assert.ok(prompt.includes("orders(id INT)"), task);
      assert.ok(prompt.includes("do not claim you ran it"), task);
    }
  });

  test("generate asks for one sql block; explain asks for plain words; dry-run lists the checks", () => {
    const generated = sqlPromptPack({ task: "generate", question: "top customers" });
    assert.ok(generated.includes("one ```sql block"));
    assert.ok(generated.includes("ask for the table definitions"));
    const explained = sqlPromptPack({ task: "explain", question: "select 1" });
    assert.ok(explained.includes("in plain words"));
    const dryRun = sqlPromptPack({ task: "dry-run", question: "select * from orders" });
    for (const check of SQL_DRY_RUN_CHECKS) assert.ok(dryRun.includes(check));
    assert.ok(dryRun.includes("pass or fail per check"));
  });
});

describe("schema awareness", () => {
  test("parses a dbt manifest into models, columns and sources", () => {
    const summary = parseDbtManifest({
      nodes: {
        "model.shop.orders": {
          resource_type: "model", name: "orders", description: "Shop orders",
          columns: {
            id: { data_type: "INT", description: "Order id" },
            total: { data_type: "DECIMAL" },
          },
        },
        "model.shop.stg": { resource_type: "model", name: "stg_orders", columns: {} },
        "source.shop.raw": { resource_type: "source", name: "raw_orders" },
        "test.shop.t1": { resource_type: "test", name: "t1" },
      },
    });
    assert.equal(summary.models.length, 2);
    assert.equal(summary.models[0]!.name, "orders");
    assert.equal(summary.models[0]!.description, "Shop orders");
    assert.deepEqual(summary.models[0]!.columns, [
      { name: "id", type: "INT", description: "Order id" },
      { name: "total", type: "DECIMAL" },
    ]);
    assert.deepEqual(summary.sources, ["raw_orders"]);
    assert.deepEqual(parseDbtManifest(null), { models: [], sources: [] });
    assert.deepEqual(parseDbtManifest({ nodes: "nope" }), { models: [], sources: [] });
  });

  test("parses a dbt schema.yml from a temp dir and summarises it compactly", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "sanremes-de-"));
    try {
      const yml = [
        "version: 2",
        "",
        "models:",
        "  - name: orders",
        "    description: Shop orders",
        "    columns:",
        "      - name: id",
        "        type: INT",
        "        description: Order id",
        "      - name: total",
        "        data_type: DECIMAL",
        "  - name: customers",
        "    columns:",
        "      - name: id",
        "        type: INT",
        "",
        "sources:",
        "  - name: shop",
        "",
      ].join("\n");
      await writeFile(path.join(root, "schema.yml"), yml, "utf8");
      const text = await readFile(path.join(root, "schema.yml"), "utf8");
      const summary = parseSchemaYml(text);
      assert.equal(summary.models.length, 2);
      assert.equal(summary.models[0]!.name, "orders");
      assert.equal(summary.models[0]!.description, "Shop orders");
      assert.deepEqual(summary.models[0]!.columns, [
        { name: "id", type: "INT", description: "Order id" },
        { name: "total", type: "DECIMAL" },
      ]);
      assert.equal(summary.models[1]!.columns[0]!.name, "id");
      assert.equal(schemaSummaryText(summary), "orders(id INT, total DECIMAL)\ncustomers(id INT)");
      assert.deepEqual(parseSchemaYml("nothing here\n"), { models: [], sources: [] });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("parses a manifest.json from a temp dir", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "sanremes-de-"));
    try {
      await writeFile(path.join(root, "manifest.json"), JSON.stringify({
        nodes: { "model.x.m": { resource_type: "model", name: "m", columns: { a: { data_type: "STRING" } } } },
      }), "utf8");
      const parsed = parseDbtManifest(JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")));
      assert.equal(schemaSummaryText(parsed), "m(a STRING)");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("notebooks and scaffolding", () => {
  test("a notebook cell runs through the Jupyter command only when Jupyter is installed", () => {
    const withJupyter = notebookAction(true);
    assert.equal(withJupyter.command, JUPYTER_EXECUTE_CELL_COMMAND);
    assert.equal(withJupyter.command, "notebook.cell.execute");
    const without = notebookAction(false);
    assert.equal(without.command, null);
    assert.ok(without.guidance.includes("Jupyter extension is not installed"));
    assert.ok(without.guidance.includes("ms-toolsai.jupyter"));
  });

  test("a dbt model template names the source and lists the columns in sql and yml", () => {
    const { sql, yml } = dbtModelTemplate({ name: "orders", source: "shop", columns: ["id", "total"] });
    assert.ok(sql.includes("{{ source('shop', 'orders') }}"));
    assert.ok(sql.includes("id,"));
    assert.ok(yml.includes("- name: orders"));
    assert.ok(yml.includes("- name: id"));
    const staged = dbtModelTemplate({ name: "orders" });
    assert.ok(staged.sql.includes("{{ ref('orders_staging') }}"));
    assert.ok(staged.sql.includes("*"));
  });

  test("an Airflow DAG template carries the dag id, schedule and owner, and chains extract into load", () => {
    const dag = airflowDagTemplate({ dagId: "orders_daily", schedule: "@daily", owner: "data-team" });
    assert.ok(dag.includes('dag_id="orders_daily"'));
    assert.ok(dag.includes('schedule="@daily"'));
    assert.ok(dag.includes('"owner": "data-team"'));
    assert.ok(dag.includes("extract >> load"));
    const defaults = airflowDagTemplate({ dagId: "x" });
    assert.ok(defaults.includes('schedule="@daily"'));
  });
});
