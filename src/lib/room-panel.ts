import { useEffect, useSyncExternalStore } from "react";

import type { AppState, Group } from "@/state/store";

const watchers = new Set<() => void>();
let openGroupId: string | null = null;
let opener: HTMLElement | null = null;

function publish(next: string | null) {
  if (next === openGroupId) return;
  openGroupId = next;
  for (const watch of Array.from(watchers)) watch();
}

export function openRoomPanel(groupId: string, from?: HTMLElement | null): void {
  opener = from ?? null;
  publish(groupId);
}

/** `refocus` hands focus back to what opened the panel, for a close the person asked for. */
export function closeRoomPanel({ refocus = false }: { refocus?: boolean } = {}): void {
  const returnTo = opener;
  opener = null;
  publish(null);
  if (refocus && returnTo?.isConnected) returnTo.focus();
}

function subscribe(watch: () => void) {
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
  };
}

const meetingWatchers = new Set<() => void>();
let openMeetingGroupId: string | null = null;

/** Open the room's team meeting view for `groupId`. The room panel closes; the room itself shows the meeting. */
export function openTeamMeeting(groupId: string): void {
  if (openMeetingGroupId === groupId) return;
  openMeetingGroupId = groupId;
  for (const watch of Array.from(meetingWatchers)) watch();
}

export function closeTeamMeeting(): void {
  if (openMeetingGroupId === null) return;
  openMeetingGroupId = null;
  for (const watch of Array.from(meetingWatchers)) watch();
}

export function useTeamMeetingOpen(): string | null {
  return useSyncExternalStore(
    (watch) => {
      meetingWatchers.add(watch);
      return () => {
        meetingWatchers.delete(watch);
      };
    },
    () => openMeetingGroupId,
    () => null,
  );
}

export function useRoomPanel(): string | null {
  return useSyncExternalStore(subscribe, () => openGroupId, () => null);
}

/** Whether the shell draws the open room's panel. Another room, another view, a bot panel or a mode change closes it. */
export function useRoomPanelShown({ group, state, simple }: {
  group: Pick<Group, "id"> | undefined;
  state: Pick<AppState, "selectedId" | "activeView" | "settingsOpen">;
  simple: boolean;
}): boolean {
  const open = useRoomPanel();
  useEffect(() => closeRoomPanel(), [state.selectedId, state.activeView, simple]);
  useEffect(() => {
    if (state.settingsOpen) closeRoomPanel();
  }, [state.settingsOpen]);
  return simple && state.activeView === "chat" && group !== undefined && open === group.id;
}

// A remote client cannot open desktop panels, so it keeps every control in the header.
export function simpleRoomHeader({ power, remoteClient, group, setupPending }: {
  power: boolean;
  remoteClient: boolean;
  group: Pick<Group, "dm">;
  setupPending: boolean;
}): boolean {
  return !power && !remoteClient && !group.dm && !setupPending;
}
