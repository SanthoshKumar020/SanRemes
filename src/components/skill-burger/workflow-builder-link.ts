import { useSyncExternalStore } from "react";

import type { Action } from "@/state/store";

/** The workflow to open in the builder: the bot panel's saved list and this page share it, so opening the builder
 * from the panel lands on this page with that workflow open. Every open is a new object, so opening the same one
 * again lands there again after the builder has moved on. */
export interface WorkflowBuilderLink {
  name: string;
  nonce: number;
}

let latest: WorkflowBuilderLink | null = null;
const watchers = new Set<() => void>();

export function openWorkflowBuilder(dispatch: (action: Action) => void, name: string): void {
  latest = { name, nonce: (latest?.nonce ?? 0) + 1 };
  dispatch({ type: "showSkillBurgers" });
  for (const watch of Array.from(watchers)) watch();
}

function subscribe(watch: () => void) {
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
  };
}

const snapshot = () => latest;

/** The latest builder open, for the Skill Burgers page to follow. */
export function useWorkflowBuilderLink(): WorkflowBuilderLink | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
