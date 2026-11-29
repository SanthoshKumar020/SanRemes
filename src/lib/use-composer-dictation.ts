import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useDesktopCapabilities } from "@/components/DesktopCapabilities";
import { withOpenSettings } from "@/components/OpenSystemSettings";
import { useStoreSelector } from "@/state/store-select";
import { t } from "./i18n";
import { applyDictationDictionary, readDictationDictionary } from "./dictation-dictionary";
import { listensHere, recordsClips, speechBridge } from "./speech";

/** The heard line lands where the caret is, not at the end of the draft: the paste-at-cursor half of hotkey
 * dictation. Joining spaces only where the text around the caret has none keeps `hello world` whole. */
export function insertDictationText(base: string, at: number, line: string): { text: string; caret: number } {
  const heard = line.trim();
  const position = Math.max(0, Math.min(at, base.length));
  const before = base.slice(0, position);
  const after = base.slice(position);
  const spaceBefore = before && !/\s$/.test(before) ? " " : "";
  const spaceAfter = after && !/^\s/.test(after) ? " " : "";
  return { text: `${before}${spaceBefore}${heard}${spaceAfter}${after}`, caret: before.length + spaceBefore.length + heard.length };
}

export function useComposerDictation({ draftId, text, onText, caretAt, onCaret }: {
  draftId: string;
  text: string;
  onText: (text: string) => void;
  caretAt?: () => number;
  onCaret?: (at: number) => void;
}) {
  const { capabilities } = useDesktopCapabilities();
  const config = useStoreSelector((state) => state.config);
  const ready = listensHere(capabilities, config);
  const configNow = useRef(config);
  configNow.current = config;
  const [recording, setRecording] = useState(false);
  const [speechError, setSpeechError] = useState<ReactNode>(null);
  const draft = useRef({ id: draftId, text });
  draft.current = { id: draftId, text };
  const live = useRef({ onCaret });
  live.current = { onCaret };
  const session = useRef({ draftId: "", base: "", caret: 0 });
  const cancel = useRef<(() => void) | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    cancel.current?.();
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!recording) return;
    // Chosen once per recording, so a voice change mid-recording cannot stop or insert through another bridge.
    const bridge = speechBridge(configNow.current);
    if (!bridge || session.current.draftId !== draftId) {
      setRecording(false);
      return;
    }
    setSpeechError(null);
    const base = session.current.base;
    const dictionary = readDictationDictionary();
    let lastText = base;
    let active = true;
    const cancelSession = () => {
      if (!active) return;
      active = false;
      void bridge.speechStop();
      setRecording(false);
    };
    cancel.current = cancelSession;
    finish.current = recordsClips(bridge) ? () => void bridge.speechFinish?.() : null;
    const offTranscript = bridge.onSpeechTranscript((line) => {
      if (!active || draft.current.id !== draftId) return;
      if (draft.current.text !== lastText) {
        cancelSession();
        return;
      }
      if (typeof line.text !== "string" || !line.text.trim()) return;
      const heard = applyDictationDictionary(line.text, dictionary);
      if (!heard.trim()) return;
      // Each line carries the whole transcript so far, so every line is rebuilt from the text as it was when
      // dictation started, at the caret as it was then: a second line replaces the first, it never doubles it.
      const inserted = insertDictationText(base, session.current.caret, heard);
      lastText = inserted.text;
      draft.current.text = lastText;
      onText(lastText);
      live.current.onCaret?.(inserted.caret);
    });
    const offEnd = bridge.onSpeechEnd(({ code, reason, message }) => {
      if (!active || draft.current.id !== draftId) return;
      active = false;
      setRecording(false);
      if (code === 2) {
        setSpeechError(t("composer.dictation.macOnly"));
      } else if (code === 1) {
        // A refused permission comes with a way to the pane that grants it.
        setSpeechError(message ?? (reason === "speech-not-authorized" ? withOpenSettings(t("composer.dictation.permission"), "speech")
          : t(reason === "dictation-disabled" ? "composer.dictation.disabled" : "composer.dictation.failed")));
      }
    });
    void bridge.speechStart().catch(() => {
      if (!active) return;
      cancelSession();
      setSpeechError(t("composer.dictation.failed"));
    });
    return () => {
      if (cancel.current === cancelSession) cancel.current = null;
      finish.current = null;
      offTranscript();
      offEnd();
      if (active) {
        active = false;
        void bridge.speechStop();
      }
    };
  }, [recording, draftId, onText]);

  const toggle = () => {
    if (!ready || !speechBridge(config)) {
      setSpeechError(t("composer.dictation.unavailable"));
    } else if (recording) {
      if (finish.current) finish.current();
      else stop();
    } else {
      session.current = { draftId, base: text, caret: caretAt?.() ?? text.length };
      setRecording(true);
    }
  };
  return { recording, ready, speechError, toggle, stop };
}
