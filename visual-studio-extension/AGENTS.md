# SanRemes Visual Studio extension agent notes

Same house rules as `../AGENTS.md`: verify against an isolated fixture,
never the user's live app or data; UI changes follow `../DESIGN.md`
(calm by default, plain words, every state designed, no emoji as icons);
comments only for what the code cannot say.

## Build facts (verified on this VM, 2026-11-28)

- The .NET 8 SDK lives at `~/.dotnet` (installed with
  `TMPDIR=~/workspace/.tmp-dotnet` — /tmp is a 512 MB tmpfs and the
  installer tarball does not fit there).
- `dotnet build` compiles the net472 project against
  `Microsoft.VisualStudio.SDK` 17.1.32210.191 on Linux. Restore needs
  nuget.org.
- VSSDK.BuildTools packaging does NOT run on Linux: plain `dotnet build`
  produces no .vsix, and `GeneratePkgDef` / `CreateVsixContainer` fail
  with MSB4801 (CodeTaskFactory is not supported on .NET Core MSBuild).
  The .vsix is hand-packaged by `scripts/package-vsix.py` — keep that
  script, do not re-attempt the VSSDK targets on this VM.
- The tool window UI is built in code (`ChatControl.cs`). WPF XAML markup
  compilation is Windows-only; do not add .xaml files.
- There is no `.vsct` file (VSCT.exe is Windows-only). The window opens
  from View > Other Windows. Do not add a .vsct expecting it to compile
  here.
- The Bot API contract is the same as the VS Code extension
  (`../vscode-extension/AGENTS.md`): POST
  `{base}/hooks/api/bots/<botId>/messages`, Bearer `bak_…`,
  `{message, thread?, wait?}` max 300s; 200 `{reply, thread}`; 202
  `{thread, status: "working"|"needs_approval"}`; 401/403/404/409/429/502;
  GET `?thread=<id>` reads back; probe = any HTTP answer; port :8800,
  never :8799; no approval-answering route; no streaming; no model field;
  acts-as-owner key = full file/shell tools, fenced key = answers only.
  The key lives in Windows Credential Manager only — never log it, never
  write it to a file, never put it in a test.
- GUIDs (do not change): package
  `f8ba77ed-03b2-47c2-a72a-6b964468b0b4`, tool window
  `34db0907-5d61-41e1-b5fe-0f2c31bfab80`.
- Tests: `dotnet test` / `dotnet vstest` CANNOT connect testhost on this VM
  by default — the sandbox's egress proxy intercepts .NET's dual-mode IPv6
  `TcpClient` localhost connections (proven: a raw IPv4 `Socket` to
  127.0.0.1 works, `TcpClient` lands on the proxy at fd8b::1:3128, with or
  without the proxy env vars). Run tests with
  `DOTNET_SYSTEM_NET_DISABLEIPV6=true` (forces IPv4 sockets) and
  `VSTEST_CONNECTION_TIMEOUT=120`. Without it the run aborts after 300s
  with "failed to connect to testhost". `scripts/build.sh` sets both.
  If vstest still misbehaves, the xUnit console runner works:
  `dotnet exec ~/.nuget/packages/xunit.runner.console/2.9.2/tools/netcoreapp2.0/xunit.console.dll
  <test.dll> -class <FullClassName>` (per-class runs isolate a hang;
  `--Tests:` filters do NOT match — abandoned as a diagnostic route).
- `Changes.Snapshot` must skip non-regular files: .NET reports FIFOs,
  sockets and devices as `FileAttributes.Normal`, and `File.ReadAllBytes`
  on a FIFO blocks forever waiting for a writer. The .NET runtime itself
  drops `clr-debug-pipe-*-in/out` FIFOs into /tmp while a test run is
  live, so a test that used `Path.GetTempPath()` as its workspace root
  hung in Snapshot. Fixed with a Linux-only `stat(2)` S_ISREG check in
  `Changes.cs` (Windows named pipes never appear as files) plus a
  `SnapshotSkipsFifo` regression test; controller tests now use isolated
  temp roots, never /tmp itself.
- Permission-mode gates belong ONLY at the auto-apply call sites in
  `ChatController.SendAsync`. The Apply/Run buttons ARE the user's answer
  in Ask mode — an `ApplyEdit`/`RunShell` that refused manual calls in
  Ask mode broke the core Ask-mode UX (a user could never apply an edit
  by clicking). The destructive-shell deny list still blocks bot-proposed
  destructive commands in every mode.
- The destructive-shell deny list intentionally diverges from the VS Code
  original in one place: the `git clean` pattern is
  `clean\s+-[a-z]*f[a-z]*` (any flag bundle containing `f`) instead of
  `[a-z]*f`, because the original misses `git clean -fd` (the `f` is not
  the last flag letter).
- DTE calls must run on the UI thread: adapters use
  `ThreadHelper.JoinableTaskFactory.Run` with an awaited
  `SwitchToMainThreadAsync()` first, inline at each call site — the
  vs-threading analyzer verifies that pattern, and it cannot see through
  a helper wrapper. The controller runs on thread-pool threads after its
  awaits.
- The desktop app is NOT bumped for this work. No installer release.
