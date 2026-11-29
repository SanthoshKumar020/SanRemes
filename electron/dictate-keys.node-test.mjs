import assert from "node:assert/strict";
import test from "node:test";
import { createDesktopPrefs } from "./desktop-prefs.mjs";
import { DEFAULT_DICTATE_KEY, DICTATE_KEYS, DICTATION_SHORTCUT_UNAVAILABLE, dictateKey, isDictateKey } from "./dictate-keys.mjs";
import { createTalkShortcut } from "./talk-shortcut.mjs";

const memoryPrefs = () => {
  let saved = null;
  return createDesktopPrefs({ read: () => saved, write: value => { saved = structuredClone(value); } });
};
const dictatePrefs = prefs => ({
  talkShortcut: () => prefs.dictationShortcut(),
  setTalkShortcut: enabled => prefs.setDictationShortcut(enabled),
  talkKey: () => prefs.dictationKey(),
  setTalkKey: id => prefs.setDictationKey(id),
});
const fakeShortcuts = (taken = []) => {
  const registered = new Map();
  return { registered, register: (accelerator, fn) => !taken.includes(accelerator) && Boolean(registered.set(accelerator, fn)),
    unregister: accelerator => { registered.delete(accelerator); } };
};
const KEYS = [{ id: "ctrl-alt-d", label: "⌃⌥D" }, { id: "ctrl-shift-d", label: "⌃⇧D" }, { id: "alt-shift-d", label: "⌥⇧D" }];
const createDictate = (shortcuts, prefs, available = () => true, onPress = () => {}) =>
  createTalkShortcut({ globalShortcut: shortcuts, prefs: dictatePrefs(prefs), available, onPress, keys: DICTATE_KEYS, defaultKey: DEFAULT_DICTATE_KEY });

test("the dictate keys are letter chords, not Space: the talk shortcut already owns the Space chords", () => {
  assert.equal(DEFAULT_DICTATE_KEY, "ctrl-alt-d");
  assert.deepEqual(Object.keys(DICTATE_KEYS), ["ctrl-alt-d", "ctrl-shift-d", "alt-shift-d"]);
  assert.equal(DICTATE_KEYS["ctrl-alt-d"].accelerator, "Control+Alt+D");
  assert.deepEqual(DICTATE_KEYS["ctrl-alt-d"].release, ["control", "alt"]);
  assert.equal(isDictateKey("ctrl-shift-d"), true);
  assert.equal(isDictateKey("ctrl-opt-space"), false);
  assert.equal(isDictateKey(7), false);
  assert.equal(dictateKey("alt-shift-d").accelerator, "Alt+Shift+D");
  assert.equal(dictateKey("toString").accelerator, "Control+Alt+D", "an unknown key falls back to the default");
});

test("registers the saved key when on; a press reaches onPress", () => {
  const shortcuts = fakeShortcuts(); let presses = 0;
  const dictate = createDictate(shortcuts, memoryPrefs(), () => true, () => { presses += 1; });
  assert.deepEqual([...shortcuts.registered.keys()], ["Control+Alt+D"]);
  shortcuts.registered.get("Control+Alt+D")();
  assert.equal(presses, 1);
  assert.deepEqual(dictate.state(), { available: true, enabled: true, key: "ctrl-alt-d", keys: KEYS, taken: false });
  assert.deepEqual(dictate.releaseModifiers(), ["control", "alt"]);
});

test("a key another app holds is reported, and another key can be chosen", () => {
  const shortcuts = fakeShortcuts(["Control+Alt+D"]); const prefs = memoryPrefs();
  const dictate = createDictate(shortcuts, prefs);
  assert.equal(dictate.state().taken, true);
  assert.deepEqual(dictate.set({ key: "ctrl-shift-d" }), { available: true, enabled: true, key: "ctrl-shift-d", keys: KEYS, taken: false });
  assert.deepEqual([...shortcuts.registered.keys()], ["Control+Shift+D"]);
  assert.deepEqual(dictate.releaseModifiers(), ["control", "shift"]);
  assert.equal(prefs.dictationKey(), "ctrl-shift-d");
});

test("off lets the key go, on takes it again, close lets it go", () => {
  const shortcuts = fakeShortcuts(); const prefs = memoryPrefs();
  const dictate = createDictate(shortcuts, prefs);
  assert.equal(dictate.set({ enabled: false }).enabled, false);
  assert.deepEqual([...shortcuts.registered.keys()], []);
  assert.equal(prefs.dictationShortcut(), false);
  assert.equal(dictate.state().taken, false);
  dictate.set({ enabled: true });
  assert.deepEqual([...shortcuts.registered.keys()], ["Control+Alt+D"]);
  dictate.close();
  assert.deepEqual([...shortcuts.registered.keys()], []);
});

test("an unknown key changes nothing", () => {
  const shortcuts = fakeShortcuts(); const prefs = memoryPrefs();
  const dictate = createDictate(shortcuts, prefs);
  dictate.set({ key: "cmd-d" });
  assert.deepEqual([...shortcuts.registered.keys()], ["Control+Alt+D"]);
  assert.equal(prefs.dictationKey(), "ctrl-alt-d");
});

test("where the shortcut is unavailable nothing registers and nothing changes", () => {
  const shortcuts = fakeShortcuts(); const prefs = memoryPrefs();
  const dictate = createDictate(shortcuts, prefs, () => false);
  assert.deepEqual([...shortcuts.registered.keys()], []);
  assert.equal(dictate.state().available, false);
  dictate.set({ enabled: false, key: "ctrl-shift-d" });
  assert.equal(prefs.dictationShortcut(), true);
  assert.equal(prefs.dictationKey(), "ctrl-alt-d");
  assert.deepEqual([...shortcuts.registered.keys()], []);
});

test("a shortcut not set up says it is unavailable, in the same shape as a real one", () => {
  assert.deepEqual(DICTATION_SHORTCUT_UNAVAILABLE, { available: false, enabled: false, key: "ctrl-alt-d", keys: KEYS, taken: false });
  const real = createDictate(fakeShortcuts(), memoryPrefs(), () => false).state();
  assert.deepEqual(Object.keys(DICTATION_SHORTCUT_UNAVAILABLE).sort(), Object.keys(real).sort());
  assert.ok(Object.isFrozen(DICTATION_SHORTCUT_UNAVAILABLE));
});
