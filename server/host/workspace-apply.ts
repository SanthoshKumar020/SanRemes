// The person's answer to a workspace-apply card: nothing is written until
// they say yes, and what is written is exactly what they reviewed. Every
// file is re-checked before any of them is written, so a file that changed
// after review refuses the whole proposal instead of writing half of it.
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";

import type { DecisionRow } from "../decision-log.ts";
import type { Store } from "../store.ts";
import { writeFileAtomic } from "../atomic.ts";
import { resolveWorkspacePath, sha256Hex } from "../workspace/roots.ts";
import type { WorkspaceProposalStore } from "../workspace/proposals.ts";

export interface WorkspaceApplyDeps {
  store: Pick<Store, "messagesFor" | "patchMessage">;
  proposals: WorkspaceProposalStore;
  decide(row: Omit<DecisionRow, "at">): void;
}

export type WorkspaceApplyResult =
  | { ok: true; outcome: string; alreadySettled?: true }
  | { ok: true; outcome: "unavailable"; status: number; error: string };

function currentSha256(target: string): string | null {
  try {
    if (!statSync(target).isFile()) return null;
  } catch {
    return null;
  }
  return sha256Hex(readFileSync(target));
}

export function createWorkspaceApply(deps: WorkspaceApplyDeps) {
  const { store, proposals } = deps;

  function resolve(threadId: string, requestId: string, behavior: string): WorkspaceApplyResult | null {
    const message = store.messagesFor(threadId).find(
      (line) => line.card?.requestId === requestId && line.card.workspaceApply,
    );
    const card = message?.card;
    const apply = card?.workspaceApply;
    if (!message || !card || !apply) return null;
    if (card.answered) {
      return { ok: true, outcome: card.answered === "allow" ? "allowed-once" : "rejected", alreadySettled: true };
    }
    const proposal = proposals.getByRequestId(requestId);
    const botId = message.from?.botId;
    const botName = message.from?.name;
    const summary = card.title;
    if (behavior !== "allow") {
      if (proposal) proposals.setStatus(proposal.proposalId, "denied");
      store.patchMessage(threadId, message.id, { card: { ...card, answered: "deny", dismissed: true } });
      deps.decide({ threadId, requestId, botId, botName, tool: "workspace_apply", summary, decision: "user-denied", source: "user" });
      return { ok: true, outcome: "rejected" };
    }
    if (!proposal || proposal.status !== "pending") {
      return { ok: true, outcome: "unavailable", status: 409, error: "this proposal is no longer open: ask the bot to propose it again" };
    }
    const targets: Array<{ target: string; content: string }> = [];
    for (const file of proposal.files) {
      const target = resolveWorkspacePath(proposal.root, file.path);
      if (!target) {
        return { ok: true, outcome: "unavailable", status: 422, error: `${file.path} is outside the workspace folder` };
      }
      const current = currentSha256(target);
      if (file.expectedSha256 === null) {
        if (current !== null) {
          return { ok: true, outcome: "unavailable", status: 422, error: `${file.path} already exists: it changed after review` };
        }
      } else if (current !== file.expectedSha256) {
        return { ok: true, outcome: "unavailable", status: 422, error: `${file.path} changed after review: ask the bot to propose it again` };
      }
      targets.push({ target, content: file.newContent });
    }
    try {
      for (const { target, content } of targets) {
        mkdirSync(dirname(target), { recursive: true });
        writeFileAtomic(target, content);
      }
    } catch {
      return { ok: true, outcome: "unavailable", status: 409, error: "the files could not be written" };
    }
    proposals.setStatus(proposal.proposalId, "approved");
    store.patchMessage(threadId, message.id, { card: { ...card, answered: "allow" } });
    deps.decide({ threadId, requestId, botId, botName, tool: "workspace_apply", summary, decision: "user-approved", source: "user" });
    return { ok: true, outcome: "allowed-once" };
  }

  return { resolve };
}
