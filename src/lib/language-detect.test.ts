import { describe, expect, it } from "vitest";

import { detectRequestLanguage, routeRequestLanguage } from "./language-detect";

describe("detectRequestLanguage", () => {
  it("routes a Tamil request to Tamil", () => {
    expect(detectRequestLanguage("வணக்கம், எனக்கு உதவி வேண்டும்")).toBe("ta");
  });

  it("routes a Hindi request to Hindi", () => {
    expect(detectRequestLanguage("नमस्ते, मुझे मदद चाहिए")).toBe("hi");
  });

  it("leaves English and romanised Tamil unrouted", () => {
    expect(detectRequestLanguage("Hello, I need help")).toBeNull();
    expect(detectRequestLanguage("Vanakkam, enakku uthavi venum")).toBeNull();
  });

  it("routes mixed Tamil and English by the Tamil script", () => {
    expect(detectRequestLanguage("Hello, எனக்கு ஒரு invoice வேண்டும்")).toBe("ta");
  });

  it("routes a request by its majority script and stays silent on a tie", () => {
    expect(detectRequestLanguage("வணக்கம் வணக்கம் नमस्ते")).toBe("ta");
    expect(detectRequestLanguage("नमस्ते नमस्ते வணக்கம்")).toBe("hi");
    expect(detectRequestLanguage("வண नम")).toBeNull();
  });

  it("routes nothing for empty text", () => {
    expect(detectRequestLanguage("")).toBeNull();
  });
});

describe("routeRequestLanguage", () => {
  it("falls back to English when no Indian script is present", () => {
    expect(routeRequestLanguage("Hello")).toBe("en");
    expect(routeRequestLanguage("வணக்கம்")).toBe("ta");
    expect(routeRequestLanguage("नमस्ते")).toBe("hi");
  });
});
