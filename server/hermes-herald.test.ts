import { describe, expect, it } from "vitest";
import { createHerald, HERALD_TEXT_MAX_CHARS, type HeraldDelivery } from "./hermes-herald.ts";

function recordingHerald(deliver?: (delivery: HeraldDelivery) => Promise<void>) {
  const delivered: HeraldDelivery[] = [];
  const herald = createHerald({
    deliver: deliver ?? (async (delivery) => {
      delivered.push(delivery);
    }),
  });
  return { herald, delivered };
}

describe("hermes-herald", () => {
  it("delivers an async dispatch and returns a delivered receipt", async () => {
    const { herald, delivered } = recordingHerald();
    const { receipt, reply } = await herald.dispatch({ from: "chief", to: "coder", text: "Review the login fix", mode: "async" });
    expect(delivered).toHaveLength(1);
    expect(receipt.status).toBe("delivered");
    expect(reply).toBeNull();
    expect(herald.receipt(receipt.id)?.status).toBe("delivered");
  });

  it("waits for the reply on a synchronous dispatch", async () => {
    const { herald } = recordingHerald();
    const pending = herald.dispatch({ from: "chief", to: "coder", text: "What is the status?", mode: "sync", timeoutMs: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const receipts = herald.receipts();
    expect(herald.resolveReply(receipts[0]!.id, "Half done, tests next.")).toBe(true);
    const { receipt, reply } = await pending;
    expect(receipt.status).toBe("replied");
    expect(reply).toBe("Half done, tests next.");
  });

  it("times out a synchronous dispatch with no reply", async () => {
    const { herald } = recordingHerald();
    const { receipt, reply } = await herald.dispatch({ from: "chief", to: "coder", text: "Hello?", mode: "sync", timeoutMs: 5 });
    expect(receipt.status).toBe("timed-out");
    expect(reply).toBeNull();
    expect(receipt.note).toContain("did not reply");
  });

  it("records a failed delivery instead of throwing", async () => {
    const { herald } = recordingHerald(async () => {
      throw new Error("room is closed");
    });
    const { receipt } = await herald.dispatch({ from: "chief", to: "coder", text: "Go", mode: "async" });
    expect(receipt.status).toBe("failed");
    expect(receipt.note).toBe("room is closed");
  });

  it("refuses a dispatch to the same bot, an empty message, and an over-long message", async () => {
    const { herald } = recordingHerald();
    await expect(herald.dispatch({ from: "chief", to: "chief", text: "hi" })).rejects.toThrow("cannot dispatch to itself");
    await expect(herald.dispatch({ from: "chief", to: "coder", text: "   " })).rejects.toThrow("needs something to say");
    await expect(herald.dispatch({ from: "chief", to: "coder", text: "x".repeat(HERALD_TEXT_MAX_CHARS + 1) })).rejects.toThrow("too long");
  });

  it("sends an agent-to-agent message and logs it", async () => {
    const { herald, delivered } = recordingHerald();
    const message = await herald.sendAgentMessage("coder", "reviewer", "The fix is ready for review.");
    expect(message.delivered).toBe(true);
    expect(delivered).toHaveLength(1);
    expect(herald.messages()).toHaveLength(1);
    expect(herald.messages()[0]?.fromBotId).toBe("coder");
  });

  it("marks an agent message undelivered when delivery fails", async () => {
    const { herald } = recordingHerald(async () => {
      throw new Error("no route");
    });
    const message = await herald.sendAgentMessage("coder", "reviewer", "Hello.");
    expect(message.delivered).toBe(false);
    expect(herald.messages()).toHaveLength(1);
  });

  it("ignores a reply for a dispatch that is not waiting", () => {
    const { herald } = recordingHerald();
    expect(herald.resolveReply("no-such-id", "hi")).toBe(false);
  });
});
