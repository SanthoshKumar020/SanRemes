/** The global keys that dictate into the chat composer, in the shape of talk-keys.mjs. A letter key, not Space:
 * the talk shortcut already owns the Space chords, and a letter chord cannot be mistaken for hold-to-talk. */
export const DICTATE_KEYS = Object.freeze({
  "ctrl-alt-d": Object.freeze({ accelerator: "Control+Alt+D", release: Object.freeze(["control", "alt"]), label: "⌃⌥D" }),
  "ctrl-shift-d": Object.freeze({ accelerator: "Control+Shift+D", release: Object.freeze(["control", "shift"]), label: "⌃⇧D" }),
  "alt-shift-d": Object.freeze({ accelerator: "Alt+Shift+D", release: Object.freeze(["alt", "shift"]), label: "⌥⇧D" }),
});
export const DEFAULT_DICTATE_KEY = "ctrl-alt-d";
export const DICTATION_SHORTCUT_UNAVAILABLE = Object.freeze({ available: false, enabled: false, key: DEFAULT_DICTATE_KEY, keys: Object.entries(DICTATE_KEYS).map(([id, { label }]) => ({ id, label })), taken: false });
export const isDictateKey = id => typeof id === "string" && Object.hasOwn(DICTATE_KEYS, id);
export const dictateKey = id => DICTATE_KEYS[isDictateKey(id) ? id : DEFAULT_DICTATE_KEY];
