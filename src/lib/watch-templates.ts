import type { LocaleKey } from "@/locales";

export type WatchTemplateId = "page-change" | "inbox" | "price" | "job";

export interface WatchTemplate {
  id: WatchTemplateId;
  nameKey: LocaleKey;
  descriptionKey: LocaleKey;
  /** The address the rule watches: null when the person has to supply the page. */
  url: string | null;
}

/** Ready-made page watches: the ones with a fixed address enable in one tap, the others
 * prefill the name and wait for the page address. */
export const WATCH_TEMPLATES: ReadonlyArray<WatchTemplate> = [
  {
    id: "page-change",
    nameKey: "clarity.watch.templates.pageChange",
    descriptionKey: "clarity.watch.templates.pageChangeDesc",
    url: null,
  },
  {
    id: "inbox",
    nameKey: "clarity.watch.templates.inbox",
    descriptionKey: "clarity.watch.templates.inboxDesc",
    url: "https://mail.google.com/mail/u/0/#inbox",
  },
  {
    id: "price",
    nameKey: "clarity.watch.templates.price",
    descriptionKey: "clarity.watch.templates.priceDesc",
    url: null,
  },
  {
    id: "job",
    nameKey: "clarity.watch.templates.job",
    descriptionKey: "clarity.watch.templates.jobDesc",
    url: null,
  },
];
