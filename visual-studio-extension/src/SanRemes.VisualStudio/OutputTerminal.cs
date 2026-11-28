using System;
using System.Diagnostics;
using System.Threading.Tasks;
using EnvDTE;
using EnvDTE80;
using Microsoft.VisualStudio.Shell;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    internal sealed class OutputTerminal : ITerminal
    {
        private readonly DTE _dte;
        private OutputWindowPane _pane;

        public OutputTerminal(DTE dte)
        {
            _dte = dte;
        }

        private OutputWindowPane Pane
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    if (_pane != null) return _pane;
                    var window = ((DTE2)_dte).ToolWindows.OutputWindow;
                    foreach (OutputWindowPane existing in window.OutputWindowPanes)
                    {
                        if (existing.Name == "SanRemes")
                        {
                            _pane = existing;
                            return _pane;
                        }
                    }
                    _pane = window.OutputWindowPanes.Add("SanRemes");
                    return _pane;
                });
            }
        }

        public void WriteLine(string text)
        {
            var pane = Pane;
            ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                pane.OutputString(text + Environment.NewLine);
            });
        }

        public void RunCommand(string command, string workingDirectory)
        {
            var pane = Pane;
            ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                pane.Activate();
            });
            var start = new System.Diagnostics.ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = "/c " + command,
                WorkingDirectory = string.IsNullOrEmpty(workingDirectory) ? Environment.CurrentDirectory : workingDirectory,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            _ = Task.Run(() =>
            {
                using (var process = new System.Diagnostics.Process { StartInfo = start })
                {
                    process.OutputDataReceived += (_, e) =>
                    {
                        if (e.Data != null) WriteLine(e.Data);
                    };
                    process.ErrorDataReceived += (_, e) =>
                    {
                        if (e.Data != null) WriteLine(e.Data);
                    };
                    process.Start();
                    process.BeginOutputReadLine();
                    process.BeginErrorReadLine();
                    process.WaitForExit();
                    WriteLine("[exit code " + process.ExitCode + "]");
                }
            });
        }
    }
}
