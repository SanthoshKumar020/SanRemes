import { openRoomPanel } from "@/lib/room-panel";

/** The one place that opens a Company Room's team meeting. Until the merged
 * Team Meeting view wires itself here, the room panel opens instead, so the
 * button always lands somewhere useful. Coordinator: replace the body with
 * the merged meeting opener (src/lib/team-meeting.ts) when it lands; every
 * "Meet the team" button calls this and nothing else. */
export function openTeamMeeting(groupId: string, from?: HTMLElement | null): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sanremes:open-team-meeting", { detail: { groupId } }));
  }
  openRoomPanel(groupId, from);
}
