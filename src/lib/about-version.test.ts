import { afterEach, describe, expect, it } from "vitest";

import { setLocale } from "@/lib/i18n";
import { aboutVersionLines } from "./about-version";

afterEach(() => {
  setLocale("en");
});

describe("aboutVersionLines", () => {
  it("names the server as it was saved, in the person's language", () => {
    const app = { version: "0.1.127", ownPage: false };
    expect(aboutVersionLines({ app, bundle: "0.1.116", platform: "macOS", server: "Office Mac" })).toEqual([
      "Version 0.1.127 · macOS",
      "Connected to Office Mac · version 0.1.116",
    ]);
    setLocale("de");
    expect(aboutVersionLines({ app, bundle: "0.1.116", platform: "macOS", server: "Office Mac" })).toEqual([
      "Version 0.1.127 · macOS",
      "Verbunden mit Office Mac · Version 0.1.116",
    ]);
  });

  it("in the app on this computer, shows the app's own version on one line", () => {
    expect(aboutVersionLines({ app: { version: "0.1.127" }, bundle: "0.1.116", platform: "macOS", server: null })).toEqual([
      "Version 0.1.127 · macOS",
    ]);
  });

  it("without an app version, keeps the page's version on one line", () => {
    expect(aboutVersionLines({ app: null, bundle: "0.1.116", platform: "macOS", server: null })).toEqual([
      "Version 0.1.116 · macOS",
    ]);
  });
});
