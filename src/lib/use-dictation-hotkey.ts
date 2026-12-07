import { useEffect, useRef } from "react";
import { dispatchDictationToggle, registerDictationTarget, type DictationTarget } from "./dictation-hotkey";

/** One subscription for the app's lifetime: every open composer registers its target, but only the first mounted one
 * listens to main, so one press dispatches once and the registry picks the live composer. */
let subscribed = false;

/** The open chat composer answers the global dictate key main sends when it is pressed in another app. */
export function useDictationHotkeyTarget(target: DictationTarget) {
  const latest = useRef(target);
  latest.current = target;
  useEffect(
    () =>
      registerDictationTarget({
        toggle: () => latest.current.toggle(),
        isFocused: () => latest.current.isFocused(),
        isLive: () => latest.current.isLive(),
      }),
    [],
  );
  useEffect(() => {
    if (subscribed || !window.ogb?.onDictationToggle) return undefined;
    subscribed = true;
    return window.ogb.onDictationToggle(() => dispatchDictationToggle());
  }, []);
}
