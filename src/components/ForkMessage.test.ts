// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ state: {} as Record<string, unknown>, dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ useStore: () => store }));

import { ForkLinks } from "./ForkMessage";

const forked = {
  bots: [{
    id: "bot-1",
    tasks: [{ threadId: "fork-1", origin: { threadId: "main", messageId: "m1" }, title: "Fork title", createdAt: 1 }],
  }],
};

function render(owner: { phone: boolean }) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(ForkLinks, { kind: "bot", ownerId: "bot-1", threadId: "main", messageId: "m1", phone: owner.phone })));
  return { host, root };
}

it("shows the typing rule under the fork link in the original thread", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store.state = forked;
  const { host, root } = render({ phone: false });
  try {
    expect(host.textContent).toContain("Open fork: Fork title");
    expect(host.textContent).toContain("You can still type here. The fork is a separate copy — changes there do not touch this chat.");
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("shows nothing when nothing was forked from the message", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store.state = { bots: [{ id: "bot-1", tasks: [] }] };
  const { host, root } = render({ phone: false });
  try {
    expect(host.textContent).not.toContain("You can still type here.");
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
