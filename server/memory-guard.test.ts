import { describe, expect, it } from "vitest";

import { LOCAL_MODEL_MIN_FREE_BYTES, localModelAllowed, type MemoryHeadroom } from "./memory-guard.ts";

const GB = 1024 ** 3;
const roomy: MemoryHeadroom = { freeBytes: 3 * GB, totalBytes: 8 * GB };
const tight: MemoryHeadroom = { freeBytes: 1 * GB, totalBytes: 8 * GB };
const lowShare: MemoryHeadroom = { freeBytes: 1.6 * GB, totalBytes: 16 * GB };

describe("localModelAllowed", () => {
  it("allows a local model when memory is spare", () => {
    expect(localModelAllowed(roomy)).toBe(true);
  });

  it("refuses when free memory is under the floor", () => {
    expect(localModelAllowed(tight)).toBe(false);
  });

  it("refuses when the free share is under a fifth even above the floor", () => {
    expect(localModelAllowed(lowShare)).toBe(false);
  });

  it("refuses when the model itself does not fit in free memory", () => {
    expect(localModelAllowed(roomy, 4 * GB)).toBe(false);
    expect(localModelAllowed(roomy, 2 * GB)).toBe(true);
  });

  it("refuses on a zero or negative reading rather than guessing", () => {
    expect(localModelAllowed({ freeBytes: 0, totalBytes: 8 * GB })).toBe(false);
    expect(localModelAllowed({ freeBytes: 3 * GB, totalBytes: 0 })).toBe(false);
  });

  it("keeps the floor constant honest", () => {
    expect(LOCAL_MODEL_MIN_FREE_BYTES).toBe(1_500_000_000);
  });
});
