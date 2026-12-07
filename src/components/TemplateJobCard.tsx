import { useRef, useState } from "react";
import { Check, Circle, Copy, Download, FileUp, FolderUp, Link2, Minus, Pencil, Users, X } from "lucide-react";

import { SanRemesAvatar } from "@/components/Avatar";
import { fileAttachmentFromFile, type FileAttachment } from "@/lib/composer-attachments";
import { useCopyFeedback } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import type { OutcomeTemplate, TemplateInput } from "@/lib/outcome-templates";
import { readyBot } from "@/lib/ready-bots";
import { templateBlocked, useStartOutcome, type StartedOutcome } from "@/lib/start-outcome";
import { configuredAppSlugs, templateBadges, useAppLabels } from "@/lib/bot-capabilities";
import { useStore } from "@/state/store";
import { CapabilityBadges } from "./CapabilityBadges";

type InputStatus = "ready" | "skipped" | "pending";

/** A picked folder sends at most this many files, this much in all: a project folder can hold thousands. */
const FOLDER_UPLOAD_MAX_FILES = 50;
const FOLDER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** Folders a person never means to send for review: dependencies, build output, version control. */
const FOLDER_UPLOAD_SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "target", "vendor", "__pycache__", "coverage", ".next", ".turbo", ".cache", ".venv", "venv",
]);

/** What the bot can read: source, text and config files. Binaries, images and archives stay out. */
const FOLDER_UPLOAD_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "rb", "php", "java", "kt", "kts", "swift", "go", "rs",
  "c", "h", "cpp", "cc", "hh", "cs", "css", "scss", "less", "html", "vue", "svelte",
  "json", "yaml", "yml", "toml", "md", "markdown", "txt", "sql", "sh", "bash", "xml", "csv", "tsv",
]);

/** Extensionless files worth sending, by name. */
const FOLDER_UPLOAD_NAMES = new Set(["dockerfile", "makefile", "gemfile", "rakefile", "justfile"]);

export function folderRelativePath(file: File): string {
  return (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
}

/** The files from a picked folder worth sending for review, in order and within the caps: hidden files, skipped
 * folders and unreadable types stay out, so the bot gets the folder's contents instead of only its names. */
export function pickFolderUploads(files: readonly File[]): { upload: File[]; skipped: number } {
  const upload: File[] = [];
  let bytes = 0;
  let skipped = 0;
  for (const file of files) {
    const relative = folderRelativePath(file);
    const segments = relative.split("/");
    const basename = file.name.toLowerCase();
    const extension = file.name.includes(".") ? basename.split(".").at(-1) ?? "" : "";
    if (
      segments.some((segment) => segment.startsWith(".")) ||
      segments.some((segment) => FOLDER_UPLOAD_SKIP_DIRS.has(segment)) ||
      (!FOLDER_UPLOAD_EXTENSIONS.has(extension) && !FOLDER_UPLOAD_NAMES.has(basename))
    ) {
      skipped += 1;
      continue;
    }
    if (upload.length >= FOLDER_UPLOAD_MAX_FILES || bytes + file.size > FOLDER_UPLOAD_MAX_BYTES) {
      skipped += 1;
      continue;
    }
    upload.push(file);
    bytes += file.size;
  }
  return { upload, skipped };
}

function statusIcon(status: InputStatus) {
  if (status === "ready") return <Check size={13} aria-hidden="true" className="shrink-0 text-accent" />;
  if (status === "skipped") return <Minus size={13} aria-hidden="true" className="shrink-0 text-ink-tertiary" />;
  return <Circle size={13} aria-hidden="true" className="shrink-0 text-ink-tertiary" />;
}

/** One complete job: its checklist (what it needs, what it does, what you get), the action that collects
 * each input right on the card, and a Start button that stays shut until the required inputs are in — or
 * the person explicitly starts without them, with the gap named in the opening message. */
export function TemplateJobCard({ template, freshBot, onStarted, onDelete, onSaveEdit, onEdit, onExport, shareText, primary }: {
  template: OutcomeTemplate;
  freshBot?: boolean;
  onStarted?: (started: StartedOutcome) => void;
  /** A saved template's remove action: only saved templates carry one. */
  onDelete?: () => void;
  /** A saved template's edit action: only saved templates carry one. */
  onSaveEdit?: (patch: { name: string; firstTask: string }) => void;
  /** A saved template's edit and file-share actions: only saved templates carry them. */
  onEdit?: () => void;
  onExport?: () => void;
  /** A saved template's share text: its `.sanremes-template.json` content, copied for someone else to import. */
  shareText?: string;
  primary?: boolean;
}) {
  const { state, dispatch } = useStore();
  const starter = useStartOutcome({ freshBot, onStarted });
  const appLabels = useAppLabels();
  const [filesByInput, setFilesByInput] = useState<Partial<Record<string, FileAttachment>>>({});
  const [folder, setFolder] = useState<{ name: string; path?: string; files: string[] } | null>(null);
  const [folderAttachments, setFolderAttachments] = useState<FileAttachment[]>([]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [useSample, setUseSample] = useState(true);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [activeFileInput, setActiveFileInput] = useState<string | null>(null);
  const [activeFolderInput, setActiveFolderInput] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editFirstTask, setEditFirstTask] = useState("");
  const { state: copyState, copy } = useCopyFeedback(shareText ?? "");
  const copyLabel = copyState === "copied"
    ? t("savedTemplates.copied")
    : copyState === "failed"
      ? t("savedTemplates.copyFailed")
      : t("savedTemplates.copy");

  const openEdit = () => {
    setEditName(template.name);
    setEditFirstTask(template.firstTask);
    setEditing(true);
  };
  const saveEdit = () => {
    if (!editName.trim() || !editFirstTask.trim()) return;
    onSaveEdit?.({ name: editName.trim(), firstTask: editFirstTask.trim() });
    setEditing(false);
  };
  const fileRef = useRef<HTMLInputElement | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  const blocked = templateBlocked(template, state.config);
  const configuredApps = configuredAppSlugs(state.config);
  const selected = state.bots.find((bot) => bot.id === state.selectedId) ?? state.bots.find((bot) => !bot.hidden) ?? null;
  const badges = templateBadges(template, {
    configuredApps,
    appLabels,
    bot: !freshBot && template.kind === "system" ? selected ?? undefined : undefined,
  });
  const bot = template.kind === "bot" ? readyBot(template.targetId) : undefined;
  const busy = starter.systemBusyId === template.targetId;

  const status = (input: TemplateInput): InputStatus => {
    if (skipped.has(input.id)) return "skipped";
    if (input.kind === "file") {
      if (filesByInput[input.id]) return "ready";
      if (template.sampleFile && useSample) return "ready";
      return "pending";
    }
    if (input.kind === "folder") return folder ? "ready" : "pending";
    if (input.kind === "app") return configuredApps.has(input.app ?? "") ? "ready" : "pending";
    return "pending";
  };

  const missing = (template.inputs ?? []).filter((input) => input.required !== false && status(input) === "pending");
  const canStart = !blocked && missing.length === 0;

  const attachFile = async (inputId: string, file: File) => {
    setAttachError(null);
    try {
      const attachment = await fileAttachmentFromFile(file);
      if (!attachment) {
        setAttachError(t("outcomes.attachFailed", { error: file.name }));
        return;
      }
      setFilesByInput((prev) => ({ ...prev, [inputId]: attachment }));
      setSkipped((prev) => new Set([...prev].filter((id) => id !== inputId)));
      if (template.sampleFile) setUseSample(false);
    } catch (cause) {
      setAttachError(t("outcomes.attachFailed", { error: cause instanceof Error ? cause.message : file.name }));
    }
  };

  const removeFile = (inputId: string) => {
    setFilesByInput((prev) => {
      const next = { ...prev };
      delete next[inputId];
      return next;
    });
    if (template.sampleFile) setUseSample(true);
  };

  const removeFolder = () => {
    setFolder(null);
  };

  const chooseFolder = async (inputId: string) => {
    // The active input is known the moment the person taps: record it before the desktop picker
    // resolves, so the folder input's change handler can always tell which input it came from.
    setActiveFolderInput(inputId);
    const picked = await window.ogb?.pickFolder?.();
    if (picked) {
      const name = picked.split(/[\\/]/).filter(Boolean).at(-1) ?? picked;
      setFolder({ name, path: picked, files: [] });
      setFolderAttachments([]);
      setSkipped((prev) => new Set([...prev].filter((id) => id !== inputId)));
      return;
    }
    folderRef.current?.click();
  };

  const onFolderFiles = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (list.length === 0 || !activeFolderInput) return;
    const relative = folderRelativePath(list[0]!);
    const name = relative.split("/")[0] ?? list[0]!.name;
    const picked = pickFolderUploads(list);
    setAttachError(null);
    const uploaded: { file: File; attachment: FileAttachment }[] = [];
    for (const file of picked.upload) {
      try {
        const attachment = await fileAttachmentFromFile(file, true);
        if (attachment) uploaded.push({ file, attachment });
      } catch {
        // Over the per-file limit: left out with the other skipped files.
      }
    }
    if (uploaded.length === 0) {
      setAttachError(t("outcomes.folderNothingUploadable"));
      return;
    }
    setFolderAttachments(uploaded.map((entry) => entry.attachment));
    setFolder({ name, files: uploaded.map((entry) => folderRelativePath(entry.file)) });
    setSkipped((prev) => new Set([...prev].filter((id) => id !== activeFolderInput)));
  };

  const start = () => {
    if (!canStart) return;
    starter.startTemplate(template, {
      sample: useSample,
      attachments: [
        ...Object.values(filesByInput).filter((attachment): attachment is FileAttachment => attachment !== undefined),
        ...folderAttachments,
      ],
      folder: folder ?? undefined,
      missingInputs: [...skipped].map((id) => template.inputs?.find((input) => input.id === id)?.label ?? id),
    });
  };

  const skipMissing = () => {
    setSkipped(new Set([...skipped, ...missing.filter((input) => input.kind !== "app").map((input) => input.id)]));
  };

  const inputAction = (input: TemplateInput) => {
    const current = status(input);
    if (input.kind === "file") {
      const attached = filesByInput[input.id];
      return (
        <>
          {current === "ready" && attached && <span className="text-ink-secondary">{t("outcomes.attached", { name: attached.name })}</span>}
          {current === "ready" && attached && (
            <button type="button" aria-label={t("outcomes.removeAttachment", { name: attached.name })} title={t("outcomes.removeAttachment", { name: attached.name })}
              onClick={() => removeFile(input.id)}
              className="flex size-6 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
              <X size={12} aria-hidden="true" />
            </button>
          )}
          {current === "ready" && !attached && template.sampleFile && (
            <span className="text-ink-secondary">{t("outcomes.sampleFile", { name: template.sampleFile.name })}</span>
          )}
          {current === "skipped" && <span className="text-ink-tertiary">{t("outcomes.skipped")}</span>}
          <button type="button" className="shrink-0 rounded text-[12px] font-medium text-accent hover:underline"
            onClick={() => { setActiveFileInput(input.id); fileRef.current?.click(); }}>
            <span className="inline-flex items-center gap-1"><FileUp size={12} aria-hidden="true" /> {t("outcomes.attachFile")}</span>
          </button>
        </>
      );
    }
    if (input.kind === "folder") {
      return (
        <>
          {current === "ready" && folder && (
            <span className="text-ink-secondary">
              {folder.path
                ? t("outcomes.folderPickedNoCount", { name: folder.name })
                : t("outcomes.folderPicked", { name: folder.name, count: folder.files.length })}
            </span>
          )}
          {current === "ready" && folder && (
            <button type="button" aria-label={t("outcomes.removeAttachment", { name: folder.name })} title={t("outcomes.removeAttachment", { name: folder.name })}
              onClick={removeFolder}
              className="flex size-6 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
              <X size={12} aria-hidden="true" />
            </button>
          )}
          {current === "skipped" && <span className="text-ink-tertiary">{t("outcomes.skipped")}</span>}
          <button type="button" className="shrink-0 rounded text-[12px] font-medium text-accent hover:underline"
            onClick={() => void chooseFolder(input.id)}>
            <span className="inline-flex items-center gap-1"><FolderUp size={12} aria-hidden="true" /> {t("outcomes.chooseFolder")}</span>
          </button>
        </>
      );
    }
    return (
      <button type="button" className="shrink-0 rounded text-[12px] font-medium text-accent hover:underline"
        onClick={() => dispatch({ type: "togglePlugins", open: true, surface: "apps" })}>
        <span className="inline-flex items-center gap-1"><Link2 size={12} aria-hidden="true" /> {t("outcomes.connectApp", { app: appLabels.get(input.app ?? "") ?? input.label })}</span>
      </button>
    );
  };

  return (
    <li className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <div className="flex items-center gap-3">
        {bot
          ? <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
          : <Users size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-ink">{template.name}</p>
          <CapabilityBadges badges={badges} />
        </div>
        <button type="button" disabled={!canStart || busy} data-primary={primary || undefined}
          onClick={start} title={blocked ? t(blocked) : missing.length ? t("outcomes.startNeedsInputs") : undefined}
          className="ui-button ui-button-sm shrink-0 touch:min-h-10">
          {busy ? t("clarity.systems.using") : t("outcomes.start")}
        </button>
        {(onEdit || onSaveEdit) && (
          <button type="button" onClick={onEdit ?? openEdit} aria-label={t("savedTemplates.edit")} title={t("savedTemplates.edit")}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            <Pencil size={14} aria-hidden="true" />
          </button>
        )}
        {onExport && (
          <button type="button" onClick={onExport} aria-label={t("savedTemplates.export")} title={t("savedTemplates.export")}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            <Download size={14} aria-hidden="true" />
          </button>
        )}
        {shareText !== undefined && (
          <button type="button" onClick={copy} aria-label={copyState === "idle" ? t("savedTemplates.copy") : copyLabel} title={copyLabel}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            {copyState === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </button>
        )}
        {onDelete && (
          <button type="button" onClick={onDelete} aria-label={t("savedTemplates.delete")} title={t("savedTemplates.delete")}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {editing ? (
        <div className="mt-2 border-t border-hairline/40 pt-2">
          <label className="block text-[12px] font-medium leading-5 text-ink">
            {t("savedTemplates.editName")}
            <input value={editName} onChange={(event) => setEditName(event.target.value)} dir="auto"
              className="mt-1 w-full rounded-lg bg-inset px-2.5 py-2 text-[13px] font-normal text-ink focus:outline-none" />
          </label>
          <label className="mt-2 block text-[12px] font-medium leading-5 text-ink">
            {t("savedTemplates.editPrompt")}
            <textarea value={editFirstTask} onChange={(event) => setEditFirstTask(event.target.value)} rows={4} dir="auto"
              className="mt-1 w-full resize-y rounded-lg bg-inset px-2.5 py-2 text-[13px] font-normal leading-5 text-ink focus:outline-none" />
          </label>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={!editName.trim() || !editFirstTask.trim()} onClick={saveEdit}
              className="ui-button ui-button-sm ui-button-primary touch:min-h-10">
              {t("common.save")}
            </button>
            <button type="button" onClick={() => setEditing(false)}
              className="ui-button ui-button-sm touch:min-h-10">
              {t("common.cancel")}
            </button>
          </div>
        </div>
      ) : (
      <div className="mt-2 border-t border-hairline/40 pt-2 text-[12px] leading-5 text-ink-secondary">
        <p className="font-medium text-ink">{t("outcomes.needs")}</p>
        {(template.inputs ?? []).length === 0 && <p>{t("outcomes.needsNothing")}</p>}
        {(template.inputs ?? []).map((input) => (
          <p key={input.id} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {statusIcon(status(input))}
            <span>{input.label}</span>
            {inputAction(input)}
          </p>
        ))}
        {template.does && (
          <p className="mt-1">
            <span className="font-medium text-ink">{t("outcomes.does")}: </span>
            {template.does}
          </p>
        )}
        <p className="mt-1">
          <span className="font-medium text-ink">{t("outcomes.gets")}: </span>
          {template.outcome}
        </p>
      </div>
      )}
      {blocked && <p className="mt-1.5 text-[12px] leading-4 text-ink-tertiary">{t(blocked)}</p>}
      {missing.length > 0 && !blocked && (
        <button type="button" onClick={skipMissing}
          className="mt-1.5 rounded text-[12px] leading-4 text-ink-secondary underline-offset-2 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
          {t("outcomes.startWithout")}
        </button>
      )}
      {attachError && <p role="alert" className="mt-1.5 text-[12px] leading-4 text-danger">{attachError}</p>}
      {starter.useError && <p role="alert" className="mt-1.5 text-[12px] leading-4 text-danger">{starter.useError}</p>}
      <input ref={fileRef} type="file" hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file && activeFileInput) void attachFile(activeFileInput, file);
          event.target.value = "";
        }} />
      <input ref={folderRef} type="file" hidden multiple {...{ webkitdirectory: "" }}
        onChange={(event) => { void onFolderFiles(event.target.files); event.target.value = ""; }} />
      {starter.dialog}
    </li>
  );
}
