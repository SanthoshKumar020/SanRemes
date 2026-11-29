import { useRef, useState } from "react";
import { Check, Download, Link2, Upload } from "lucide-react";

import { downloadSnippetFile } from "@/lib/code-block";
import { copyText } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { createSystem, useSystems, type SystemRecord } from "@/lib/systems";
import { exportSystemJson, parseSystemImport, systemExportFileName, trySystemLink } from "@/lib/system-share";
import { orderPrebuiltSystems } from "./PrebuiltSystemsGallery";

/** The shareable listing: every System, built-in or yours, with a try-link to copy and a file to send on. */
export function SharedSystemsGallery() {
  const { systems, loading, error, refresh } = useSystems();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [imported, setImported] = useState("");
  const [importFailed, setImportFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const share = async (system: SystemRecord) => {
    setCopyFailed(false);
    const result = await copyText(trySystemLink(system.id));
    if (result === "copied") {
      setCopiedId(system.id);
      setTimeout(() => setCopiedId((current) => (current === system.id ? null : current)), 1200);
    } else {
      setCopyFailed(true);
    }
  };

  const importFile = async (file: File) => {
    setImported("");
    setImportFailed(false);
    const input = parseSystemImport(await file.text());
    if (!input) {
      setImportFailed(true);
      return;
    }
    try {
      const record = await createSystem(input);
      setImported(record.name);
    } catch {
      setImportFailed(true);
    }
  };

  if (loading) return <p className="text-[13px] leading-[18px] text-ink-secondary">{t("history.loading")}</p>;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[13px] leading-[18px] text-danger">{t("growth.shared.loadFailed")}</p>
        <button type="button" className="ui-button touch:min-h-10" onClick={() => void refresh()}>{t("common.tryAgain")}</button>
      </div>
    );
  }
  const builtins = orderPrebuiltSystems(systems.filter((system) => system.builtin));
  const own = systems.filter((system) => !system.builtin)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const ordered = [...builtins, ...own];

  return (
    <section aria-label={t("growth.shared.title")} className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("growth.shared.title")}</h2>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.shared.body")}</p>
      {copyFailed && <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("growth.shared.copyFailed")}</p>}
      {imported && <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.shared.imported", { name: imported })}</p>}
      {importFailed && <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("growth.shared.importFailed")}</p>}
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label={t("growth.shared.importFile")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importFile(file);
          }} />
        <button type="button" className="ui-button touch:min-h-10" onClick={() => fileRef.current?.click()}>
          <Upload size={16} aria-hidden="true" />
          {t("growth.shared.import")}
        </button>
      </div>
      {ordered.length === 0 ? (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.shared.empty")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {ordered.map((system) => (
            <li key={system.id} className="rounded-xl border border-hairline bg-card p-4">
              <h3 dir="auto" className="truncate text-[13px] font-medium leading-[18px] text-ink">{system.name}</h3>
              {system.description && (
                <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{system.description}</p>
              )}
              <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">
                {t("growth.shared.version", { version: String(system.version) })}
                {system.builtin ? ` · ${t("clarity.systems.builtIn")}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void share(system)}>
                  {copiedId === system.id ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
                  {copiedId === system.id ? t("growth.shared.shared") : t("growth.shared.share")}
                </button>
                <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                  onClick={() => downloadSnippetFile(systemExportFileName(system), exportSystemJson(system))}>
                  <Download size={16} aria-hidden="true" />
                  {t("growth.shared.export")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
