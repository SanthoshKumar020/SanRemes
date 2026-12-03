/** Proposals a bot reply can carry: whole-file edits and shell commands. The
 * bot is told the format in the message footer (see context.ts); the panel
 * never applies anything without the user clicking. */

export interface EditProposal {
  /** Workspace-relative path, as written in the block. */
  path: string;
  /** The file's complete new contents. */
  content: string;
}

export interface ShellCommand {
  command: string;
  /** The fence label that carried it; `shell` means the platform default. */
  language: ShellLanguage;
}

/** Fence labels that carry a runnable command, and the shell each routes to.
 * `shell` is the platform default (bash elsewhere, PowerShell on Windows). */
export type ShellLanguage = "shell" | "bash" | "sh" | "zsh" | "powershell" | "pwsh";

const SHELL_LANGUAGES: readonly ShellLanguage[] = ["shell", "bash", "sh", "zsh", "powershell", "pwsh"];

/** Whether a fence label carries a runnable command. */
export function isShellLanguage(value: string): value is ShellLanguage {
  return (SHELL_LANGUAGES as readonly string[]).includes(value.toLowerCase());
}

const FENCE_PATTERN = /^```([^\s`]*)\s*(.*)$/;

/** A relative path that stays inside the workspace. */
export function isSafeRelativePath(value: string): boolean {
  if (!value || value.startsWith("/") || value.startsWith("\\")) return false;
  if (/^[A-Za-z]:/.test(value)) return false;
  const parts = value.split(/[\\/]/);
  return parts.every((part) => part !== "" && part !== "." && part !== "..");
}

/** Whole-file edits: ```edit:relative/path blocks holding the file's complete
 * new contents. */
export function parseEditBlocks(reply: string): EditProposal[] {
  const proposals: EditProposal[] = [];
  const lines = reply.split("\n");
  let i = 0;
  while (i < lines.length) {
    const open = lines[i].match(FENCE_PATTERN);
    if (open && open[1].startsWith("edit:")) {
      const blockPath = open[1].slice("edit:".length).trim();
      const content: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== "```") {
        content.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && blockPath && isSafeRelativePath(blockPath)) {
        proposals.push({ path: blockPath, content: content.join("\n") });
      }
    }
    i += 1;
  }
  return proposals;
}

/** Commands to run: ```shell, ```bash, ```sh, ```zsh, ```powershell and
 * ```pwsh blocks. The label picks the shell; any other label is a code
 * example and is left alone. */
export function parseShellBlocks(reply: string): ShellCommand[] {
  const commands: ShellCommand[] = [];
  const lines = reply.split("\n");
  let i = 0;
  while (i < lines.length) {
    const open = lines[i].match(FENCE_PATTERN);
    if (open && isShellLanguage(open[1])) {
      const language = open[1].toLowerCase() as ShellLanguage;
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== "```") {
        body.push(lines[i]);
        i += 1;
      }
      const command = body.join("\n").trim();
      if (command) commands.push({ command, language });
    }
    i += 1;
  }
  return commands;
}

/** The wire shape of a Run button: the command plus the shell it runs in,
 * so a button restored from an earlier chat still runs in the right shell.
 * Plain command text from before this shape still runs as `shell`. */
export function shellActionData(block: ShellCommand): string {
  return JSON.stringify({ command: block.command, language: block.language });
}

export function parseShellActionData(data: string): ShellCommand {
  try {
    const parsed: unknown = JSON.parse(data);
    if (parsed && typeof parsed === "object" && typeof (parsed as { command?: unknown }).command === "string") {
      const language = (parsed as { language?: unknown }).language;
      return {
        command: (parsed as { command: string }).command,
        language: typeof language === "string" && isShellLanguage(language) ? (language.toLowerCase() as ShellLanguage) : "shell",
      };
    }
  } catch {
    // Plain command text from before the shape existed.
  }
  return { command: data, language: "shell" };
}
