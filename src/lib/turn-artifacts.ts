import { isHtmlFile, isMarkdownFile } from "@/components/HtmlFilePreview";
import { tableDelimiter } from "./table-data";
import type { Message } from "@/state/store";

export type TurnArtifactKind = "html" | "markdown" | "table";

export interface TurnArtifact {
  kind: TurnArtifactKind;
  path: string;
  shownPath?: string;
  name: string;
  message: { threadId: string; messageId: string };
}

/** The preview kind for a file attachment, or null when no beside-chat renderer takes it. */
export function artifactKind(name: string, path: string): TurnArtifactKind | null {
  if (isHtmlFile(name) || isHtmlFile(path)) return "html";
  if (isMarkdownFile(name) || isMarkdownFile(path)) return "markdown";
  return tableDelimiter(name) ?? tableDelimiter(path) ? "table" : null;
}

/** The current turn's previewable files: the latest turn's bot messages, in order, one entry per file. */
export function turnArtifacts(messages: readonly Message[], threadId: string): TurnArtifact[] {
  const turn = messages[messages.length - 1]?.turnId;
  if (!turn) return [];
  const seen = new Set<string>();
  const artifacts: TurnArtifact[] = [];
  for (const message of messages) {
    if (message.turnId !== turn || message.role !== "bot") continue;
    for (const attachment of message.attachments ?? []) {
      if (attachment.kind !== "file") continue;
      const kind = artifactKind(attachment.name, attachment.path);
      if (!kind || seen.has(attachment.path)) continue;
      seen.add(attachment.path);
      artifacts.push({
        kind,
        path: attachment.path,
        shownPath: attachment.source,
        name: attachment.name,
        message: { threadId, messageId: message.id },
      });
    }
  }
  return artifacts;
}
