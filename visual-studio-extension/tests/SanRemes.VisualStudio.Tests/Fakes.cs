using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio.Tests
{
    internal sealed class FakeHttpHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _respond;

        public FakeHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> respond)
        {
            _respond = respond;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            return Task.FromResult(_respond(request));
        }

        public static HttpResponseMessage Json(HttpStatusCode status, string json)
        {
            return new HttpResponseMessage(status)
            {
                Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json"),
            };
        }
    }

    internal sealed class DictionaryStore : IKeyValueStore
    {
        private readonly Dictionary<string, string> _data = new Dictionary<string, string>();

        public string Get(string key)
        {
            return _data.TryGetValue(key, out var value) ? value : null;
        }

        public void Set(string key, string value)
        {
            _data[key] = value;
        }
    }

    internal sealed class FakeKeyStore : IKeyStore
    {
        private readonly Dictionary<string, string> _keys = new Dictionary<string, string>();

        public bool TryRead(string botId, out string key)
        {
            return _keys.TryGetValue(botId ?? "", out key);
        }

        public bool TryWrite(string botId, string key)
        {
            _keys[botId ?? ""] = key;
            return true;
        }

        public bool TryDelete(string botId)
        {
            return _keys.Remove(botId ?? "");
        }
    }

    internal sealed class FakeSolution : IOpenSolution
    {
        public string WorkspaceRoot { get; set; }
        public List<string> WorkspaceFolders { get; set; } = new List<string>();
        public string OpenFilePath { get; set; } = "";
        public string OpenFileContent { get; set; } = "";
        public string SelectionText { get; set; } = "";
        public string ProblemsText { get; set; } = "";

        private readonly Dictionary<string, string> _files = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        public string ReadFile(string relativePath)
        {
            if (_files.TryGetValue(relativePath, out var content)) return content;
            if (!string.IsNullOrEmpty(WorkspaceRoot))
            {
                var full = Path.Combine(WorkspaceRoot, relativePath.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(full)) return File.ReadAllText(full);
            }
            return null;
        }

        public void WriteFile(string relativePath, string content)
        {
            _files[relativePath] = content;
            if (!string.IsNullOrEmpty(WorkspaceRoot))
            {
                var full = Path.Combine(WorkspaceRoot, relativePath.Replace('/', Path.DirectorySeparatorChar));
                Directory.CreateDirectory(Path.GetDirectoryName(full));
                File.WriteAllText(full, content);
            }
        }

        public List<string> OpenedFiles { get; } = new List<string>();

        public void OpenFile(string relativePath)
        {
            OpenedFiles.Add(relativePath);
        }
    }

    internal sealed class FakeDiffViewer : IDiffViewer
    {
        public List<(string Path, string Before, string After)> Diffs { get; } = new List<(string, string, string)>();

        public void ShowDiff(string relativePath, string beforeContent, string afterContent)
        {
            Diffs.Add((relativePath, beforeContent, afterContent));
        }
    }

    internal sealed class FakeTerminal : ITerminal
    {
        public List<string> Lines { get; } = new List<string>();
        public List<(string Command, string WorkingDirectory)> Commands { get; } = new List<(string, string)>();

        public void WriteLine(string text)
        {
            Lines.Add(text);
        }

        public void RunCommand(string command, string workingDirectory)
        {
            Commands.Add((command, workingDirectory));
        }
    }

    internal sealed class FakePicker : IFilePicker
    {
        public string VideoFile { get; set; }
        public string DocumentFile { get; set; }
        public string SaveFile { get; set; }

        public string PickVideoFile() => VideoFile;
        public string PickDocumentFile() => DocumentFile;
        public string PickSaveFile(string defaultFileName, string filter) => SaveFile;
    }

    internal sealed class FakeProcessRunner : IProcessRunner
    {
        public Func<string, string, (int, string)> Respond { get; set; }
        public List<(string File, string Args)> Calls { get; } = new List<(string, string)>();

        public (int ExitCode, string Output) Run(string fileName, string arguments)
        {
            Calls.Add((fileName, arguments));
            if (Respond != null) return Respond(fileName, arguments);
            return (0, "");
        }
    }
}
