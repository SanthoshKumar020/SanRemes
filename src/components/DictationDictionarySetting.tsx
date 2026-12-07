import { useContext, useState } from "react";
import { t } from "@/lib/i18n";
import {
  formatDictationDictionary,
  parseDictationDictionary,
  readDictationDictionary,
  saveDictationDictionary,
} from "@/lib/dictation-dictionary";
import { SettingRow, SettingsLook } from "./SettingsPrimitives";

/** The dictation dictionary: one `spoken => written` line each, so the recognizer's misses land spelled right.
 * Kept on this computer only; dictation applies it to every heard line. */
export function DictationDictionarySetting() {
  const [draft, setDraft] = useState(() => formatDictationDictionary(readDictationDictionary()));
  const [saved, setSaved] = useState(() => readDictationDictionary().length);
  const settings = useContext(SettingsLook);
  const save = () => {
    const entries = parseDictationDictionary(draft);
    saveDictationDictionary(entries);
    setDraft(formatDictationDictionary(entries));
    setSaved(entries.length);
  };
  const editor = (
    <div className="flex flex-col gap-2">
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={4}
        spellCheck={false}
        aria-label={t("voice.dictationDictionary")}
        placeholder="kubectl => kubectl"
        className="w-full rounded-lg border border-hairline/40 bg-inset px-3 py-2 font-mono text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          className="shrink-0 rounded-lg bg-control px-3 py-2 text-[13px] text-ink hover:bg-raised-hover"
        >
          {t("common.save")}
        </button>
        <span className="text-[12px] text-ink-secondary">{t("voice.dictationDictionary.saved", { count: saved })}</span>
      </div>
    </div>
  );
  if (settings) {
    return (
      <div data-dictation-dictionary className="contents">
        <SettingRow title={t("voice.dictationDictionary")} subtitle={t("voice.dictationDictionary.help")} leading={<span aria-hidden="true" />}>
          <span className="text-[12px] text-ink-secondary">{t("voice.dictationDictionary.saved", { count: saved })}</span>
        </SettingRow>
        <div className="px-3 pb-2.5">{editor}</div>
      </div>
    );
  }
  return (
    <div data-dictation-dictionary className="flex flex-col px-3 py-2.5">
      <div className="text-[14px] font-medium leading-5 text-ink">{t("voice.dictationDictionary")}</div>
      <div className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{t("voice.dictationDictionary.help")}</div>
      <div className="mt-2">{editor}</div>
    </div>
  );
}
