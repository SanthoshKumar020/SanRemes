import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/room-panel", () => ({ openRoomPanel: vi.fn(), openTeamMeeting: vi.fn() }));

import { openRoomPanel, openTeamMeeting as openRoomTeamMeeting } from "@/lib/room-panel";
import { openTeamMeeting } from "@/lib/company-meeting";

describe("openTeamMeeting (company seam)", () => {
  it("opens the room and switches it to the team meeting view", () => {
    const from = {} as HTMLElement;
    openTeamMeeting("group-1", from);
    expect(openRoomPanel).toHaveBeenCalledWith("group-1", from);
    expect(openRoomTeamMeeting).toHaveBeenCalledWith("group-1");
  });

  it("opens the meeting without an opener element", () => {
    openTeamMeeting("group-2");
    expect(openRoomPanel).toHaveBeenCalledWith("group-2", undefined);
    expect(openRoomTeamMeeting).toHaveBeenCalledWith("group-2");
  });
});
