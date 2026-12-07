import { describe, expect, it } from "vitest";

import { jitsiRoomName, jitsiRoomUrl, meetLinkMatches, routeInboxMessage, telegramSetupSteps, whatsappEstimate, whatsappSetupSteps } from "./comms.ts";

describe("jitsi rooms", () => {
  it("builds a meet.jit.si URL from a title", () => {
    const name = jitsiRoomName("Weekly support standup", "a1b2c3d4");
    expect(name).toBe("weekly-support-standup-a1b2c3d4");
    expect(jitsiRoomUrl(name)).toBe("https://meet.jit.si/weekly-support-standup-a1b2c3d4");
  });

  it("rejects room names Jitsi would not take", () => {
    expect(jitsiRoomUrl("Has Spaces")).toBeNull();
    expect(jitsiRoomUrl("")).toBeNull();
    expect(jitsiRoomUrl("-leading-dash")).toBeNull();
  });

  it("accepts only the platform's own link hosts", () => {
    expect(meetLinkMatches("meet", "https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(meetLinkMatches("meet", "https://zoom.us/j/123")).toBe(false);
    expect(meetLinkMatches("teams", "https://teams.microsoft.com/l/meetup-join/abc")).toBe(true);
    expect(meetLinkMatches("zoom", "https://us02web.zoom.us/j/123")).toBe(true);
    expect(meetLinkMatches("zoom", "not a url")).toBe(false);
  });
});

describe("whatsapp estimates", () => {
  it("charges marketing per message with no free tier", () => {
    const one = whatsappEstimate("marketing", 1);
    expect(one.rateInr).toBe(0.8631);
    expect(one.freeUsed).toBe(0);
    expect(one.billable).toBe(1);
    expect(one.totalInr).toBe(0.8631);
    const hundred = whatsappEstimate("marketing", 100);
    expect(hundred.totalInr).toBe(86.31);
  });

  it("draws utility messages on the 1,000 free service replies first", () => {
    const first = whatsappEstimate("utility", 1);
    expect(first.freeUsed).toBe(1);
    expect(first.billable).toBe(0);
    expect(first.totalInr).toBe(0);
    const over = whatsappEstimate("utility", 1500);
    expect(over.freeUsed).toBe(1000);
    expect(over.billable).toBe(500);
    expect(over.totalInr).toBe(57.5);
    const noneLeft = whatsappEstimate("utility", 10, 0);
    expect(noneLeft.totalInr).toBe(1.15);
  });

  it("charges auth like utility", () => {
    expect(whatsappEstimate("auth", 2000).totalInr).toBe(115);
  });
});

describe("inbox routing", () => {
  const rules = [
    { id: "r1", inboxId: "i1", address: "support@example.com", departmentId: "d-support", departmentName: "Support" },
    { id: "r2", inboxId: "i1", keyword: "refund", departmentId: "d-billing", departmentName: "Billing" },
  ];
  it("matches the address it was sent to before keywords", () => {
    expect(routeInboxMessage({ to: "support@example.com", subject: "refund please", text: "" }, rules))
      .toEqual({ departmentId: "d-support", departmentName: "Support" });
  });
  it("matches a keyword in the subject or body", () => {
    expect(routeInboxMessage({ to: "hello@example.com", subject: "Refund for order 12", text: "" }, rules))
      .toEqual({ departmentId: "d-billing", departmentName: "Billing" });
  });
  it("leaves unmatched mail unrouted", () => {
    expect(routeInboxMessage({ to: "hello@example.com", subject: "Hi", text: "just saying hello" }, rules)).toBeNull();
  });
});

describe("bridge setup steps", () => {
  it("marks only the desktop-verifiable Telegram steps done", () => {
    const steps = telegramSetupSteps({ notifierConfigured: true, botApiEnabled: true, actsAsOwner: true });
    const botApi = steps.find((step) => step.label.includes("Bot API"));
    expect(botApi?.done).toBe(true);
    expect(botApi?.verifiable).toBe(true);
    const botfather = steps.find((step) => step.label.includes("BotFather"));
    expect(botfather?.done).toBe(false);
    expect(botfather?.verifiable).toBe(false);
    const notifier = steps.find((step) => step.label.includes("notifications"));
    expect(notifier?.done).toBe(true);
  });

  it("leaves every WhatsApp step owed: none is verifiable from the desktop", () => {
    const steps = whatsappSetupSteps();
    expect(steps.length).toBe(5);
    expect(steps.every((step) => step.done === false && step.verifiable === false)).toBe(true);
    expect(steps.some((step) => step.detail.includes("stops working in the normal WhatsApp app"))).toBe(true);
  });
});
