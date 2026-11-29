/** The person's own dictation dictionary: spoken forms the recognizer hears against the written forms it should
 * become, so jargon lands spelled right. One `spoken => written` line each, kept on this computer only. */
export type DictationDictionaryEntry = { spoken: string; written: string };

const STORAGE_KEY = "sanremes.dictation-dictionary.v1";
const MAX_ENTRIES = 200;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isEntry(value: unknown): value is DictationDictionaryEntry {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as DictationDictionaryEntry).spoken === "string" &&
    typeof (value as DictationDictionaryEntry).written === "string"
  );
}

export function readDictationDictionary(): DictationDictionaryEntry[] {
  try {
    const parsed = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "null") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).map(({ spoken, written }) => ({ spoken: spoken.trim(), written: written.trim() }))
      .filter(({ spoken, written }) => spoken && written)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveDictationDictionary(entries: DictationDictionaryEntry[]): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
  }
}

export function parseDictationDictionary(text: string): DictationDictionaryEntry[] {
  const bySpoken = new Map<string, DictationDictionaryEntry>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=>");
    if (at < 0) continue;
    const spoken = line.slice(0, at).trim();
    const written = line.slice(at + 2).trim();
    if (!spoken || !written) continue;
    bySpoken.set(spoken.toLowerCase(), { spoken, written });
  }
  return [...bySpoken.values()].slice(0, MAX_ENTRIES);
}

export function formatDictationDictionary(entries: DictationDictionaryEntry[]): string {
  return entries.map(({ spoken, written }) => `${spoken} => ${written}`).join("\n");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive replacements, longest spoken form first; the written form never matches its own
 * spoken form across word boundaries, so applying it twice changes nothing. */
export function applyDictationDictionary(text: string, entries: DictationDictionaryEntry[]): string {
  const usable = entries
    .map(({ spoken, written }) => ({ spoken: spoken.trim(), written }))
    .filter(({ spoken, written }) => spoken && written)
    .sort((a, b) => b.spoken.length - a.spoken.length);
  let next = text;
  for (const { spoken, written } of usable) {
    next = next.replace(new RegExp(`\\b${escapeRegExp(spoken)}\\b`, "gi"), written);
  }
  return next;
}
