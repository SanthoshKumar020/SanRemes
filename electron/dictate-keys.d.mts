export type DictateKeyId = "ctrl-alt-d" | "ctrl-shift-d" | "alt-shift-d";
export interface DictationShortcutState {
  /** False hides the setting and lets the key go: this desktop is a remote client, or this computer's bots moved to
   * My Cloud (its own copy is frozen). */
  available: boolean;
  enabled: boolean;
  key: DictateKeyId;
  keys: { id: DictateKeyId; label: string }[];
  /** On, but another app holds the key. */
  taken: boolean;
}
export interface DictationShortcutChange { enabled?: boolean; key?: DictateKeyId }
/** What the setting says before the shortcut is set up, or when setting it up failed. */
export declare const DICTATION_SHORTCUT_UNAVAILABLE: Readonly<DictationShortcutState>;
export interface DictationShortcutBridge {
  state(): Promise<DictationShortcutState>;
  set(change: DictationShortcutChange): Promise<DictationShortcutState>;
}
