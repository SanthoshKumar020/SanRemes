import { Clapperboard, Crop, FileText, Film, HardDrive, Image as ImageIcon, LayoutTemplate, Palette, PenTool, SlidersHorizontal, Table2, type LucideIcon } from "lucide-react";

import { t } from "@/lib/i18n";
import { CRAFT_KINDS, CREATE_KINDS, type CraftKind, type CreateKind } from "@/lib/clarity-create";
import type { LocaleKey } from "@/locales";
import { openCreatePanel, type CreatePanelView } from "./CreatePanel";

const CRAFT_ICON: Record<CraftKind, LucideIcon> = {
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

const CREATE_ICON: Record<CreateKind, LucideIcon> = {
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

function ToolRow({ icon: Icon, name, desc, onOpen }: { icon: LucideIcon; name: string; desc: string; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl border border-hairline bg-card px-3 py-2.5 text-left hover:bg-raised-hover"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent" aria-hidden="true">
          <Icon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-ink">{name}</span>
          <span className="block truncate text-[13px] text-ink-secondary">{desc}</span>
        </span>
      </button>
    </li>
  );
}

/** Craft Studio as a destination: every craft tool, every creation type and the suite,
 * each opening the panel that already runs it. */
export function CraftStudioPage() {
  const open = (view: CreatePanelView, kind?: CreateKind, craftKind?: CraftKind) =>
    openCreatePanel({ view, ...(kind ? { kind } : {}), ...(craftKind ? { craftKind } : {}) });
  return (
    <main className="min-w-0 flex-1 overflow-y-auto bg-app">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8">
        <header>
          <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">{t("clarity.craft.title")}</h1>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("craftStudio.line")}</p>
        </header>
        <section aria-label={t("craftStudio.tools")}>
          <h2 className="mb-2 text-[12px] font-medium text-ink-tertiary">{t("craftStudio.tools")}</h2>
          <ul className="flex flex-col gap-2">
            {CRAFT_KINDS.map((entry) => {
              const Icon = CRAFT_ICON[entry];
              return (
                <ToolRow
                  key={entry}
                  icon={Icon}
                  name={t(CRAFT_NAME_KEY[entry])}
                  desc={t(CRAFT_DESC_KEY[entry])}
                  onOpen={() => open("craft", undefined, entry)}
                />
              );
            })}
          </ul>
        </section>
        <section aria-label={t("craftStudio.createTools")}>
          <h2 className="mb-2 text-[12px] font-medium text-ink-tertiary">{t("craftStudio.createTools")}</h2>
          <ul className="flex flex-col gap-2">
            {CREATE_KINDS.map((entry) => {
              const Icon = CREATE_ICON[entry];
              return (
                <ToolRow
                  key={entry}
                  icon={Icon}
                  name={t(CREATE_NAME_KEY[entry])}
                  desc={t(CREATE_DESC_KEY[entry])}
                  onOpen={() => open("create", entry)}
                />
              );
            })}
          </ul>
        </section>
        <section aria-label={t("craftStudio.moreTools")}>
          <h2 className="mb-2 text-[12px] font-medium text-ink-tertiary">{t("craftStudio.moreTools")}</h2>
          <ul className="flex flex-col gap-2">
            <ToolRow
              icon={LayoutTemplate}
              name={t("clarity.templates.title")}
              desc={t("clarity.templates.blankNote")}
              onOpen={() => open("templates")}
            />
            <ToolRow
              icon={HardDrive}
              name={t("clarity.suite.title")}
              desc={t("clarity.suite.line")}
              onOpen={() => open("suite")}
            />
          </ul>
        </section>
      </div>
    </main>
  );
}
