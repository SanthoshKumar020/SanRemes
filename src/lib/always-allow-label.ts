import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";

/** The prefix a standing class grant carries in the bot's always-allowed list, as the server writes it. */
export const CLASS_GRANT_PREFIX = "tool-class:";

const GRANT_CLASS_WORDS: Record<string, LocaleKey> = {
  shell: "approval.grantClass.shell",
  "file-write": "approval.grantClass.file-write",
  "file-delete": "approval.grantClass.file-delete",
  network: "approval.grantClass.network",
  read: "approval.grantClass.read",
};

/** The class a saved entry grants, or null for an exact-tool grant or any other entry. */
export function grantClassOfKey(key: string | undefined): string | null {
  if (!key?.startsWith(CLASS_GRANT_PREFIX)) return null;
  const toolClass = key.slice(CLASS_GRANT_PREFIX.length);
  return toolClass && GRANT_CLASS_WORDS[toolClass] ? toolClass : null;
}

/** A class in the person's words, for the card and the saved-grants list. */
export function grantClassWords(toolClass: string): string {
  const key = GRANT_CLASS_WORDS[toolClass];
  return key ? t(key) : toolClass;
}

/** What a saved entry reads as in the always-allowed list: a class grant in plain words, anything else as saved. */
export function alwaysAllowLabel(entry: string): string {
  const toolClass = grantClassOfKey(entry);
  return toolClass ? t("botAccess.always.classGrant", { grant: grantClassWords(toolClass) }) : entry;
}
