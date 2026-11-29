import type { LocaleKey } from "@/locales";
import type { BotSettingsSection } from "@/state/store";

export const PANEL_TABS = ["chat", "instructions", "model", "tools", "computer", "voice", "memory", "advanced"] as const;
export type PanelTab = (typeof PANEL_TABS)[number];

export const TAB_LABEL: Record<PanelTab, LocaleKey> = {
  chat: "botPanel.tab.chat",
  instructions: "botPanel.tab.instructions",
  model: "botPanel.tab.model",
  tools: "botPanel.tab.tools",
  computer: "botPanel.tab.computer",
  voice: "botPanel.tab.voice",
  memory: "botPanel.tab.memory",
  advanced: "botPanel.tab.advanced",
};

/** One plain line at the top of each tab, saying what the tab is for. */
export const TAB_INTRO: Record<PanelTab, LocaleKey> = {
  chat: "clarity.panel.tab.chat.intro",
  instructions: "clarity.panel.tab.instructions.intro",
  model: "clarity.panel.tab.model.intro",
  tools: "clarity.panel.tab.tools.intro",
  computer: "clarity.panel.tab.computer.intro",
  voice: "clarity.panel.tab.voice.intro",
  memory: "clarity.panel.tab.memory.intro",
  advanced: "clarity.panel.tab.advanced.intro",
};

export type PageId =
  | "where"
  | "setup" | "model" | "instructions" | "approvals" | "always" | "routines" | "apps"
  | "memory" | "skills"
  | "browser" | "folder" | "android"
  | "voice" | "blurb" | "team" | "chiefteams" | "mcp" | "tools" | "webhooks" | "visibility" | "slack"
  | "overview" | "prompt" | "history";

/** The pages the panel draws as drill-ins; a link to any other page lands where its section does. */
export const SIMPLE_PAGES = ["apps", "routines", "visibility", "memory", "skills", "folder", "browser", "where"] as const satisfies readonly PageId[];
export type SimplePageId = (typeof SIMPLE_PAGES)[number];

export function isSimplePage(page: PageId): page is SimplePageId {
  return (SIMPLE_PAGES as readonly PageId[]).includes(page);
}

export interface PageMeta {
  title: LocaleKey;
  home: PanelTab;
  intro?: LocaleKey;
}

export const PAGES: Record<PageId, PageMeta> = {
  where: { title: "computer.simple.whereWorks", home: "computer" },
  setup: { title: "botSetup.ideas", home: "chat" },
  model: { title: "model.simple.model", home: "model" },
  instructions: { title: "botSettings.simple.instructions", home: "instructions" },
  approvals: { title: "botPanel.page.approvals", home: "advanced" },
  routines: { title: "botSettings.simple.routines", home: "chat" },
  apps: { title: "botPanel.appsRow", home: "tools", intro: "botPanel.apps.intro" },
  memory: { title: "botPanel.memoryRow", home: "memory" },
  skills: { title: "botSettings.simple.skills", home: "tools", intro: "botSettings.simple.skillsHint" },
  browser: { title: "settings.sites.title", home: "computer" },
  folder: { title: "computer.files.folder", home: "computer", intro: "botPanel.folder.intro" },
  android: { title: "botPanel.page.android", home: "computer" },
  voice: { title: "botPanel.page.voice", home: "voice" },
  blurb: { title: "botPanel.page.blurb", home: "chat" },
  team: { title: "botPanel.page.team", home: "advanced" },
  chiefteams: { title: "botPanel.page.chiefTeams", home: "advanced" },
  mcp: { title: "connectors.tab.mcp", home: "tools" },
  tools: { title: "botAccess.tools.title", home: "tools" },
  webhooks: { title: "botPanel.page.webhooks", home: "advanced" },
  always: { title: "botPanel.page.always", home: "advanced" },
  visibility: { title: "botSettings.visibility.title", home: "advanced" },
  slack: { title: "botPanel.page.slack", home: "advanced" },
  overview: { title: "botPanel.page.overview", home: "chat" },
  prompt: { title: "botPanel.page.prompt", home: "chat" },
  history: { title: "botPanel.page.history", home: "advanced" },
};

export const PAGE_IDS = Object.keys(PAGES) as PageId[];

export interface PanelTarget {
  tab: PanelTab;
  page?: SimplePageId;
  anchor?: string;
}

const SECTION_TARGET: Record<BotSettingsSection, PanelTarget> = {
  overview: { tab: "chat" },
  identity: { tab: "chat" },
  slack: { tab: "advanced" },
  soul: { tab: "instructions" },
  skills: { tab: "tools" },
  memory: { tab: "memory" },
  library: { tab: "memory" },
  routines: { tab: "advanced" },
  access: { tab: "computer" },
  model: { tab: "model", anchor: "model" },
  permissions: { tab: "advanced", anchor: "approval" },
  voice: { tab: "voice" },
  visibility: { tab: "advanced", anchor: "visibility" },
  history: { tab: "advanced", anchor: "history" },
  usage: { tab: "advanced", anchor: "usage" },
};

export function sectionTarget(section: BotSettingsSection): PanelTarget {
  return SECTION_TARGET[section];
}
