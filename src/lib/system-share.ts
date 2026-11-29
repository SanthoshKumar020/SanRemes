import { sanitizeSystemInput, type SystemInput, type SystemRecord } from "../../shared/systems";

export const TRY_SYSTEM_PARAM = "try-system";

/** A link that opens a System ready to try: the app reads the hash on launch and attaches the System to a chat. */
export function trySystemLink(systemId: string, href?: string): string {
  const base = href ?? (typeof globalThis.location === "undefined" ? "" : globalThis.location.href);
  const url = new URL(base || "https://sanremes.app/");
  url.hash = `${TRY_SYSTEM_PARAM}=${encodeURIComponent(systemId)}`;
  return url.toString();
}

/** The System id a `#try-system=<id>` hash names, or null when the hash names none. */
export function parseTrySystemHash(hash: string): string | null {
  const match = new RegExp(`^#${TRY_SYSTEM_PARAM}=([^&]+)$`).exec(hash.trim());
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[1]!);
    return id && id.length <= 128 ? id : null;
  } catch {
    return null;
  }
}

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

/** A System as a portable file: its editable fields only, so importing it creates a fresh copy. */
export function exportSystemJson(system: SystemRecord): string {
  return JSON.stringify({
    name: system.name,
    description: system.description,
    objective: system.objective,
    instructions: system.instructions,
    contextSources: system.contextSources,
    outputFormat: system.outputFormat,
    allowedTools: system.allowedTools,
    ...(system.model ? { model: system.model } : {}),
  }, null, 2);
}

export function systemShareFilename(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "system";
  return `${slug}.system.json`;
}

export function systemExportFileName(system: SystemRecord): string {
  const slug = system.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "system";
  return `${slug}.sanremes-system.json`;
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
