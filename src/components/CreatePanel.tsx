import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clapperboard, Crop, FileText, Film, HardDrive, Image as ImageIcon, LayoutTemplate, Palette, PenTool, Plus, SlidersHorizontal, Table2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { applyCreativePreset, CREATIVE_PRESETS } from "@/lib/creative-presets";
import { useMcpServers } from "@/lib/mcp-servers";
import { useStore } from "@/state/store";
import {
  ARTIFACT_TEMPLATES,
  CRAFT_KINDS,
  CREATE_KINDS,
  craftStarterPrompt,
  createKindTakesTitle,
  currentComposerDraftId,
  startInChat,
  starterPrompt,
  type CraftKind,
  type CreateKind,
  type TemplateEntry,
} from "@/lib/clarity-create";

export type CreatePanelView = "create" | "craft" | "templates" | "suite";

export interface OpenCreatePanelDetail {
  view?: CreatePanelView;
  kind?: CreateKind;
  craftKind?: CraftKind;
  templateId?: string;
}

const OPEN_EVENT = "sanremes:open-create-panel";

export function openCreatePanel(detail: OpenCreatePanelDetail = {}) {
  window.dispatchEvent(new CustomEvent<OpenCreatePanelDetail>(OPEN_EVENT, { detail }));
}

const CREATE_ICON: Record<CreateKind, typeof ImageIcon> = {
  image: ImageIcon,
  video: Clapperboard,
  document: FileText,
  spreadsheet: Table2,
  whiteboard: PenTool,
};

const CREATE_NAME_KEY: Record<CreateKind, LocaleKey> = {
  image: "clarity.create.image",
  video: "clarity.create.video",
  document: "clarity.create.document",
  spreadsheet: "clarity.create.spreadsheet",
  whiteboard: "clarity.create.whiteboard",
};

const CREATE_DESC_KEY: Record<CreateKind, LocaleKey> = {
  image: "clarity.create.imageDesc",
  video: "clarity.create.videoDesc",
  document: "clarity.create.documentDesc",
  spreadsheet: "clarity.create.spreadsheetDesc",
  whiteboard: "clarity.create.whiteboardDesc",
};

const CRAFT_ICON: Record<CraftKind, typeof Palette> = {
  art: Palette,
  film: Film,
  photo: Crop,
  effects: SlidersHorizontal,
};

const CRAFT_NAME_KEY: Record<CraftKind, LocaleKey> = {
  art: "clarity.craft.art",
  film: "clarity.craft.film",
  photo: "clarity.craft.photo",
  effects: "clarity.craft.effects",
};

const CRAFT_DESC_KEY: Record<CraftKind, LocaleKey> = {
  art: "clarity.craft.artDesc",
  film: "clarity.craft.filmDesc",
  photo: "clarity.craft.photoDesc",
  effects: "clarity.craft.effectsDesc",
};

const VIEW_TITLE_KEY: Record<CreatePanelView, LocaleKey> = {
  create: "clarity.create.title",
  craft: "clarity.craft.title",
  templates: "clarity.templates.title",
  suite: "clarity.suite.title",
};

const VIEW_TAB_KEY: Record<CreatePanelView, LocaleKey> = {
  create: "clarity.create.tabCreate",
  craft: "clarity.create.tabCraft",
  templates: "clarity.create.tabTemplates",
  suite: "clarity.create.tabSuite",
};

const VIEW_ICON: Record<CreatePanelView, typeof Plus> = {
  create: Plus,
  craft: Palette,
  templates: LayoutTemplate,
  suite: HardDrive,
};

const VIEWS: ReadonlyArray<CreatePanelView> = ["create", "craft", "templates", "suite"];

/** Craft Anything's stored MCP server, by the name its registration uses. */
function craftAnythingServer(servers: { name: string; enabled: boolean }[] | null, error: boolean): "checking" | "configured" | "off" | "missing" | "error" {
  if (error) return "error";
  if (!servers) return "checking";
  const found = servers.find((server) => server.name === "craft-anything");
  if (!found) return "missing";
  return found.enabled ? "configured" : "off";
}

/** The Craft Anything MCP status, live from the stored-server list: its own component so the
 * list is only fetched while the Craft Studio view is open. */
function CraftMcpStatus() {
  const { servers, error } = useMcpServers();
  const mcp = craftAnythingServer(servers, error);
  return (
    <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
      <p className="text-[14px] font-medium text-ink">{t("clarity.craft.mcpTitle")}</p>
      <p className="text-[13px] text-ink-secondary">
        {mcp === "checking" ? t("clarity.craft.mcpChecking")
          : mcp === "configured" ? t("clarity.craft.mcpConfigured")
          : mcp === "off" ? t("clarity.craft.mcpOff")
          : mcp === "error" ? t("clarity.craft.mcpError")
          : t("clarity.craft.mcpMissing")}
        {mcp === "missing" ? ` ${t("clarity.craft.mcpMissingDetail")}` : ""}
      </p>
    </div>
  );
}

export function CreatePanel() {
  const { state } = useStore();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<CreatePanelView>("create");
  const [kind, setKind] = useState<CreateKind>("image");
  const [craft, setCraft] = useState<CraftKind>("art");
  const [template, setTemplate] = useState<TemplateEntry | null>(null);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  useModalDialog(dialogRef, () => setOpen(false));

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenCreatePanelDetail>).detail ?? {};
      if (detail.view) setView(detail.view);
      if (detail.kind) {
        setKind(detail.kind);
        setTemplate(null);
      }
      if (detail.craftKind) {
        setCraft(detail.craftKind);
        setView("craft");
      }
      if (detail.templateId) {
        const picked = ARTIFACT_TEMPLATES.find((entry) => entry.id === detail.templateId);
        if (picked) {
          setTemplate(picked);
          setKind(picked.kind);
          setView("create");
        }
      }
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  if (!open) return null;

  const draftId = currentComposerDraftId(state);
  const startDisabled = !draftId || !prompt.trim();
  const startCreate = () => {
    if (!draftId || !prompt.trim()) return;
    startInChat(draftId, starterPrompt({ kind, title, prompt, template: template ?? undefined }));
    setOpen(false);
  };
  const startCraft = () => {
    if (!draftId || !prompt.trim()) return;
    startInChat(draftId, craftStarterPrompt(craft, prompt));
    setOpen(false);
  };
  const useTemplate = (entry: TemplateEntry) => {
    setTemplate(entry);
    setKind(entry.kind);
    setView("create");
  };
  const usePreset = (id: (typeof CREATIVE_PRESETS)[number]["id"]) => {
    const preset = CREATIVE_PRESETS.find((entry) => entry.id === id);
    if (!preset) return;
    const applied = applyCreativePreset(preset);
    setKind(applied.kind);
    setTemplate(applied.template);
    setTitle(applied.title);
    setPrompt(applied.prompt);
    setView("create");
  };
  const typeRow = (key: string, selected: boolean, onPick: () => void, icon: ReactNode, name: string, desc: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left",
        selected ? "border-accent/40 bg-accent/10" : "border-hairline bg-card hover:bg-raised-hover",
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium text-ink">{name}</span>
        <span className="block truncate text-[13px] text-ink-secondary">{desc}</span>
      </span>
    </button>
  );

  const promptField = (label: string, hint?: string) => (
    <div>
      <label htmlFor="clarity-prompt" className="mb-1 block text-[13px] font-medium text-ink">{label}</label>
      <textarea
        id="clarity-prompt"
        dir="auto"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        placeholder={t("clarity.create.promptPlaceholder")}
        rows={3}
        className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[14px] text-ink placeholder:text-ink-tertiary focus:border-focus focus:outline-none"
      />
      {hint && <p className="mt-1 text-[12px] text-ink-tertiary">{hint}</p>}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-6 pt-[10vh] [:root[data-skin=daylight]_&]:bg-black/[0.18]"
      onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t(VIEW_TITLE_KEY[view])}
        className="popover-surface flex max-h-[min(640px,80vh)] w-full max-w-[600px] flex-col overflow-hidden rounded-[var(--radius-menu)] border border-hairline/50 bg-menu shadow-2xl shadow-black/60"
      >
        <div className="flex items-center gap-2 border-b border-hairline/40 px-4 py-3">
          <h2 className="flex-1 truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">{t(VIEW_TITLE_KEY[view])}</h2>
          <button
            type="button"
            aria-label={t("clarity.create.close")}
            onClick={() => setOpen(false)}
            className="ui-icon-button"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="flex gap-1 border-b border-hairline/40 px-4 py-2" role="tablist" aria-label={t("clarity.create.title")}>
          {VIEWS.map((tab) => {
            const Icon = VIEW_ICON[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={view === tab}
                onClick={() => setView(tab)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px]",
                  view === tab ? "bg-ink/[0.09] font-medium text-ink" : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink",
                )}
              >
                <Icon size={14} aria-hidden="true" />
                {t(VIEW_TAB_KEY[tab])}
              </button>
            );
          })}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {view === "create" && (
            <div className="flex flex-col gap-3">
              <div>
                <p className="mb-2 text-[12px] font-medium text-ink-tertiary">{t("clarity.presets.title")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {CREATIVE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => usePreset(preset.id)}
                      title={t(preset.descriptionKey)}
                      className="rounded-full border border-hairline bg-card px-3 py-1.5 text-[13px] text-ink hover:bg-raised-hover"
                    >
                      {t(preset.nameKey)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {CREATE_KINDS.map((entry) => {
                  const Icon = CREATE_ICON[entry];
                  return typeRow(entry, kind === entry, () => { setKind(entry); setTemplate(null); }, <Icon size={16} aria-hidden="true" />, t(CREATE_NAME_KEY[entry]), t(CREATE_DESC_KEY[entry]));
                })}
              </div>
              {template && (
                <p className="flex items-center gap-2 text-[13px] text-ink-secondary">
                  <span>{t("clarity.create.templatePicked")}: {t(template.nameKey)}</span>
                  <button type="button" onClick={() => setTemplate(null)} className="text-accent-text underline-offset-2 hover:underline">
                    {t("clarity.create.clearTemplate")}
                  </button>
                </p>
              )}
              {createKindTakesTitle(kind) && (
                <div>
                  <label htmlFor="clarity-title" className="mb-1 block text-[13px] font-medium text-ink">{t("clarity.create.titleLabel")}</label>
                  <input
                    id="clarity-title"
                    dir="auto"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t("clarity.create.titlePlaceholder")}
                    className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[14px] text-ink placeholder:text-ink-tertiary focus:border-focus focus:outline-none"
                  />
                </div>
              )}
              {promptField(t("clarity.create.promptLabel"), kind === "video" ? t("clarity.create.videoHint") : undefined)}
              {!draftId && <p role="status" className="text-[13px] text-ink-secondary">{t("clarity.create.noChat")}</p>}
              <div>
                <button type="button" onClick={startCreate} disabled={startDisabled} className="ui-button ui-button-primary">
                  {t("clarity.create.start")}
                </button>
              </div>
            </div>
          )}
          {view === "craft" && (
            <div className="flex flex-col gap-3">
              <CraftMcpStatus />
              <div className="flex flex-col gap-2">
                {CRAFT_KINDS.map((entry) => {
                  const Icon = CRAFT_ICON[entry];
                  return typeRow(entry, craft === entry, () => setCraft(entry), <Icon size={16} aria-hidden="true" />, t(CRAFT_NAME_KEY[entry]), t(CRAFT_DESC_KEY[entry]));
                })}
              </div>
              {promptField(t("clarity.create.promptLabel"))}
              {!draftId && <p role="status" className="text-[13px] text-ink-secondary">{t("clarity.create.noChat")}</p>}
              <div>
                <button type="button" onClick={startCraft} disabled={startDisabled} className="ui-button ui-button-primary">
                  {t("clarity.create.start")}
                </button>
              </div>
            </div>
          )}
          {view === "templates" && (
            <div className="flex flex-col gap-4">
              {([
                ["clarity.templates.documents", ARTIFACT_TEMPLATES.filter((entry) => entry.template === "doc")],
                ["clarity.templates.presentations", ARTIFACT_TEMPLATES.filter((entry) => entry.template === "slides")],
                ["clarity.templates.designs", ARTIFACT_TEMPLATES.filter((entry) => entry.template === "design")],
              ] as const).map(([groupKey, entries]) => (
                <section key={groupKey} aria-label={t(groupKey)}>
                  <h3 className="mb-2 text-[12px] font-medium text-ink-tertiary">{t(groupKey)}</h3>
                  <div className="flex flex-col gap-2">
                    {entries.map((entry) => (
                      <div key={entry.id} className="flex items-center gap-3 rounded-xl border border-hairline bg-card px-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium text-ink">{t(entry.nameKey)}</span>
                          <span className="block truncate text-[13px] text-ink-secondary">{t(entry.descriptionKey)}</span>
                        </span>
                        <button type="button" onClick={() => useTemplate(entry)} className="ui-button ui-button-sm shrink-0">
                          {t("clarity.templates.use")}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <p className="text-[13px] text-ink-secondary">{t("clarity.templates.blankNote")}</p>
            </div>
          )}
          {view === "suite" && (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-ink-secondary">{t("clarity.suite.line")}</p>
              {([
                { nameKey: "clarity.suite.image", detailKey: "clarity.suite.imageDetail", kind: "image" as CreateKind },
                { nameKey: "clarity.suite.video", detailKey: "clarity.suite.videoDetail", kind: "video" as CreateKind },
                { nameKey: "clarity.suite.docs", detailKey: "clarity.suite.docsDetail", kind: "document" as CreateKind },
                { nameKey: "clarity.suite.sheets", detailKey: "clarity.suite.sheetsDetail", kind: "spreadsheet" as CreateKind },
              ] as Array<{ nameKey: LocaleKey; detailKey: LocaleKey; kind: CreateKind }>).map((row) => (
                <div key={row.nameKey} className="flex items-center gap-3 rounded-xl border border-hairline bg-card px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-ink">{t(row.nameKey)}</span>
                    <span className="block text-[13px] text-ink-secondary">{t(row.detailKey)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => { setKind(row.kind); setTemplate(null); setView("create"); }}
                    className="ui-button ui-button-sm shrink-0"
                  >
                    {t("clarity.suite.create")}
                  </button>
                </div>
              ))}
              <p className="text-[13px] text-ink-secondary">{t("clarity.suite.paidNote")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
