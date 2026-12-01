import { openRoomPanel, openTeamMeeting as openRoomTeamMeeting } from "@/lib/room-panel";

/** The one place that opens a Company Room's team meeting. Opens the room,
 * then switches it to the Team Meeting view (room-panel meeting state, read
 * by GroupView). Every "Meet the team" button calls this and nothing else. */
export function openTeamMeeting(groupId: string, from?: HTMLElement | null): void {
  openRoomPanel(groupId, from);
  openRoomTeamMeeting(groupId);
}
