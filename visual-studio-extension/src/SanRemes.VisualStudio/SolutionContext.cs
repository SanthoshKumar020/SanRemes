using System;
using System.Collections.Generic;
using System.IO;
using EnvDTE;
using EnvDTE80;
using Microsoft.VisualStudio.Shell;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    internal sealed class SolutionContext : IOpenSolution
    {
        private readonly DTE _dte;

        public SolutionContext(DTE dte)
        {
            _dte = dte;
        }

        public string WorkspaceRoot
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    return SolutionDirectory();
                });
            }
        }

        private string SolutionDirectory()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            try
            {
                var solution = _dte.Solution;
                if (solution != null && !string.IsNullOrEmpty(solution.FullName))
                    return Path.GetDirectoryName(solution.FullName);
            }
            catch
            {
            }
            return "";
        }

        public List<string> WorkspaceFolders
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    var folders = new List<string>();
                    try
                    {
                        var solution = _dte.Solution;
                        if (solution != null && !string.IsNullOrEmpty(solution.FullName))
                        {
                            var root = Path.GetDirectoryName(solution.FullName);
                            folders.Add(root);
                            foreach (Project project in solution.Projects)
                            {
                                try
                                {
                                    if (!string.IsNullOrEmpty(project.FullName))
                                    {
                                        var dir = Path.GetDirectoryName(project.FullName);
                                        if (!folders.Contains(dir)) folders.Add(dir);
                                    }
                                }
                                catch
                                {
                                }
                            }
                        }
                    }
                    catch
                    {
                    }
                    if (folders.Count == 0)
                    {
                        var root = SolutionDirectory();
                        if (!string.IsNullOrEmpty(root)) folders.Add(root);
                    }
                    return folders;
                });
            }
        }

        public string OpenFilePath
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    try
                    {
                        var document = _dte.ActiveDocument;
                        if (document == null) return "";
                        var root = SolutionDirectory();
                        if (!string.IsNullOrEmpty(root))
                            return Changes.GetRelativePath(root, document.FullName);
                        return document.FullName;
                    }
                    catch
                    {
                        return "";
                    }
                });
            }
        }

        public string OpenFileContent
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    try
                    {
                        var document = _dte.ActiveDocument;
                        if (document == null || string.IsNullOrEmpty(document.FullName)) return "";
                        if (!File.Exists(document.FullName)) return "";
                        var content = File.ReadAllText(document.FullName);
                        if (content.Length > Context.MaxFileChars)
                            content = content.Substring(0, Context.MaxFileChars) + "\n… (truncated)";
                        return content;
                    }
                    catch
                    {
                        return "";
                    }
                });
            }
        }

        public string SelectionText
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    try
                    {
                        var document = _dte.ActiveDocument;
                        if (document?.Object("TextDocument") is TextDocument textDocument)
                        {
                            var text = textDocument.Selection?.Text ?? "";
                            if (text.Length > Context.MaxFileChars)
                                text = text.Substring(0, Context.MaxFileChars) + "\n… (truncated)";
                            return text;
                        }
                    }
                    catch
                    {
                    }
                    return "";
                });
            }
        }

        public string ProblemsText
        {
            get
            {
                return ThreadHelper.JoinableTaskFactory.Run(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    try
                    {
                        var items = ((DTE2)_dte).ToolWindows.ErrorList.ErrorItems;
                        var lines = new List<string>();
                        for (var i = 1; i <= items.Count && lines.Count < Context.MaxDiagnostics; i++)
                        {
                            var item = items.Item(i);
                            var file = "";
                            try { file = item.FileName ?? ""; } catch { }
                            lines.Add(file + "(" + item.Line + "," + item.Column + "): " + item.Description);
                        }
                        return string.Join("\n", lines);
                    }
                    catch
                    {
                        return "";
                    }
                });
            }
        }

        public string ReadFile(string relativePath)
        {
            var root = ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                return SolutionDirectory();
            });
            if (string.IsNullOrEmpty(root)) return null;
            var full = Path.Combine(root, relativePath.Replace('/', Path.DirectorySeparatorChar));
            if (!File.Exists(full)) return null;
            return File.ReadAllText(full);
        }

        public void WriteFile(string relativePath, string content)
        {
            var root = ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                return SolutionDirectory();
            });
            if (string.IsNullOrEmpty(root))
                throw new InvalidOperationException("Open a solution first — there is nowhere to write the file.");
            var full = Path.Combine(root, relativePath.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(full));
            File.WriteAllText(full, content, new System.Text.UTF8Encoding(false));
        }

        public void OpenFile(string relativePath)
        {
            ThreadHelper.JoinableTaskFactory.Run(async () =>
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                var root = SolutionDirectory();
                if (string.IsNullOrEmpty(root)) return;
                var full = Path.Combine(root, relativePath.Replace('/', Path.DirectorySeparatorChar));
                try
                {
                    _dte.ItemOperations.OpenFile(full);
                }
                catch
                {
                }
            });
        }
    }
}
