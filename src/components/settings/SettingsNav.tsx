import { useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Laptop, Search, X } from "lucide-react";
import { cloudColor } from "@/lib/cloud-look";
import { placeInitials } from "@/lib/places";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { productName } from "@/lib/brand";
import { useStoreSelector } from "@/state/store-select";
import { InitialsAvatar } from "../Avatar";
import { PlaceMark } from "../PlacesRail";
import { profileInitials } from "../SidebarProfileMenu";
import { SettingsTag } from "../SettingsPrimitives";
import { useYou } from "./account-summary";
import { devicesDot, devicesPlaceKey, useDevicesSignal, type NavDot } from "./devices-signal";
import type { SettingsPlace } from "./settings-context";
import { pageById, type SearchHit, type SettingsContext, type SettingsOwner, type SettingsPage, type SettingsPageId } from "./settings-index";
import { useUpdaterState } from "@/lib/updater";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { keySection, type KeyEntry } from "../keys/key-catalog";
import { hitScope, scopeLabelKey, scopeLabelParams } from "./settings-scope";
import { HELP_CENTER_URL, desktopAppVersion } from "@/lib/app-links";
import { groupSettingsPages, type SettingsGroup } from "@/lib/progressive-disclosure";

const GROUP_LABEL: Record<SettingsGroup, Parameters<typeof t>[0]> = {
  basics: "settings.group.basics",
  company: "settings.group.company",
  advanced: "settings.section.advanced",
};

export const NAV_ITEM = "relative flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg px-[9px] py-[7px] text-left text-[13px] leading-5 text-ink transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

/** A place's badge as its rail circle draws it; with no colour of its own (This computer, or a Cloud in a browser) it is a
 * quiet filled tile with an edge, so it never vanishes on the sheet. */
export function PlaceBadge({ place, size }: { place: Pick<SettingsPlace, "kind" | "name" | "color"> & { named?: boolean }; size: number }) {
  if (cloudColor(place.color)) {
    return <PlaceMark place={{ kind: place.kind === "server" ? "cloud" : place.kind, name: place.name, color: place.color, ...(place.named ? { named: true as const } : {}) }} size={size} />;
  }
  const glyph = size <= 14 ? 10 : size <= 20 ? 12 : 14;
  return (
    <span aria-hidden="true" data-place-badge={place.kind}
      className="grid shrink-0 place-items-center bg-ink/[0.06] font-semibold leading-none text-ink-secondary shadow-[inset_0_0_0_0.5px_var(--settings-edge)]"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), fontSize: Math.max(7, Math.round(size * 0.4)) }}>
      {place.kind === "computer" && !place.named ? <Laptop size={glyph} /> : placeInitials(place.name)}
    </span>
  );
}

export function AppIcon({ size }: { size: number }) {
  // A 0.5 px edge keeps the tile's shape on a dark sheet, where its own black would melt into Midnight's.
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      <img src="/app-icon.svg" alt="" width={size} height={size} className="rounded-[6px]" style={{ width: size, height: size }} />
      <span aria-hidden="true" className="absolute inset-0 rounded-[6px] shadow-[inset_0_0_0_0.5px_var(--settings-edge)]" />
    </span>
  );
}

export function YouAvatar({ size }: { size: number }) {
  const { profile } = useYou();
  return <InitialsAvatar initials={profileInitials(profile)} avatarUrl={profile?.avatarUrl} size={size} fontSize={Math.round(size * 0.42)} className="bg-ink/[0.08]" />;
}

/** The place's one status line under its name: bots on This computer, power on a Cloud. */
export function usePlaceSubLine(place: SettingsPlace): string {
  const count = useStoreSelector((state) => (place.kind === "computer" ? state.bots.length : 0));
  const update = useUpdaterState();
  if (update?.status === "downloaded" && place.kind === "computer") return t("sidebar.update.readyShort");
  if (place.kind === "computer") {
    return count === 0 ? t("settings.place.botsNone") : count === 1 ? t("settings.place.botsOne") : t("settings.place.botsMany", { count });
  }
  return place.kind === "server" ? t("settings.place.running") : t("settings.place.alwaysOn");
}

export function useAppSubLine(desktop: boolean): string {
  const update = useUpdaterState();
  if (!desktop) return t("settings.scope.browser");
  if (update?.status === "downloaded") return t("settings.app.updateReadyLine", { version: desktopAppVersion() });
  return t("settings.app.upToDateLine", { version: desktopAppVersion() });
}

export function ownerLabel(owner: SettingsOwner, place: SettingsPlace, desktop: boolean): string {
  if (owner === "place") return place.name;
  if (owner === "account") return t("settings.page.account");
  return desktop ? t("settings.page.app") : t("settings.page.browser");
}

export function pageLabel(page: SettingsPage): string {
  return t(page.labelKey);
}

type Dot = { tone: NavDot; label: string };

/** The mark beside Computers, said in words too: amber while a device needs the person. */
function useDevicesDot(place: SettingsPlace): Dot | null {
  const seen = useDevicesSignal(devicesPlaceKey(place));
  if (!seen) return null;
  const tone = devicesDot(seen);
  return tone && { tone, label: t("settings.nav.devicesNeedYou") };
}

function PageDot({ dot }: { dot: Dot }) {
  return <span role="img" aria-label={dot.label} title={dot.label} data-settings-dot={dot.tone} className={cn("size-1.5 shrink-0 rounded-full", dot.tone === "success" ? "bg-success" : "bg-warning")} />;
}

function PageItem({ page, label, current, dot, onOpen }: { page: SettingsPage; label: string; current: boolean; dot?: Dot | null; onOpen: () => void }) {
  const Icon = page.icon;
  return (
    <button type="button" data-settings-page={page.id} data-settings-section={page.id} aria-current={current ? "page" : undefined} onClick={onOpen}
      className={cn(NAV_ITEM, current ? "bg-menu-active font-medium" : "hover:bg-menu-hover")}>
      <span className="flex w-6 shrink-0 justify-center">{Icon && <Icon size={16} aria-hidden="true" className={current ? "text-ink" : "text-ink-secondary"} />}</span>
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-hidden" title={label}>
        <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap [grid-area:1/1]">{label}</span>
        <span aria-hidden="true" className="invisible h-0 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium [grid-area:1/1]">{label}</span>
      </span>
      {dot && <PageDot dot={dot} />}
    </button>
  );
}

export interface NavProps {
  ctx: SettingsContext;
  place: SettingsPlace;
  pages: SettingsPage[];
  current: SettingsPageId | null;
  query: string;
  hits: SearchHit[];
  onQuery: (query: string) => void;
  onOpen: (page: SettingsPageId) => void;
  onHit: (hit: SearchHit) => void;
  /** keys from the key catalog, opened at their own field */
  keyHits: KeyEntry[];
  onKey: (entry: KeyEntry) => void;
  onClose: () => void;
  narrow: boolean;
}

export function SettingsSearchField({ query, onQuery, onClose, onFirst }: { query: string; onQuery: (query: string) => void; onClose: () => void; onFirst: () => void }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 rounded-lg border-[0.5px] border-(--settings-edge) px-2 focus-within:border-ink/25">
      <Search size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
      <input
        data-settings-search
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); onFirst(); return; }
          if (event.key !== "Escape") return;
          event.stopPropagation();
          if (query) onQuery("");
          else onClose();
        }}
        placeholder={t("settings.searchAria")}
        aria-label={t("settings.searchAria")}
        className="h-full w-full min-w-0 text-ellipsis bg-transparent text-[13px] leading-5 text-ink outline-none placeholder:text-ink-tertiary"
      />
      {query ? (
        <button type="button" aria-label={t("settings.search.clear")} onClick={() => onQuery("")} className="flex size-4 shrink-0 cursor-pointer items-center justify-center text-ink-tertiary hover:text-ink">
          <X size={12} aria-hidden="true" />
        </button>
      ) : (
        <kbd aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border-[0.5px] border-(--settings-edge) font-sans text-[11px] font-medium leading-4 text-ink-tertiary">/</kbd>
      )}
    </div>
  );
}

function moveFocus(event: ReactKeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button[data-settings-page], button[data-settings-hit]")];
  const at = items.indexOf(document.activeElement as HTMLElement);
  if (at < 0 && event.key !== "Home" && event.key !== "End") return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
  items[next]?.focus();
}

/** Sections under the place's name, grouped Basics / Company / Advanced so a
 * new user reads the everyday pages first; grouping only, nothing hidden. */
export function SettingsNav({ ctx, place, pages, current, query, hits, keyHits, onKey, onQuery, onOpen, onHit, onClose, narrow }: NavProps) {
  const placeLine = usePlaceSubLine(place);
  const devicesMark = useDevicesDot(place);
  const listRef = useRef<HTMLDivElement>(null);
  const dot = (page: SettingsPageId) => (page === "computers" ? devicesMark : null);
  const searching = query.trim() !== "";
  return (
    <nav aria-label={t("settings.title")} className={cn("flex min-h-0 flex-col", narrow ? "flex-1" : "w-[220px] shrink-0 shadow-[inset_-0.5px_0_0_var(--settings-edge)]")}>
      <div className={cn("shrink-0", narrow ? "px-4 pb-2" : "p-3 pb-0")}>
        <SettingsSearchField query={query} onQuery={onQuery} onClose={onClose}
          onFirst={() => listRef.current?.querySelector<HTMLElement>("button[data-settings-hit], button[data-settings-page]")?.focus()} />
      </div>
      <div className={cn("flex shrink-0 items-center gap-2", narrow ? "px-4 py-2" : "px-5 py-2")}>
        <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-[6px]"><PlaceBadge place={place} size={24} /></span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[14px] font-medium leading-[18px] text-ink">{place.name}</span>
          <span className="truncate text-[12px] leading-4 text-ink-secondary">{placeLine}</span>
        </span>
      </div>
      <div ref={listRef} onKeyDown={moveFocus} className={cn("settings-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto", narrow ? "px-2 pb-4 pt-1" : "px-3 pb-3 pt-1")}>
        {searching ? <SearchResults ctx={ctx} place={place} hits={hits} keyHits={keyHits} onKey={onKey} query={query} onHit={onHit} /> : groupSettingsPages(pages).map(({ group, pages: grouped }) => (
          <div key={group} data-settings-group={group} className="flex flex-col gap-0.5">
            <h3 className="px-2 pb-1 pt-3 text-[12px] font-medium leading-4 text-ink-tertiary first:pt-1">{t(GROUP_LABEL[group])}</h3>
            {grouped.map((page) => narrow ? (
              <button key={page.id} type="button" data-settings-page={page.id} data-settings-section={page.id} onClick={() => onOpen(page.id)}
                className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[14px] leading-5 text-ink hover:bg-menu-hover">
                <span className="flex w-6 shrink-0 justify-center">{page.icon && <page.icon size={16} aria-hidden="true" className="text-ink-secondary" />}</span>
                <span className="min-w-0 flex-1 truncate">{t(page.labelKey)}</span>
                {dot(page.id) && <PageDot dot={dot(page.id)!} />}
                <ChevronRight size={14} aria-hidden="true" className="text-ink-tertiary rtl:-scale-x-100" />
              </button>
            ) : (
              <PageItem key={page.id} page={page} label={t(page.labelKey)} current={current === page.id} dot={dot(page.id)} onOpen={() => onOpen(page.id)} />
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

function SearchResults({ ctx, place, hits, keyHits, onKey, query, onHit }: {
  ctx: SettingsContext; place: SettingsPlace; hits: SearchHit[]; keyHits: KeyEntry[]; onKey: (entry: KeyEntry) => void; query: string; onHit: (hit: SearchHit) => void;
}) {
  const here = hits.filter((hit) => !hit.elsewhere).slice(0, 8);
  const elsewhere = hits.filter((hit) => hit.elsewhere).slice(0, 8);
  if (here.length === 0 && elsewhere.length === 0 && keyHits.length === 0) {
    return (
      <div data-settings-no-match="" className="flex flex-col items-center gap-1 px-2 py-6 text-center">
        <p className="text-[13px] leading-[18px] text-ink-secondary">{t("settings.noMatch", { query: query.trim() })}</p>
        <a href={HELP_CENTER_URL} target="_blank" rel="noreferrer" className="text-[12px] leading-4 text-accent-text hover:underline">{t("settings.search.helpCenter")}</a>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-0.5" data-settings-results="">
      {here.map((hit) => <HitRow key={`h:${hit.entry.id}`} ctx={ctx} place={place} hit={hit} query={query} onHit={onHit} />)}
      {keyHits.map((entry) => (
        <button key={`k:${entry.id}`} type="button" data-settings-key-result={entry.id} onClick={() => onKey(entry)}
          className="flex w-full cursor-pointer flex-col rounded-lg px-2 py-1.5 text-left hover:bg-menu-hover focus-visible:bg-menu-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
          <span className="truncate text-[13px] leading-5 text-ink">{highlight(t(entry.labelKey), query)}</span>
          <span className="truncate text-[12px] leading-4 text-ink-secondary">{[place.name, t("settings.group.ai"), t(keySection(entry).titleKey)].join(" › ")}</span>
        </button>
      ))}
      {elsewhere.length > 0 && (
        <>
          <div className="px-2 pb-1 pt-3 text-[12px] leading-4 text-ink-secondary">{t("settings.search.otherPlaces")}</div>
          {elsewhere.map((hit) => <HitRow key={`e:${hit.entry.id}`} ctx={ctx} place={place} hit={hit} query={query} onHit={onHit} />)}
        </>
      )}
    </div>
  );
}

function highlight(label: string, query: string): ReactNode {
  const at = label.toLocaleLowerCase().indexOf(query.trim().toLocaleLowerCase());
  if (at < 0 || !query.trim()) return label;
  const end = at + query.trim().length;
  return <>{label.slice(0, at)}<span className="font-medium">{label.slice(at, end)}</span>{label.slice(end)}</>;
}

export function hitLabel(hit: SearchHit): string {
  return t(hit.entry.macLabelKey && isMacPlatform() ? hit.entry.macLabelKey : hit.entry.labelKey, { app: productName(), helper: "" });
}

function HitRow({ ctx, place, hit, query, onHit }: { ctx: SettingsContext; place: SettingsPlace; hit: SearchHit; query: string; onHit: (hit: SearchHit) => void }) {
  const entry = hit.entry;
  const label = hitLabel(hit);
  const where = searchWhere(hit, place, ctx);
  const full = searchLocation(hit, place, ctx);
  const Icon = entry.jump ? null : pageById(entry.page).icon;
  const tag = hit.power && !ctx.power;
  const scope = hitScope(entry);
  const scopeText = t(scopeLabelKey(scope), scopeLabelParams(scope, place.name));
  // The title gets the whole width (up to two lines); the second line is "owner › page", where the owner gives way
  // first so the page name always shows, and the Power tag follows it. The full path is the row's tooltip.
  return (
    <button type="button" data-settings-hit={entry.id} onClick={() => onHit(hit)} title={full ? `${label} · ${full}` : label}
      className="flex w-full cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-menu-hover focus-visible:bg-menu-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
      <span className="flex h-5 w-6 shrink-0 items-center justify-center text-ink-secondary">{Icon && <Icon size={16} aria-hidden="true" />}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span data-settings-hit-title="" className="line-clamp-2 text-[13px] leading-5 text-ink [overflow-wrap:anywhere]">{highlight(label, query)}</span>
        {(where || tag) && (
          <span data-settings-hit-location="" className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-ink-secondary">
            {where && (
              <span className="flex min-w-0 flex-[0_1_auto] overflow-hidden whitespace-nowrap">
                {/* The owner gives way a hundred times faster than the page, so the page name stays whole. */}
                <span className="min-w-[1.5em] shrink-[100] overflow-hidden text-ellipsis">{where.owner}</span>
                {where.page && <span className="min-w-0 shrink overflow-hidden text-ellipsis">{` › ${where.page}`}</span>}
              </span>
            )}
            <span className="flex flex-none" data-row-scope={scope.kind}><SettingsTag>{scopeText}</SettingsTag></span>
            {tag && <span className="flex flex-none"><SettingsTag>{t("settings.power.tag")}</SettingsTag></span>}
          </span>
        )}
      </span>
      {entry.jump && <ArrowUpRight size={12} aria-hidden="true" className="mt-1 shrink-0 text-ink-tertiary" />}
    </button>
  );
}

const PAGE_OWNER: Record<SettingsPageId, SettingsOwner> = {
  general: "app", appearance: "app", "ai-models": "place", "team-defaults": "place", computers: "place",
  "connected-apps": "place", "voice-sound": "app", "privacy-data": "place", features: "place",
  shortcuts: "app", advanced: "app", about: "app",
};

const PAGE_KEY: Partial<Record<SettingsPageId, Parameters<typeof t>[0]>> = {
  general: "settings.section.general", appearance: "settings.section.appearance", "ai-models": "settings.section.aiModels",
  "team-defaults": "settings.section.teamDefaults", computers: "settings.section.computers",
  "connected-apps": "settings.section.connectedApps", "voice-sound": "settings.section.voiceSound",
  "privacy-data": "settings.section.privacyData", features: "settings.page.features", shortcuts: "settings.section.shortcuts",
  advanced: "settings.section.advanced", about: "settings.section.about",
};

/** A result's second line: its owner and its page ("This computer › Computers"), or what a jump opens. */
export function searchWhere(hit: SearchHit, place: SettingsPlace, ctx: SettingsContext): { owner: string; page?: string } | null {
  const entry = hit.entry;
  if (entry.jump) return { owner: searchLocation(hit, place, ctx) };
  const owner = PAGE_OWNER[entry.page];
  const ownerName = hit.elsewhere ? t("rail.thisComputer") : owner === "place" ? place.name : ownerLabel(owner, place, ctx.desktop);
  const pageKey = PAGE_KEY[entry.page];
  return { owner: ownerName, ...(pageKey && !entry.id.startsWith("page:") ? { page: t(pageKey) } : {}) };
}

/** The full path, owner first ("This computer › Computers › Your computers"): the tooltip. */
export function searchLocation(hit: SearchHit, place: SettingsPlace, ctx: SettingsContext): string {
  const entry = hit.entry;
  if (entry.jump === "bot") return t("settings.search.onEachBot");
  if (entry.jump === "automations") return t("settings.search.opensAutomations");
  const owner = PAGE_OWNER[entry.page];
  // Every location starts with its owner (the place, Your account, This app), so the path reads the same everywhere.
  const ownerName = hit.elsewhere ? t("rail.thisComputer") : owner === "place" ? place.name : ownerLabel(owner, place, ctx.desktop);
  const pageKey = PAGE_KEY[entry.page];
  const parts: string[] = [ownerName];
  if (pageKey && !entry.id.startsWith("page:")) parts.push(t(pageKey));
  const label = hitLabel(hit);
  if (entry.sectionKey && t(entry.sectionKey) !== label) parts.push(t(entry.sectionKey));
  return parts.join(" › ");
}
