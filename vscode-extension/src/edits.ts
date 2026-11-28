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

/** Commands to run: ```shell blocks. ```bash blocks are code examples, not
 * commands, and are left alone. */
export function parseShellBlocks(reply: string): ShellCommand[] {
  const commands: ShellCommand[] = [];
  const lines = reply.split("\n");
  let i = 0;
  while (i < lines.length) {
    const open = lines[i].match(FENCE_PATTERN);
    if (open && open[1] === "shell") {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== "```") {
        body.push(lines[i]);
        i += 1;
      }
      const command = body.join("\n").trim();
      if (command) commands.push({ command });
    }
    i += 1;
  }
  return commands;
}
