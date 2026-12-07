/** shellInvocation: each fence label routes to the right shell, and the
 * terminal line matches that shell's syntax. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { shellInvocation } from "./shellRun";

describe("shellInvocation", () => {
  test("posix shells run their own interpreter with a .sh script", () => {
    for (const language of ["bash", "sh", "zsh"] as const) {
      const invocation = shellInvocation(language, "linux");
      assert.equal(invocation.scriptExtension, ".sh");
      assert.equal(invocation.shellPath, language);
      assert.equal(invocation.terminalKey, language);
      const line = invocation.line("/tmp/sanremes-cmd-1.sh", "/tmp/sanremes-cmd-1.log");
      assert.match(line, new RegExp(`^${language} "/tmp/sanremes-cmd-1.sh" > "/tmp/sanremes-cmd-1.log" 2>&1; echo "SANREMES_EXIT:\\$\\?"`));
    }
  });
  test("shell means bash on posix and powershell.exe on Windows", () => {
    const posix = shellInvocation("shell", "darwin");
    assert.equal(posix.shellPath, "bash");
    assert.equal(posix.scriptExtension, ".sh");
    const windows = shellInvocation("shell", "win32");
    assert.equal(windows.shellPath, "powershell.exe");
    assert.equal(windows.scriptExtension, ".ps1");
  });
  test("powershell and pwsh run a .ps1 with the exit marker", () => {
    const ps = shellInvocation("powershell", "win32");
    assert.equal(ps.scriptExtension, ".ps1");
    assert.equal(ps.shellPath, "powershell.exe");
    assert.match(ps.line("s.ps1", "s.log"), /powershell\.exe -NoProfile -ExecutionPolicy Bypass -File "s\.ps1" \*> "s\.log"; "SANREMES_EXIT:\$LASTEXITCODE"/);
    const pwsh = shellInvocation("pwsh", "linux");
    assert.equal(pwsh.shellPath, "pwsh");
    assert.match(pwsh.line("s.ps1", "s.log"), /^pwsh -NoProfile -File "s\.ps1" \*> "s\.log"/);
    assert.doesNotMatch(pwsh.line("s.ps1", "s.log"), /ExecutionPolicy/);
  });
  test("shell and bash share one terminal key on posix", () => {
    assert.equal(shellInvocation("shell", "linux").terminalKey, shellInvocation("bash", "linux").terminalKey);
    assert.notEqual(shellInvocation("bash", "linux").terminalKey, shellInvocation("zsh", "linux").terminalKey);
    assert.notEqual(shellInvocation("powershell", "win32").terminalKey, shellInvocation("pwsh", "win32").terminalKey);
  });
});
