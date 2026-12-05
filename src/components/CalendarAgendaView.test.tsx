// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";

const day = {
  date: "2026-12-03",
  events: [
    { id: "evt-1", calendarId: "primary", title: "Standup", startUtc: "2026-12-03T04:00:00.000Z", endUtc: "2026-12-03T04:30:00.000Z", allDay: false, status: "confirmed", attendees: [], outcome: null, outcomeNote: null },
    { id: "evt-2", calendarId: "primary", title: "Ship day", startUtc: "2026-12-03T00:00:00.000Z", endUtc: "2026-12-04T00:00:00.000Z", allDay: true, status: "confirmed", attendees: [], outcome: "interrupted", outcomeNote: null },
  ],
};

const apiMock = vi.fn(async (path: string, options?: RequestInit) => {
  if (path === "/api/calendar-agenda/today") return structuredClone(day);
  if (path === "/api/calendar-agenda/outcome" && options?.method === "POST") {
    const body = JSON.parse(typeof options.body === "string" ? options.body : "{}") as { eventId: string; outcome: string };
    const event = day.events.find((one) => one.id === body.eventId);
    if (event) event.outcome = body.outcome as "done" | "interrupted" | "cancelled";
    return { outcome: { eventId: body.eventId, outcome: body.outcome } };
  }
  throw new Error(`unexpected api call ${path}`);
});

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: (...args: Parameters<typeof actual.api>) => apiMock(...args) };
});

const { CalendarAgendaView } = await import("./CalendarAgendaView");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  setLocale("en");
  apiMock.mockClear();
  day.events[0]!.outcome = null;
  day.events[1]!.outcome = "interrupted";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render() {
  await act(async () => {
    root.render(createElement(CalendarAgendaView));
  });
}

describe("CalendarAgendaView", () => {
  it("lists today with times and the recorded outcome", async () => {
    await render();
    expect(text()).toContain("Today's agenda");
    expect(text()).toContain("Standup");
    expect(text()).toContain("Ship day");
    expect(text()).toContain("All day");
    expect(text()).toContain("Interrupted");
  });

  it("records an outcome and shows it", async () => {
    await render();
    const button = host.querySelector('button[aria-label="Mark Standup done"]') as HTMLButtonElement;
    expect(button).not.toBeNull();
    await act(async () => {
      button.click();
    });
    expect(apiMock).toHaveBeenCalledWith("/api/calendar-agenda/outcome", expect.objectContaining({ method: "POST" }));
    expect(text()).toContain("Done");
  });

  it("says plainly when the agenda cannot load", async () => {
    apiMock.mockRejectedValueOnce(new Error("Google Calendar could not be reached."));
    await render();
    expect(text()).toContain("Could not load today's agenda");
  });

  it("says when nothing is on today", async () => {
    apiMock.mockResolvedValueOnce({ date: "2026-12-03", events: [] });
    await render();
    expect(text()).toContain("Nothing on today.");
  });
});
