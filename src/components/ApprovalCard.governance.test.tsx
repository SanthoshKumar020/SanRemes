// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { ApprovalCard, GovernanceHoldNote } from "./ApprovalCard";
import type { Message } from "@/state/store";

setLocale("en");

const HOLD = { rule: "no-send-outside-hours", reason: "Sending is held outside work hours.", scope: "send" };

function message(card: Partial<NonNullable<Message["card"]>>): Message {
  return {
    id: "m1",
    role: "bot",
    kind: "options",
    card: {
      title: "Run a command",
      subtitle: "rm -rf /tmp/x",
      options: ["Allow", "Deny"],
      tool: "Bash",
      requestId: "r1",
      ...card,
    },
  } as Message;
}

describe("GovernanceHoldNote", () => {
  it("names the rule, the plain-language reason and the scope as a governance hold", () => {
    const html = renderToStaticMarkup(createElement(GovernanceHoldNote, { hold: HOLD }));
    expect(html).toContain("Governance hold");
    expect(html).toContain("Sending is held outside work hours.");
    expect(html).toContain("Rule: no-send-outside-hours");
    expect(html).toContain("Scope: send");
    expect(html).toContain('data-governance-hold');
  });
});

describe("ApprovalCard governance hold", () => {
  it("shows the hold on a waiting approval card without changing its actions", () => {
    const html = renderToStaticMarkup(createElement(ApprovalCard, {
      bot: { name: "Scout" },
      message: message({ governance: HOLD }),
      threadId: "t1",
    }));
    expect(html).toContain("Governance hold");
    expect(html).toContain("Sending is held outside work hours.");
    expect(html).toContain("Rule: no-send-outside-hours");
  });

  it("shows nothing extra when the gate did not hold the card", () => {
    const html = renderToStaticMarkup(createElement(ApprovalCard, {
      bot: { name: "Scout" },
      message: message({}),
      threadId: "t1",
    }));
    expect(html).not.toContain("Governance hold");
  });
});
