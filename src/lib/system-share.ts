import { sanitizeSystemInput, type SystemInput, type SystemRecord } from "../../shared/systems";

/** A System as a file: its editable fields only, so an import can never carry another install's id, version or dates. */
export function systemExportText(record: SystemRecord): string {
  const input: SystemInput = {
    name: record.name,
    description: record.description,
    objective: record.objective,
    instructions: record.instructions,
    contextSources: record.contextSources,
    outputFormat: record.outputFormat,
    allowedTools: record.allowedTools,
    ...(record.model ? { model: record.model } : {}),
  };
  return `${JSON.stringify(input, null, 2)}\n`;
}

export function systemShareFilename(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "system";
  return `${slug}.system.json`;
}

/** Downloads a System file: the browser's own save, so the file can be sent to a teammate, who imports it. */
export function downloadSystemFile(filename: string, text: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** A shared System file, validated by the same sanitizer the server uses; undefined when it is not a System at all. */
export function parseSystemImport(text: string): SystemInput | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
  const input = sanitizeSystemInput(value);
  if (!input) return undefined;
  const { id: _dropped, ...rest } = input;
  return rest;
}
