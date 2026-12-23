/** Which shell runs a shell block, and the one line the panel sends to the
 * terminal for it. The terminal's own shell must match the line's syntax, so
 * the terminal is created with this shell and reused while the shell and the
 * working folder stay the same; `terminalKey` is that reuse key. `shell`
 * means the platform default: bash elsewhere, PowerShell on Windows. A
 * `bash`/`sh`/`zsh` block on Windows runs through the `bash` on PATH (Git
 * Bash); without one the terminal reports it instead of running. */
import type { ShellLanguage } from "./edits";

export interface ShellInvocation {
  terminalKey: string;
  /** shellPath for createTerminal; undefined keeps the terminal default. */
  shellPath: string | undefined;
  /** Extension for the temp script file the command is staged in. */
  scriptExtension: string;
  /** The line sent to the terminal: runs the script, logs its output, and
   * appends a SANREMES_EXIT marker the panel polls for. */
  line: (scriptFile: string, logFile: string) => string;
}

export function shellInvocation(language: ShellLanguage, platform: NodeJS.Platform): ShellInvocation {
  const windows = platform === "win32";
  if (language === "powershell" || language === "pwsh" || (language === "shell" && windows)) {
    const exe = language === "pwsh" ? "pwsh" : windows ? "powershell.exe" : "pwsh";
    const bypass = exe === "powershell.exe" ? " -ExecutionPolicy Bypass" : "";
    return {
      terminalKey: exe,
      shellPath: exe,
      scriptExtension: ".ps1",
      line: (scriptFile, logFile) =>
        `${exe} -NoProfile${bypass} -File "${scriptFile}" *> "${logFile}"; "SANREMES_EXIT:$LASTEXITCODE" | Out-File -Append "${logFile}"`,
    };
  }
  const name = language === "shell" ? "bash" : language;
  return {
    terminalKey: name,
    shellPath: name,
    scriptExtension: ".sh",
    line: (scriptFile, logFile) => `${name} "${scriptFile}" > "${logFile}" 2>&1; echo "SANREMES_EXIT:$?" >> "${logFile}"`,
  };
}
