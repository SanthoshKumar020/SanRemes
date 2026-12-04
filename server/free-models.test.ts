import { describe, expect, it } from "vitest";

import { freeModelsForCatalog, listFreeModels } from "./free-models.ts";
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";

describe("listFreeModels", () => {
  it("puts the preferred free models first, in preference order", () => {
    const rows = [
      { id: "other/free-model:free" },
      { id: FREE_MODEL_PREFERENCE[2] },
      { id: FREE_MODEL_PREFERENCE[0] },
      { id: "paid/model", pricing: { prompt: "1", completion: "2" } },
    ];
    expect(listFreeModels(rows)).toEqual([FREE_MODEL_PREFERENCE[0], FREE_MODEL_PREFERENCE[2], "other/free-model:free"]);
  });

  it("counts zero pricing as free even without the suffix", () => {
    expect(listFreeModels([{ id: "x/y", pricing: { prompt: "0", completion: "0" } }])).toEqual(["x/y"]);
  });

  it("drops duplicates and non-free rows", () => {
    const rows = [{ id: "a/b:free" }, { id: "a/b:free" }, { id: "c/d" }];
    expect(listFreeModels(rows)).toEqual(["a/b:free"]);
  });

  it("is empty when nothing is free", () => {
    expect(listFreeModels([{ id: "paid/model" }])).toEqual([]);
  });
});

describe("freeModelsForCatalog", () => {
  it("reads free ids from catalog options", () => {
    expect(freeModelsForCatalog({
      default: "a/b:free",
      options: [{ id: "a/b:free", label: "B (free)" }, { id: "c/d", label: "D" }],
    })).toEqual(["a/b:free"]);
  });

  it("is empty without a catalog", () => {
    expect(freeModelsForCatalog(undefined)).toEqual([]);
  });
});
