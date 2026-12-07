using System;
using System.IO;
using EnvDTE;
using Microsoft.VisualStudio.Shell;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    internal sealed class DiffService : IDiffViewer
    {
        private readonly DTE _dte;

        public DiffService(DTE dte)
        {
            _dte = dte;
        }

        public void ShowDiff(string relativePath, string beforeContent, string afterContent)
        {
            ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                var temp = Path.Combine(Path.GetTempPath(), "sanremes-diff-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(temp);
                var beforePath = Path.Combine(temp, "before-" + Path.GetFileName(relativePath));
                var afterPath = Path.Combine(temp, "after-" + Path.GetFileName(relativePath));
                File.WriteAllText(beforePath, beforeContent ?? "", new System.Text.UTF8Encoding(false));
                File.WriteAllText(afterPath, afterContent ?? "", new System.Text.UTF8Encoding(false));
                try
                {
                    _dte.ExecuteCommand("Tools.DiffFiles", "\"" + beforePath + "\" \"" + afterPath + "\"");
                }
                catch
                {
                }
            });
        }
    }
}
