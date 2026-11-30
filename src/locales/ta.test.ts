import { afterEach, expect, it } from "vitest";

import { loadLocalePack, localeChoices, localePacks } from "./index";
import en from "./en.json";
import ta from "./ta.json";
import { setLocale, t } from "@/lib/i18n";

afterEach(() => {
  setLocale("en");
});

it("ships Tamil as a picker language with its own catalog", () => {
  expect(localePacks.ta).toBe("ta");
  expect(localeChoices.some((choice) => choice.code === "ta" && choice.label === "தமிழ்")).toBe(true);
  expect(Object.keys(ta).length).toBeGreaterThan(500);
});

it("shows the Tamil interface and falls back to English where it is not translated yet", async () => {
  const pack = await loadLocalePack("ta");
  expect(pack?.["settings.title"]).toBe("அமைப்புகள்");
  const untranslated = (Object.keys(en) as Array<keyof typeof en>).find((key) => !Object.hasOwn(ta, key))!;
  expect(untranslated).toBeDefined();
  expect(setLocale("ta")).toBe("ta");
  expect(t("settings.title")).toBe("அமைப்புகள்");
  expect(t("chat.send")).toBe("அனுப்புக");
  expect(t(untranslated)).toBe(en[untranslated]);
});

it("carries the keys the per-language checks require", () => {
  for (const key of ["connectors.stale", "model.threadBusy", "model.chooseThreadHint", "approvalMode.threadTrustedNotice"]) {
    expect(ta[key as keyof typeof ta], key).toBeTruthy();
  }
  for (const key of ["cloudIntro.badge", "cloudBuy.card.trial", "cloudBuy.pay.planTrial", "usageMeter.confirm.trial", "usageMeter.confirm.trialNoDate", "roomCard.priceTrial"]) {
    expect(ta[`${key}.one` as keyof typeof ta], `${key}.one`).toBeTruthy();
    expect(ta[`${key}.many` as keyof typeof ta], `${key}.many`).toBeTruthy();
  }
  for (const key of Object.keys(en).filter((candidate) => candidate.startsWith("cloudSend.changes.") || candidate === "cloudSend.botMove.goes" || candidate === "cloudSend.botMove.commandsFailed" || candidate === "cloudBuy.onePlace")) {
    expect(ta[key as keyof typeof ta], key).toBeTruthy();
    const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/gu)].map((match) => match[1]).sort();
    expect(holes(ta[key as keyof typeof ta]!), key).toEqual(holes(en[key as keyof typeof en]));
  }
});
