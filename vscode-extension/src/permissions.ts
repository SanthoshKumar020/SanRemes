/** Permission modes for the panel's own Apply and Run buttons, modelled on
 * Claude Code's permission modes (default / acceptEdits / bypassPermissions,
 * code.claude.com/docs/en/permissions). The mode governs only what the panel
 * does on its own: the bot's own actions in a turn follow the bot's approval
 * mode in the desktop app, which the panel cannot change. Reads never ask in
 * any mode. A mode is persisted per workspace, and the default is Ask. */

export type PermissionMode = "ask" | "always" | "full";

export interface PermissionModeInfo {
  mode: PermissionMode;
  /** Short label shown in the panel header. */
  label: string;
  /** One line for the mode picker. */
  description: string;
}

/** In the order the picker shows them, least to most permissive. */
export const PERMISSION_MODES: readonly PermissionModeInfo[] = [
  {
    mode: "ask",
    label: "Ask",
    description: "Every edit and command the panel applies asks first, with an Apply or Run button. The bot's own tools follow its approval mode in the desktop app.",
  },
  {
    mode: "always",
    label: "Always allow",
    description: "File edits the panel applies apply themselves; commands still ask. Everything is checkpointed and undoable. The bot's own tools follow its approval mode in the desktop app.",
  },
  {
    mode: "full",
    label: "Full control",
    description: "Edits and commands the panel runs run without asking. Dangerous commands still ask. Use only in a folder you can afford to rebuild. The bot's own tools still follow its approval mode in the desktop app.",
  },
];

export function permissionModeInfo(mode: PermissionMode): PermissionModeInfo {
  return PERMISSION_MODES.find((entry) => entry.mode === mode) ?? PERMISSION_MODES[0];
}

/** A stored value that is not a mode fails closed to Ask. */
export function parsePermissionMode(value: unknown): PermissionMode {
  return value === "always" || value === "full" ? value : "ask";
}

/** Whether an edit block applies itself in this mode. */
export function modeAllowsEdit(mode: PermissionMode): boolean {
  return mode !== "ask";
}

/** Whether a shell block runs itself in this mode. Destructive commands
 * still ask; see isDestructiveShell. */
export function modeAllowsShell(mode: PermissionMode): boolean {
  return mode === "full";
}

/** Commands that ask in every mode, even Full control: the ones that delete
 * or reformat storage, kill the machine, rewrite shell startup files, or
 * destroy data through a tool (git, docker, kubectl, terraform, SQL).
 * Matched on the command's words and flags, not on paths, so `rm -rf /` and
 * `rm -rf .` are both caught and `rm file.txt` is not. A match only asks
 * first; it never blocks. */
const DESTRUCTIVE_WORDS: readonly RegExp[] = [
  /\brm\s+[^|;&\n]*-[a-z]*r[a-z]*\b/i,
  /\b(format|mkfs|fdisk|diskpart)\b/i,
  /\b(del|rmdir|rd)\s+\/[sq]\b/i,
  /\b(shutdown|reboot|halt|poweroff)\b/i,
  /\b(chmod|chown)\s+.*\s(\/|\/etc|\/usr|\/var)\b/i,
  // A bare `>` truncates the file it names; `>>` appends, `2>&1` only
  // redirects a stream and `> /dev/null` discards, so none of those is caught.
  // The `>` must not follow another `>`, or the second half of `>>` would match.
  /(?:^|[^>])\d?>(?!>)\s*(?!&)(?!\/dev\/null\b)\S/,
  // Git: force push (`-f`, `--force`, `+ref`), hard reset, force clean in
  // any flag order (`-fd` as well as `-df`), discarding checkout/restore,
  // force branch delete.
  /\bgit\s+push\b[^|;&\n]*?(--force|\s-[a-z]*f\b|\s\+)/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\b[^|;&\n]*?(--force|-[a-z]*f[a-z]*\b)/i,
  /\bgit\s+(checkout|restore)\s+--(\s|$)/i,
  /\bgit\s+(checkout|restore)\s+\.(\/\S*)?(\s|$)/i,
  // No /i here: -D force-deletes, -d refuses unmerged branches.
  /\bgit\s+branch\s+-[a-z]*D\b/,
  // PowerShell: Remove-Item that recurses or forces; `rd` is covered above.
  /\bremove-item\b[^|;&\n]*?-(recurse|force)\b/i,
  /\bfind\b[^|;&\n]*-delete\b/i,
  /\bdd\b[^|;&\n]*\bof=\S+/i,
  // Piping a download (or anything) straight into a shell.
  /\|\s*(sudo\s+)?(sh|bash|zsh|powershell|pwsh|cmd|iex|invoke-expression)\b/i,
  /\bdocker\s+(system|volume)\s+prune\b/i,
  /\bkubectl\s+delete\b/i,
  /\b(terraform|tofu)\s+destroy\b/i,
  /\b(terraform|tofu)\s+apply\b[^|;&\n]*-destroy\b/i,
  /\bshred\b/i,
  /\b(drop\s+database|drop\s+table)\b/i,
  /\bdelete\s+from\b/i,
  /\btruncate\b/i,
];

export function isDestructiveShell(command: string): boolean {
  const normalized = command.replace(/\s+/g, " ").trim();
  return DESTRUCTIVE_WORDS.some((pattern) => pattern.test(normalized));
}

/** The line the panel adds to a message so the bot knows how the panel
 * will treat the edits and commands it proposes. */
export function permissionModeLine(mode: PermissionMode): string {
  if (mode === "ask") return "Panel permission mode: Ask — I approve every edit and command you propose before it runs.";
  if (mode === "always") {
    return "Panel permission mode: Always allow — file edits you propose are applied automatically (checkpointed, undoable); shell commands still wait for my click.";
  }
  return "Panel permission mode: Full control — file edits and shell commands you propose run without asking; dangerous commands still wait for my click.";
}
