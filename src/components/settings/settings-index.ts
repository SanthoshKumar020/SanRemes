import {
  Blocks, Bot, Info, Keyboard, LockKeyhole, Mic, Monitor, Palette, SlidersHorizontal, Sparkles, ToggleRight, Wrench,
  type LucideIcon,
} from "lucide-react";
import type { LocaleKey } from "@/locales";
import type { AppSettingsSection, SettingsPageId } from "@/state/store";

export type { SettingsPageId };
export type SettingsOwner = "place" | "account" | "app";

/** What this page can show, read once per render from the bridge, the server's config and the session. */
export interface SettingsContext {
  /** the desktop app's own window (any place in it), not a browser tab */
  desktop: boolean;
  /** this computer's own page */
  here: boolean;
  /** main says this page is the app's home (home:page): This computer's page, or My Cloud's own page once it is home.
   * The one source for whether This app's rows (Open at login, Logs and diagnostics) and the account live here. */
  home: boolean;
  /** a SanRemes Cloud's page, personal or a team's */
  cloud: boolean;
  team: boolean;
  /** this app drives another computer (paired-client mode) */
  client: boolean;
  admin: boolean;
  /** the window has a rail, or the app knows two places or more */
  places: boolean;
  /** Plan & billing can be read here: the desktop's plan bridge, or a personal Cloud's owner in a browser */
  plan: boolean;
  organization: boolean;
  environments: boolean;
  installations: boolean;
  skills: boolean;
  power: boolean;
  /** this place's server answers with a storage report (a Cloud home), read only by an owner or admin */
  storage?: boolean;
  /** this place's server can repeat a computer task's saved steps (a Mac) */
  savedSteps?: boolean;
}

export interface SettingsPage {
  id: SettingsPageId;
  owner: SettingsOwner;
  /** the nav label */
  labelKey: LocaleKey;
  icon?: LucideIcon;
  synonyms: string[];
  when: (ctx: SettingsContext) => boolean;
}

const notClient = (ctx: SettingsContext) => !ctx.client;
/** The audit log: any admin, on the desktop or in a browser. The log itself is the server's, so a personal
 * desktop shows its own approval decisions there too. */
const activityWhen = (ctx: SettingsContext) => !ctx.client && ctx.admin;
/** What only an admin can use: a team's member isn't offered it at all (the installation's AI, desktops, spending, data). */
const adminPage = (ctx: SettingsContext) => !ctx.client && !(ctx.team && !ctx.admin);
/** A page Default leaves out: its everyday rows show elsewhere in Default (Overview, This app, Plan & billing). */
const powerOnly = (when: (ctx: SettingsContext) => boolean) => (ctx: SettingsContext) => ctx.power && when(ctx);
/** The old You and your bots page: Power only. */
const botsWhen = powerOnly(notClient);
/** The old People page: a team's admin, or an admin on a self-hosted server in a browser. */
const peopleWhen = (ctx: SettingsContext) => !ctx.client && ctx.admin && (ctx.team || (!ctx.desktop && !ctx.cloud));
/** The old Desktops & browser page: Power only, for admins. */
const desktopsWhen = powerOnly(adminPage);
/** The old Import & export page, for admins. */
const transferWhen = adminPage;
/** The old Data page: Power only, for admins. */
const dataWhen = powerOnly(adminPage);
/** The old Storage page: a Cloud home, read only by an owner or admin. */
const storageWhen = (ctx: SettingsContext) => ctx.storage === true && adminPage(ctx);

/** No section is Power-only: every section lists in Default when its rows can show there, and the rows only
 * Power adds stay behind their own gates inside the section. */
export const POWER_PAGES: readonly SettingsPageId[] = [];

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { id: "general", owner: "app", labelKey: "settings.section.general", icon: SlidersHorizontal, when: () => true,
    synonyms: ["general", "language", "typing", "send", "enter", "notifications", "sounds", "startup", "login", "analytics", "privacy", "talk", "account", "sign in", "log in", "log out", "sign out", "email", "organization", "plan", "billing", "subscription", "landing page", "start page"] },
  { id: "appearance", owner: "app", labelKey: "settings.section.appearance", icon: Palette, when: () => true,
    synonyms: ["appearance", "theme", "skin", "looks", "dark mode", "light mode", "font", "font size", "text size", "chat width", "layout", "threads", "pins", "density", "compact", "comfortable"] },
  { id: "ai-models", owner: "place", labelKey: "settings.section.aiModels", icon: Sparkles, when: adminPage,
    synonyms: ["ai", "models", "model providers", "providers", "engines", "api keys", "keys", "key", "claude", "codex", "openai", "anthropic", "ollama", "lm studio", "local model", "spending", "usage", "cost", "tokens"] },
  { id: "team-defaults", owner: "place", labelKey: "settings.section.teamDefaults", icon: Bot, when: (ctx) => botsWhen(ctx) || peopleWhen(ctx),
    synonyms: ["team", "all bots", "bots", "about you", "about me", "profile", "new bots", "defaults", "effort", "limits", "rules", "people", "members", "invite", "roles", "bot access", "sharing"] },
  { id: "computers", owner: "place", labelKey: "settings.section.computers", icon: Monitor, when: notClient,
    synonyms: ["computers", "computer", "devices", "device", "my devices", "all devices", "device map", "map", "laptops", "servers", "mac mini", "vps", "cloud", "add a device", "add device", "this server", "bot desktops", "desktop", "desktops", "browser", "built-in browser", "proxy", "socks5", "private desktop", "sandbox", "docker", "podman", "container", "own server", "cloud desktops", "fleet", "installations", "workspaces", "your computers"] },
  { id: "connected-apps", owner: "place", labelKey: "settings.section.connectedApps", icon: Blocks, when: notClient,
    synonyms: ["apps", "connected apps", "gmail", "slack", "calendar", "notion", "connect app", "integrations", "marketplace", "mcp", "mcp servers"] },
  { id: "voice-sound", owner: "app", labelKey: "settings.section.voiceSound", icon: Mic, when: () => true,
    synonyms: ["voice", "sound", "sounds", "tts", "speak", "dictation", "microphone", "mic", "talk", "calls", "call", "live call", "notification sounds"] },
  { id: "privacy-data", owner: "place", labelKey: "settings.section.privacyData", icon: LockKeyhole, when: notClient,
    synonyms: ["privacy", "data", "vault", "password", "passwords", "login", "logins", "secrets", "1password", "2fa", "storage", "attachments", "activity", "audit", "import", "export", "backup", "backups", "restore", "retention", "delete data", "disk", "disk space"] },
  { id: "features", owner: "place", labelKey: "settings.page.features", icon: ToggleRight, when: adminPage,
    synonyms: ["features", "turn off", "turn on", "hide", "skill burger", "skill burgers", "tabs", "thread tabs", "experimental", "early", "preview", "power mode", "power", "more controls"] },
  { id: "shortcuts", owner: "app", labelKey: "settings.section.shortcuts", icon: Keyboard, when: () => true,
    synonyms: ["keyboard shortcuts", "shortcuts", "hotkeys", "cheat sheet", "keys", "rebind"] },
  { id: "advanced", owner: "app", labelKey: "settings.section.advanced", icon: Wrench, when: () => true,
    synonyms: ["advanced", "developer", "logs", "diagnostics", "mcp server", "endpoints", "reset", "advanced mode"] },
  { id: "about", owner: "app", labelKey: "settings.section.about", icon: Info, when: () => true,
    synonyms: ["about", "version", "updates", "update", "check for updates", "help", "help center", "feedback", "tour", "license", "releases"] },
];

export const OWNERS: readonly SettingsOwner[] = ["place", "account", "app"];

export const pageById = (id: SettingsPageId): SettingsPage => SETTINGS_PAGES.find((page) => page.id === id)!;

export function visiblePages(ctx: SettingsContext): SettingsPage[] {
  return SETTINGS_PAGES.filter((page) => page.when(ctx));
}

export interface SettingsTarget {
  page: SettingsPageId;
  anchor?: string;
}

/** Every older page name, as notices, links and the native menu still send them, and where it now lives. */
export const LEGACY_SETTINGS: Record<Exclude<AppSettingsSection, SettingsPageId>, (ctx: SettingsContext) => SettingsTarget> = {
  desktopWorkspaces: () => ({ page: "computers", anchor: "your-computers" }),
  organization: () => ({ page: "general", anchor: "organization" }),
  cloudAccount: (ctx) => (ctx.plan ? { page: "general", anchor: "plan" } : { page: "general" }),
  experimental: () => ({ page: "features", anchor: "early" }),
  connections: () => ({ page: "ai-models", anchor: "ai-keys" }),
  decisionModel: () => ({ page: "ai-models", anchor: "routing" }),
  imageGeneration: () => ({ page: "ai-models", anchor: "images" }),
  engines: () => ({ page: "ai-models", anchor: "providers" }),
  phone: () => ({ page: "computers" }),
  companion: () => ({ page: "computers" }),
  remote: (ctx) => (ctx.client ? { page: "general" } : { page: "computers" }),
  computer: () => ({ page: "computers" }),
  logins: () => ({ page: "privacy-data" }),
  botAccess: () => ({ page: "team-defaults", anchor: "bot-access" }),
  // Only an admin has Activity; anyone else lands at the top of Privacy & data.
  activity: (ctx) => (activityWhen(ctx) ? { page: "privacy-data", anchor: "activity" } : { page: "privacy-data" }),
  backups: () => ({ page: "privacy-data", anchor: "take-out" }),
  workspaces: () => ({ page: "computers" }),
  skills: (ctx) => (ctx.skills ? { page: "team-defaults", anchor: "skills" } : { page: "team-defaults" }),
  import: () => ({ page: "privacy-data", anchor: "bring-in" }),
  updates: (ctx) => (ctx.desktop ? { page: "about", anchor: "updates" } : { page: "general" }),
  overview: () => ({ page: "general" }),
  devices: () => ({ page: "computers" }),
  ai: () => ({ page: "ai-models" }),
  bots: () => ({ page: "team-defaults" }),
  desktops: () => ({ page: "computers" }),
  vault: () => ({ page: "privacy-data" }),
  usage: () => ({ page: "ai-models" }),
  transfer: () => ({ page: "privacy-data" }),
  storage: () => ({ page: "privacy-data" }),
  data: () => ({ page: "privacy-data" }),
  people: () => ({ page: "team-defaults" }),
  installations: () => ({ page: "computers" }),
  account: () => ({ page: "general", anchor: "you" }),
  plan: () => ({ page: "general", anchor: "plan" }),
  app: () => ({ page: "general" }),
};

export const isSettingsPage = (id: string | null | undefined): id is SettingsPageId => SETTINGS_PAGES.some((page) => page.id === id);

/** True when a row or section is one Power mode adds (on a page Default shows, or on a Power-only page). */
export function needsPower(target: SettingsTarget, ctx: SettingsContext): boolean {
  if (ctx.power || !pageById(target.page).when({ ...ctx, power: true })) return false;
  if (!pageById(target.page).when(ctx)) return true;
  return Boolean(target.anchor && SETTINGS_INDEX.some((entry) => entry.page === target.page && entry.anchor === target.anchor && entry.power));
}

/** Where a request for Settings lands here: its page (or General when that page can't exist on this place) and the
 * section to scroll to. A page or row only Power mode shows comes back with `power`: Default shows it there,
 * marked, without turning Power mode on. */
export function resolveSettingsTarget(requested: AppSettingsSection, ctx: SettingsContext): SettingsTarget & { missing?: SettingsPageId; power?: true } {
  const target = isSettingsPage(requested) ? { page: requested } : LEGACY_SETTINGS[requested](ctx);
  if (needsPower(target, ctx)) return { ...target, power: true };
  if (pageById(target.page).when(ctx)) return target;
  return { page: "general", missing: target.page };
}

/** A context with every page showing (Power mode), for tests and previews to narrow down. */
export const fullContext = (over: Partial<SettingsContext> = {}): SettingsContext => ({
  desktop: true, here: true, home: true, cloud: false, team: false, client: false, admin: true, places: false, plan: true,
  organization: false, environments: true, installations: false, skills: false, power: true, savedSteps: true, ...over,
});

/** One row, section or page search can open. `label` beats `labelKey` where the name is not a string of the app's. */
export interface SettingsIndexEntry {
  id: string;
  page: SettingsPageId;
  anchor?: string;
  labelKey: LocaleKey;
  /** the row's own name on a Mac, where it says Mac rather than computer */
  macLabelKey?: LocaleKey;
  /** the section the row sits in, for its location line */
  sectionKey?: LocaleKey;
  synonyms?: string[];
  /** the row's description, so search matches it as well as its name */
  descriptionKey?: LocaleKey;
  /** words for which this entry ranks first */
  topFor?: string[];
  power?: boolean;
  when?: (ctx: SettingsContext) => boolean;
  /** opens something outside Settings instead of a row */
  jump?: "automations" | "bot";
}

const desk = (ctx: SettingsContext) => ctx.desktop && !ctx.client;
const hereOnly = (ctx: SettingsContext) => ctx.here;

/** Whether a merged section shows a source page's rows: the source's own gate, or the row asked for by its anchor. */
export const botsListed = (ctx: SettingsContext): boolean => botsWhen(ctx);
export const desktopsListed = (ctx: SettingsContext): boolean => desktopsWhen(ctx);
export const dataListed = (ctx: SettingsContext): boolean => dataWhen(ctx);
export const transferListed = (ctx: SettingsContext): boolean => transferWhen(ctx);
export const storageListed = (ctx: SettingsContext): boolean => storageWhen(ctx);
export const peopleListed = (ctx: SettingsContext): boolean => peopleWhen(ctx);
export const installationsListed = (ctx: SettingsContext): boolean => !ctx.client && ctx.installations;

export const SETTINGS_INDEX: readonly SettingsIndexEntry[] = [
  { id: "add-device", page: "computers", anchor: "add", labelKey: "devicesPage.add", topFor: ["add a device", "add device", "new device"], synonyms: ["add a computer", "add a server", "connect a device"] },
  { id: "always-on", page: "computers", anchor: "always-on", labelKey: "alwaysOn.title", macLabelKey: "alwaysOn.titleMac", sectionKey: "alwaysOn.section", when: hereOnly,
    topFor: ["always on", "always-on", "home server", "spare computer", "mac mini"], synonyms: ["mini", "server at home", "run all day", "24/7", "open at login", "awake"] },
  { id: "add-always-on", page: "computers", anchor: "always-on", labelKey: "alwaysOn.add.title", sectionKey: "alwaysOn.section", when: hereOnly,
    topFor: ["add a mac mini", "add mac mini", "add a computer", "add always-on computer"], synonyms: ["mac mini", "mini", "home server", "spare computer", "move my bots"] },
  { id: "domain", page: "advanced", anchor: "address", labelKey: "settings.overview.address", power: true, when: (ctx) => !ctx.here && !ctx.client, synonyms: ["domain", "dns", "https", "custom domain"] },
  { id: "sidebar-color", page: "appearance", anchor: "sidebar", labelKey: "placeLook.sidebarColor", sectionKey: "settings.overview.sidebar", synonyms: ["color", "colour", "tint", "cloud color"] },
  { id: "sidebar-picture", page: "appearance", anchor: "sidebar", labelKey: "placeLook.sidebarPicture", sectionKey: "settings.overview.sidebar", topFor: ["wallpaper", "background", "sidebar image"], synonyms: ["picture", "banner", "image"] },
  { id: "show-helper", page: "appearance", anchor: "sidebar", labelKey: "settings.search.showHelper", sectionKey: "settings.overview.sidebar", synonyms: ["helper", "starter", "default bot"] },
  { id: "providers", page: "ai-models", anchor: "providers", labelKey: "settings.ai.providers", topFor: ["ollama", "lm studio", "local model", "model providers"], synonyms: ["models", "engines", "claude", "codex", "sign in", "subscription", "cli", "kimi", "cursor", "hidden providers", "unhide"] },
  { id: "keys", page: "ai-models", anchor: "ai-keys", labelKey: "settings.ai.otherServices", descriptionKey: "settings.ai.otherServicesLine", topFor: ["api keys", "api key"], synonyms: ["keys", "key", "openai", "anthropic", "xai", "openrouter", "router", "base url", "mistral", "groq", "cerebras", "deepseek", "opencode", "composio", "elevenlabs"] },
  { id: "backup-model", page: "ai-models", anchor: "backup-model", labelKey: "settings.recovery.title", sectionKey: "settings.ai.backupModel", power: true, synonyms: ["backup model", "fallback", "recovery"] },
  { id: "routing", page: "ai-models", anchor: "routing", labelKey: "settings.ai.routing", power: true, synonyms: ["decision and extraction", "decision", "extraction", "routing", "who answers", "jev", "typesafe", "cloudflare", "workers ai"] },
  { id: "images", page: "ai-models", anchor: "images", labelKey: "settings.ai.images", power: true, synonyms: ["image generation", "images", "generate", "picture"] },
  { id: "json-mode", page: "ai-models", anchor: "json-mode", labelKey: "settings.aiModels.jsonMode", synonyms: ["json mode", "json", "structured output"] },
  { id: "model-ranking", page: "ai-models", anchor: "model-ranking", labelKey: "settings.aiModels.modelRanking", synonyms: ["model ranking", "preferred models", "prefer", "rank models", "favourite models", "favorite models"] },
  { id: "about-you", page: "team-defaults", anchor: "about-you", labelKey: "settings.bots.aboutYou", descriptionKey: "settings.bots.aboutYouLine", power: true, topFor: ["name", "my name", "photo", "avatar", "picture", "profile", "profile picture", "about me"], synonyms: ["rules", "rules for every bot"] },
  { id: "away-emails", page: "team-defaults", anchor: "about-you", labelKey: "settings.profile.awayEmails", sectionKey: "settings.bots.aboutYou", synonyms: ["away", "emails", "email me"] },
  { id: "new-bots", page: "team-defaults", anchor: "new-bots", labelKey: "settings.bots.newBots", synonyms: ["defaults", "effort", "reasoning", "preset", "share as preset"] },
  { id: "remote-teammates", page: "team-defaults", anchor: "remote-teammates", labelKey: "settings.remoteTeammates.title", power: true, when: adminPage, synonyms: ["other servers", "remote", "another server", "bot api key", "teammates"] },
  { id: "limits", page: "team-defaults", anchor: "limits", labelKey: "settings.simple.more.limits", power: true, synonyms: ["group turns", "timeout", "tool time limit", "parallel threads", "concurrency", "keep warm"] },
  { id: "parallel", page: "team-defaults", anchor: "parallel", labelKey: "settings.threads.title", sectionKey: "settings.simple.more.limits", power: true, synonyms: ["parallel", "threads", "concurrency"] },
  { id: "group-turns", page: "team-defaults", anchor: "group-turns", labelKey: "settings.roomTurns.title", sectionKey: "settings.simple.more.limits", power: true, synonyms: ["group", "turns"] },
  { id: "skills", page: "team-defaults", anchor: "skills", labelKey: "settings.section.skills", power: true, when: (ctx) => ctx.skills, synonyms: ["skills", "library"] },
  { id: "early", page: "features", anchor: "early", labelKey: "settings.bots.early", power: true, synonyms: ["experimental", "early", "preview", "write their own skills"] },
  { id: "all-bots", page: "team-defaults", labelKey: "settings.page.bots", topFor: ["all bots"] },
  { id: "browser", page: "computers", anchor: "browser", labelKey: "settings.experimental.browser", synonyms: ["browser", "profiles", "browser profiles", "open sites", "new browser"] },
  { id: "desktop-kinds", page: "computers", anchor: "desktops", labelKey: "settings.desktops.title", topFor: ["private desktop", "sandbox", "docker", "podman", "container", "vps", "own server"], synonyms: ["cloud desktops", "desktop", "vm"] },
  { id: "saved-steps", page: "computers", anchor: "automation", labelKey: "settings.savedSteps.title", power: true, when: (ctx) => ctx.savedSteps === true, synonyms: ["repeat", "saved steps", "without ai"] },
  { id: "vault", page: "privacy-data", labelKey: "settings.section.vault", topFor: ["password", "passwords", "login", "logins"], synonyms: ["secrets", "1password", "2fa", "totp"] },
  { id: "spending", page: "ai-models", labelKey: "settings.page.spending", topFor: ["spending", "cost", "costs", "tokens", "money"], synonyms: ["usage"] },
  { id: "grok-move", page: "privacy-data", anchor: "grok-move", labelKey: "settings.import.grokTitle", sectionKey: "settings.data.bringIn", topFor: ["grok", "grok bot", "move from"], when: adminPage, synonyms: ["import", "bring", "another app"] },
  { id: "ai-apps", page: "privacy-data", anchor: "bring-in", labelKey: "settings.import.appsTitle", sectionKey: "settings.data.bringIn", when: adminPage, synonyms: ["import", "bring", "skills", "mcp", "claude code", "codex", "cursor", "gemini", "hermes", "openclaw"] },
  { id: "backup-import", page: "privacy-data", anchor: "bring-in", labelKey: "backup.import", sectionKey: "settings.data.bringIn", topFor: ["restore"], when: adminPage, synonyms: ["import", "bring", "backup", "backups", "bring back"] },
  { id: "bring-in", page: "privacy-data", anchor: "bring-in", labelKey: "settings.data.bringIn", when: adminPage, synonyms: ["import", "move from", "bring"] },
  { id: "backup-export", page: "privacy-data", anchor: "take-out", labelKey: "backup.export", sectionKey: "settings.data.takeOut", topFor: ["backup", "backups", "export"], when: adminPage, synonyms: ["full backup", "download"] },
  { id: "take-out", page: "privacy-data", anchor: "take-out", labelKey: "settings.data.takeOut", when: adminPage, synonyms: ["export", "backup"] },
  { id: "move", page: "privacy-data", anchor: "move", labelKey: "settings.data.move", when: hereOnly, topFor: ["keep here", "move back", "bring back", "move to cloud"] },
  { id: "storage", page: "privacy-data", anchor: "storage", labelKey: "settings.data.storage", power: true, when: adminPage, synonyms: ["attachments", "clear attachments", "event log", "cleanup", "retention"] },
  { id: "activity", page: "privacy-data", anchor: "activity", labelKey: "settings.section.activity", power: true, when: activityWhen, topFor: ["activity", "audit", "audit log"], synonyms: ["history", "who did what"] },
  { id: "safety", page: "privacy-data", anchor: "safety", labelKey: "clarity.safety.title", topFor: ["safety", "safety center"], synonyms: ["permissions", "allowlist", "audit", "approval mode"] },
  { id: "safety-approval", page: "privacy-data", anchor: "safety", labelKey: "clarity.safety.approval.title", descriptionKey: "clarity.safety.approval.line", sectionKey: "clarity.safety.title", synonyms: ["approval mode", "approve", "full access", "ask first"] },
  { id: "safety-allowlist", page: "privacy-data", anchor: "safety", labelKey: "clarity.safety.allowlist.title", descriptionKey: "clarity.safety.allowlist.line", sectionKey: "clarity.safety.title", synonyms: ["allowlist", "commands", "destructive", "run without asking"] },
  { id: "members", page: "team-defaults", anchor: "members", labelKey: "settings.people.members", synonyms: ["invite", "roles", "admins"] },
  { id: "bot-access", page: "team-defaults", anchor: "bot-access", labelKey: "settings.section.botAccess", synonyms: ["who can", "share", "permissions"] },
  { id: "account", page: "general", anchor: "you", labelKey: "settings.page.account", topFor: ["sign in", "log in", "log out", "sign out", "email"], synonyms: ["account", "sanremes cloud"] },
  { id: "organization", page: "general", anchor: "organization", labelKey: "settings.section.organization", when: (ctx) => ctx.organization, synonyms: ["company", "organisation", "managed"] },
  { id: "emails", page: "general", anchor: "emails", labelKey: "settings.account.emails", when: desk, synonyms: ["newsletter", "product updates", "email updates"] },
  { id: "plan", page: "general", anchor: "plan", labelKey: "settings.page.plan", topFor: ["billing", "subscription", "invoice", "receipt", "payment", "card", "upgrade", "plan", "trial", "cancel", "cancel plan", "cancel subscription", "cancel trial", "unsubscribe", "refund"], synonyms: ["usage & billing", "manage subscription"] },
  { id: "together", page: "general", anchor: "together", labelKey: "together.switch.title", sectionKey: "settings.page.plan", synonyms: ["together", "one list", "both places", "cloud bots", "sidebar"] },
  { id: "this-week", page: "general", anchor: "this-week", labelKey: "settings.plan.thisWeek", sectionKey: "settings.page.plan", synonyms: ["usage", "weekly", "limits", "cloud desktop hours", "voice replies"] },
  { id: "updates", page: "about", anchor: "updates", labelKey: "settings.updates.title", when: desk, synonyms: ["update", "version", "check for updates", "release"] },
  { id: "your-computers", page: "computers", anchor: "your-computers", labelKey: "settings.app.computers", when: desk, synonyms: ["servers", "connect to another computer", "connect to a server", "environments", "switch"] },
  { id: "help", page: "about", anchor: "help", labelKey: "sidebar.menu.helpShort", synonyms: ["help center", "feedback", "diagnostics", "logs", "tour", "welcome tour"] },
  { id: "language", page: "general", anchor: "typing", labelKey: "settings.language.title", synonyms: ["language", "translate"] },
  { id: "send-key", page: "general", anchor: "typing", labelKey: "settings.sendKey.title", power: true, synonyms: ["enter", "return", "shift+enter", "new line", "keyboard"] },
  { id: "talk", page: "voice-sound", anchor: "talk", labelKey: "settings.search.talk", when: desk, topFor: ["voice", "microphone", "mic", "dictation", "talk"], synonyms: ["dictation", "voice input"] },
  { id: "call-mode", page: "voice-sound", anchor: "call", labelKey: "call.mode.menu", synonyms: ["calls", "call", "live call", "turns", "live"] },
  { id: "notifications", page: "general", anchor: "notifications", labelKey: "notifications.title", topFor: ["notifications", "notify", "alerts"], synonyms: ["feed"] },
  { id: "sounds", page: "voice-sound", anchor: "sounds", labelKey: "settings.notificationSounds.title", topFor: ["sounds", "sound effects", "chime"], synonyms: ["notification sounds", "mute", "silent"] },
  { id: "startup", page: "general", anchor: "startup", labelKey: "settings.general.startup", when: desk, synonyms: ["open at login", "startup", "launch"] },
  { id: "landing-page", page: "general", anchor: "startup", labelKey: "settings.landingPage.title", descriptionKey: "settings.landingPage.line", synonyms: ["landing page", "start page", "open on", "first screen", "home", "chats", "team"] },
  { id: "analytics", page: "general", anchor: "privacy", labelKey: "settings.general.privacy", power: true, synonyms: ["analytics", "usage analytics", "privacy", "telemetry"] },
  { id: "light-dark", page: "appearance", anchor: "look", labelKey: "settings.theme.lightOrDark", topFor: ["dark mode", "night mode", "light mode"], synonyms: ["dark", "light", "system"] },
  { id: "theme", page: "appearance", anchor: "look", labelKey: "settings.theme.title", synonyms: ["skin", "looks", "themes"] },
  { id: "density", page: "appearance", anchor: "look", labelKey: "settings.density.title", descriptionKey: "settings.density.line", topFor: ["density", "compact"], synonyms: ["density", "compact", "comfortable", "spacing", "rows", "tight"] },
  { id: "font-size", page: "appearance", anchor: "chat", labelKey: "settings.fontSize.title", descriptionKey: "settings.fontSize.line", synonyms: ["font size", "text size", "bigger text", "large text", "chat text size"] },
  { id: "bubbles", page: "appearance", anchor: "look", labelKey: "settings.userBubbles.simpleTitle", synonyms: ["message color", "my messages", "bubbles"] },
  { id: "tool-calls", page: "appearance", anchor: "chat", labelKey: "settings.appearance.chat", synonyms: ["tool calls", "this run", "chat width", "font", "typeface"] },
  { id: "layout", page: "appearance", anchor: "appearance", labelKey: "settings.appearance.layout", power: true, synonyms: ["show your computers", "rail", "window frame", "title bar", "threads", "tools layout", "pinned", "circles", "universal pins", "pinned panels"] },
  { id: "skill-burger-switch", page: "features", anchor: "features", labelKey: "settings.features.skillBurger", topFor: ["skill burger", "skill burgers"], synonyms: ["burger", "saved runs", "workflows"] },
  { id: "thread-tabs", page: "features", anchor: "features", labelKey: "settings.features.threadTabs", synonyms: ["tabs", "threads"] },
  { id: "room-feed", page: "features", anchor: "features", labelKey: "settings.features.roomFeed", synonyms: ["feed", "room threads", "rooms"] },
  { id: "mcp-server", page: "advanced", anchor: "mcp-server", labelKey: "settings.advanced.mcpServer", synonyms: ["mcp server", "mcp", "model context protocol"] },
  { id: "internal-endpoints", page: "advanced", anchor: "internal-endpoints", labelKey: "settings.advanced.internalEndpoints", synonyms: ["internal endpoints", "endpoints", "internal api"] },
  { id: "reset-options", page: "advanced", anchor: "reset-options", labelKey: "settings.advanced.resetOptions", synonyms: ["reset", "reset settings", "factory reset", "start over"] },
  { id: "apps", page: "connected-apps", labelKey: "settings.search.apps", synonyms: ["apps", "gmail", "slack", "calendar", "notion", "connect app", "integrations"] },
  { id: "bot-settings", page: "team-defaults", labelKey: "settings.search.bot", descriptionKey: "settings.search.onEachBot", jump: "bot", synonyms: ["approvals", "safety", "routines", "memory", "bot's notifications"] },
  { id: "shortcuts", page: "shortcuts", labelKey: "sidebar.menu.shortcuts", synonyms: ["keyboard shortcuts", "hotkeys", "cheat sheet"] },
  { id: "rebind", page: "shortcuts", anchor: "rebind", labelKey: "settings.shortcuts.rebind", synonyms: ["rebind", "change shortcut", "custom shortcut", "remap"] },
];

export interface SearchHit {
  entry: SettingsIndexEntry;
  /** the row exists only on another place on the rail */
  elsewhere: boolean;
  score: number;
  /** only Power mode lists it: choosing it shows it in Default, marked */
  power?: boolean;
}

const norm = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, " ").trim();

function score(query: string, label: string, words: readonly string[], topFor: readonly string[]): number {
  if (topFor.includes(query)) return 100;
  const title = norm(label);
  if (title === query) return 90;
  if (title.startsWith(query)) return 80;
  if (title.split(/[\s,·&/]+/).some((word) => word.startsWith(query))) return 70;
  if (query.split(" ").every((part) => title.includes(part))) return 60;
  if (words.some((word) => word === query)) return 50;
  if (words.some((word) => word.startsWith(query) || (query.length > 3 && word.includes(query)))) return 40;
  return 0;
}

/** Search over pages and rows. Rows that can't exist on this place but can on another place on the rail come back
 * marked `elsewhere`; with one place there are none. */
export function searchSettings(rawQuery: string, ctx: SettingsContext, label: (entry: SettingsIndexEntry) => string,
  pageLabel: (page: SettingsPage) => string, describe: (entry: SettingsIndexEntry) => string = () => ""): SearchHit[] {
  const query = norm(rawQuery);
  if (!query) return [];
  const hits: SearchHit[] = [];
  // Search finds everything Power mode would show; what Default leaves out comes back marked `power`.
  const every = { ...ctx, power: true };
  const defaultHides = (page: SettingsPageId) => !pageById(page).when(ctx);
  for (const page of visiblePages(every)) {
    const value = score(query, pageLabel(page), page.synonyms, []) - 1;
    if (value > 0) {
      hits.push({ entry: { id: `page:${page.id}`, page: page.id, labelKey: page.labelKey }, elsewhere: false, score: value, power: defaultHides(page.id) || undefined });
    }
  }
  for (const listed of SETTINGS_INDEX) {
    const labelValue = score(query, label(listed), listed.synonyms ?? [], listed.topFor ?? []);
    // A description match ranks below any name match, so "asks before it acts" finds Approval mode without
    // outranking a row actually named for the query.
    const description = describe(listed);
    const descriptionValue = description ? Math.min(score(query, description, [], []), 30) : 0;
    const value = Math.max(labelValue, descriptionValue);
    if (!value) continue;
    const pageHere = pageById(listed.page).when(every);
    const here = pageHere && (listed.when?.(every) ?? true);
    const power = !ctx.power && (Boolean(listed.power) || defaultHides(listed.page));
    if (here) hits.push({ entry: listed, elsewhere: false, score: value, power: power || undefined });
    else if (ctx.places && ctx.desktop && listed.when === hereOnly && !ctx.here) hits.push({ entry: listed, elsewhere: true, score: value });
  }
  const seen = new Set<string>();
  return hits
    .sort((a, b) => Number(a.elsewhere) - Number(b.elsewhere) || b.score - a.score)
    .filter((hit) => {
      const key = `${hit.elsewhere}:${hit.entry.page}:${hit.entry.anchor ?? ""}:${hit.entry.labelKey}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
