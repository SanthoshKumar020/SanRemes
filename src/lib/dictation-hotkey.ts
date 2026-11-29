/** The open chat composers, so the global dictate key lands in exactly one: the focused composer, else the one most
 * recently opened. A page with no composer open answers nothing. */
export type DictationTarget = {
  toggle: () => void;
  isFocused: () => boolean;
  isLive: () => boolean;
};

const targets: DictationTarget[] = [];

export function registerDictationTarget(target: DictationTarget): () => void {
  targets.push(target);
  return () => {
    const at = targets.indexOf(target);
    if (at >= 0) targets.splice(at, 1);
  };
}

function live(target: DictationTarget): boolean {
  try {
    return target.isLive();
  } catch {
    return false;
  }
}

function focused(target: DictationTarget): boolean {
  try {
    return target.isFocused();
  } catch {
    return false;
  }
}

export function dispatchDictationToggle(): boolean {
  const open = targets.filter(live);
  const target = open.find(focused) ?? open[open.length - 1];
  if (!target) return false;
  target.toggle();
  return true;
}
