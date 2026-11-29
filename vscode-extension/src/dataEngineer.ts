/** Data-engineer helpers: prompt text, schema summaries and file templates.
 * Nothing here opens a database connection — there is no live connection, and
 * the prompts say so: the bot checks SQL against the schema text it is given
 * and never claims it ran anything. Notebook execution goes through the
 * Jupyter extension's own command when that extension is installed; without
 * it the panel says so instead of pretending. */

export type SqlTask = "generate" | "explain" | "dry-run";

/** The checks a dry-run prompt tells the bot to make, in order. The bot
 * performs them against the schema text; it does not run the query. */
export const SQL_DRY_RUN_CHECKS: readonly string[] = [
  "Parse: the query is valid SQL for the stated dialect, with no syntax errors.",
  "Columns: every column and table named exists in the schema below.",
  "Writes: no DROP, TRUNCATE, or DELETE/UPDATE without a WHERE — refuse those instead of checking them.",
  "Cost: a LIMIT is present on any SELECT over a large table, or say why one is missing.",
  "Types: comparisons and joins match on the same type.",
];

export const NO_LIVE_DB_NOTE =
  "There is no live database connection here. Check this SQL against the schema text below only — do not claim you ran it.";

export interface SqlPromptInput {
  task: SqlTask;
  question: string;
  dialect?: string;
  schemaSummary?: string;
}

export function sqlPromptPack(input: SqlPromptInput): string {
  const dialect = input.dialect?.trim() || "Spark SQL";
  const header = `${NO_LIVE_DB_NOTE}\nDialect: ${dialect}.\n`;
  const schema = input.schemaSummary?.trim()
    ? `\nSchema:\n${input.schemaSummary.trim()}\n`
    : "\nNo schema was found in this workspace — ask for the table definitions before writing the query.\n";
  switch (input.task) {
    case "generate":
      return `${header}Write the SQL for this request:\n${input.question.trim()}\n${schema}\nAnswer with the query in one \`\`\`sql block, then a one-line note on what it does.`;
    case "explain":
      return `${header}Explain this SQL in plain words — what each part does, and what could go wrong with it:\n\`\`\`sql\n${input.question.trim()}\n\`\`\`${schema}`;
    case "dry-run":
      return `${header}Dry-run this SQL without running it. Check each of these and report pass or fail per check:\n${SQL_DRY_RUN_CHECKS.map((check, i) => `${i + 1}. ${check}`).join("\n")}\n\n\`\`\`sql\n${input.question.trim()}\n\`\`\`${schema}`;
  }
}

// --- Schema awareness -------------------------------------------------------

export interface SchemaColumn {
  name: string;
  type?: string;
  description?: string;
}

export interface SchemaModel {
  name: string;
  description?: string;
  columns: SchemaColumn[];
}

export interface SchemaSummary {
  models: SchemaModel[];
  sources: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A dbt manifest.json (nodes with resource_type "model", sources with
 * resource_type "source") reduced to names, types and descriptions. Unknown
 * shapes return an empty summary, never a throw. */
export function parseDbtManifest(manifest: unknown): SchemaSummary {
  const models: SchemaModel[] = [];
  const sources: string[] = [];
  if (!isRecord(manifest) || !isRecord(manifest.nodes)) return { models, sources };
  for (const node of Object.values(manifest.nodes)) {
    if (!isRecord(node) || typeof node.name !== "string") continue;
    if (node.resource_type === "source") {
      sources.push(node.name);
      continue;
    }
    if (node.resource_type !== "model") continue;
    const columns: SchemaColumn[] = [];
    if (isRecord(node.columns)) {
      for (const [name, column] of Object.entries(node.columns)) {
        if (!isRecord(column)) continue;
        columns.push({
          name,
          ...(typeof column.data_type === "string" ? { type: column.data_type } : {}),
          ...(typeof column.description === "string" && column.description ? { description: column.description } : {}),
        });
      }
    }
    models.push({
      name: node.name,
      ...(typeof node.description === "string" && node.description ? { description: node.description } : {}),
      columns,
    });
  }
  return { models, sources };
}

/** The dbt schema.yml subset: top-level `models:` with `- name:`, an optional
 * `description:`, and `columns:` with `- name:`, `type:`/`data_type:` and
 * `description:`. Anything else in the file is ignored, not misread. */
export function parseSchemaYml(text: string): SchemaSummary {
  const models: SchemaModel[] = [];
  let current: SchemaModel | null = null;
  let currentColumn: SchemaColumn | null = null;
  let inModels = false;
  let inColumns = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "");
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();
    if (indent === 0 && trimmed === "models:") { inModels = true; continue; }
    if (indent === 0 && trimmed.endsWith(":")) { inModels = false; inColumns = false; current = null; continue; }
    if (!inModels) continue;
    const item = /^-\s+name:\s*(.+)$/.exec(trimmed);
    if (item) {
      const name = item[1]!.trim().replace(/^["']|["']$/g, "");
      if (indent <= 2) {
        current = { name, columns: [] };
        models.push(current);
        currentColumn = null;
        inColumns = false;
      } else if (current && inColumns) {
        currentColumn = { name };
        current.columns.push(currentColumn);
      }
      continue;
    }
    const field = /^(\w+):\s*(.*)$/.exec(trimmed);
    if (!field) continue;
    const [, key, rawValue] = field;
    const value = rawValue!.trim().replace(/^["']|["']$/g, "");
    if (key === "columns" && current) { inColumns = true; continue; }
    if (key === "description" && value) {
      if (currentColumn) currentColumn.description = value;
      else if (current) current.description = value;
      continue;
    }
    if ((key === "type" || key === "data_type") && value && currentColumn) currentColumn.type = value;
  }
  return { models, sources: [] };
}

const MAX_SCHEMA_SUMMARY_CHARS = 4_000;

export function schemaSummaryText(schema: SchemaSummary): string {
  const lines: string[] = [];
  for (const model of schema.models) {
    const columns = model.columns.map((column) => column.type ? `${column.name} ${column.type}` : column.name).join(", ");
    lines.push(columns ? `${model.name}(${columns})` : model.name);
  }
  for (const source of schema.sources) lines.push(`source: ${source}`);
  const text = lines.join("\n");
  return text.length > MAX_SCHEMA_SUMMARY_CHARS ? text.slice(0, MAX_SCHEMA_SUMMARY_CHARS - 3) + "..." : text;
}

// --- Notebooks --------------------------------------------------------------

/** The VS Code command that runs a notebook cell, with the arguments the
 * Jupyter extension expects. The host checks the extension is installed
 * before offering it; without Jupyter this is guidance, not a run. */
export const JUPYTER_EXECUTE_CELL_COMMAND = "notebook.cell.execute";
export const JUPYTER_EXTENSION_ID = "ms-toolsai.jupyter";

export function notebookAction(hasJupyter: boolean): { command: string | null; guidance: string } {
  if (hasJupyter) {
    return {
      command: JUPYTER_EXECUTE_CELL_COMMAND,
      guidance: "Runs the current notebook cell through the Jupyter extension.",
    };
  }
  return {
    command: null,
    guidance: "The Jupyter extension is not installed, so notebook cells cannot run from here. Install ms-toolsai.jupyter, then run the cell from the notebook.",
  };
}

// --- Scaffolding ------------------------------------------------------------

export function dbtModelTemplate(input: { name: string; source?: string; columns?: string[] }): { sql: string; yml: string } {
  const name = input.name.trim();
  const source = input.source?.trim();
  const select = input.columns?.length
    ? input.columns.map((column) => `    ${column.trim()}`).join(",\n")
    : "    *";
  const sql = source
    ? `select\n${select}\nfrom {{ source('${source}', '${name}') }}\n`
    : `select\n${select}\nfrom {{ ref('${name}_staging') }}\n`;
  const columnsYml = (input.columns ?? []).map((column) => `      - name: ${column.trim()}\n        description: ""`).join("\n");
  const yml = `version: 2\n\nmodels:\n  - name: ${name}\n    description: ""\n${columnsYml ? `    columns:\n${columnsYml}\n` : ""}`;
  return { sql, yml };
}

export function airflowDagTemplate(input: { dagId: string; schedule?: string; owner?: string }): string {
  const dagId = input.dagId.trim();
  const schedule = input.schedule?.trim() || "@daily";
  const owner = input.owner?.trim() || "data-team";
  return `from airflow import DAG\nfrom airflow.operators.bash import BashOperator\nfrom datetime import datetime\n\nwith DAG(\n    dag_id="${dagId}",\n    start_date=datetime(2026, 1, 1),\n    schedule="${schedule}",\n    catchup=False,\n    tags=["sanremes"],\n    default_args={"owner": "${owner}", "retries": 1},\n) as dag:\n    extract = BashOperator(task_id="extract", bash_command="echo extract")\n    load = BashOperator(task_id="load", bash_command="echo load")\n    extract >> load\n`;
}
