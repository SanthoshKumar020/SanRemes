import { DEFAULT_TALK_KEY, TALK_KEYS } from "./talk-keys.mjs";

const KEY_LIST = Object.entries(TALK_KEYS).map(([id, { label }]) => ({ id, label }));

export const TALK_SHORTCUT_UNAVAILABLE = Object.freeze({ available: false, enabled: false, key: DEFAULT_TALK_KEY, keys: KEY_LIST, taken: false });

/** One global shortcut's register/apply/state machine, shared by the talk shortcut and the dictate-into-composer
 * shortcut: `keys`/`defaultKey` are the talk table unless a caller passes its own, and `prefs` is that shortcut's
 * four methods (the dictate shortcut passes an adapter over its own desktop prefs). */
export function createTalkShortcut({ globalShortcut, prefs, available, onPress, keys = TALK_KEYS, defaultKey = DEFAULT_TALK_KEY }) {
  const keyList = Object.entries(keys).map(([id, { label }]) => ({ id, label }));
  const keyOf = () => keys[prefs.talkKey()] ?? keys[defaultKey];
  let registered = null, taken = false, offered = false;
  const release = () => {
    if (registered) globalShortcut.unregister(registered);
    registered = null;
    taken = false;
  };
  const apply = () => {
    release();
    offered = available();
    if (!offered || !prefs.talkShortcut()) return;
    const { accelerator } = keyOf();
    if (globalShortcut.register(accelerator, onPress)) registered = accelerator;
    else taken = true;
  };
  apply();
  const state = () => ({ available: available(), enabled: prefs.talkShortcut(), key: prefs.talkKey(), keys: keyList, taken });
  return {
    state,
    set(change) {
      if (!available()) return state();
      if (typeof change?.enabled === "boolean") prefs.setTalkShortcut(change.enabled);
      if (change?.key !== undefined) prefs.setTalkKey(change.key);
      apply();
      return state();
    },
    refresh() {
      if (available() !== offered) apply();
    },
    releaseModifiers: () => [...keyOf().release],
    close: release,
  };
}

const GONE = ["destroyed", "render-process-gone", "did-navigate"];

export function createCallPresence() {
  const calling = new Map();
  const forget = sender => {
    const stop = calling.get(sender);
    if (!stop) return;
    calling.delete(sender);
    stop();
  };
  return {
    set(sender, active) {
      if (!active) return forget(sender);
      if (calling.has(sender)) return;
      const gone = () => forget(sender);
      for (const event of GONE) sender.on(event, gone);
      calling.set(sender, () => { for (const event of GONE) sender.removeListener(event, gone); });
    },
    active: () => calling.size > 0,
  };
}
