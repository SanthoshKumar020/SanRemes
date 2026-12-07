import { useMemo } from "react";
import { PanelRight } from "lucide-react";

import { closeAppPreview } from "@/lib/app-preview";
import { closeCanvasPanel, closeFilePreview, openCanvasPanel, useCanvasOpen } from "@/lib/file-preview";
import { t } from "@/lib/i18n";
import { closeSidePanels } from "@/lib/page-open";
import { closeRoomPanel } from "@/lib/room-panel";
import { turnArtifacts } from "@/lib/turn-artifacts";
import { useStoreDispatch } from "@/state/store-select";
import type { Message } from "@/state/store";

export function CanvasPanelToggle({ messages, threadId }: { messages: readonly Message[]; threadId: string }) {
  const dispatch = useStoreDispatch();
  const canvasOpen = useCanvasOpen();
  const artifacts = useMemo(() => turnArtifacts(messages, threadId), [messages, threadId]);
  if (artifacts.length === 0) return null;
  const label = t(canvasOpen ? "canvas.closeAria" : "canvas.openAria");
  return (
    <button
      type="button"
      className="ui-icon-button shrink-0"
      aria-label={label}
      aria-pressed={canvasOpen}
      title={label}
      onClick={() => {
        if (canvasOpen) {
          closeCanvasPanel();
          closeFilePreview();
          return;
        }
        closeSidePanels(dispatch);
        closeAppPreview();
        closeRoomPanel();
        openCanvasPanel();
      }}
    >
      <PanelRight size={16} />
    </button>
  );
}
