using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace SanRemes.VisualStudio.Core
{
    public sealed class EditProposal
    {
        public string Path { get; }
        public string Content { get; }

        public EditProposal(string path, string content)
        {
            Path = path;
            Content = content;
        }
    }

    public sealed class ShellCommand
    {
        public string Command { get; }

        public ShellCommand(string command)
        {
            Command = command;
        }
    }

    public static class Edits
    {
        private static readonly Regex FencePattern = new Regex("^```([^\\s`\\r\\n]*)\\s*(.*)$");

        public static bool IsSafeRelativePath(string value)
        {
            if (string.IsNullOrEmpty(value)) return false;
            if (value.StartsWith("/", StringComparison.Ordinal) || value.StartsWith("\\", StringComparison.Ordinal)) return false;
            if (Regex.IsMatch(value, "^[A-Za-z]:")) return false;
            foreach (var part in value.Split('/', '\\'))
            {
                if (part == "" || part == "." || part == "..") return false;
            }
            return true;
        }

        public static List<EditProposal> ParseEditBlocks(string reply)
        {
            var proposals = new List<EditProposal>();
            var lines = (reply ?? "").Replace("\r\n", "\n").Split('\n');
            var i = 0;
            while (i < lines.Length)
            {
                var open = FencePattern.Match(lines[i]);
                if (open.Success && open.Groups[1].Value.StartsWith("edit:", StringComparison.Ordinal))
                {
                    var blockPath = open.Groups[1].Value.Substring("edit:".Length).Trim();
                    var content = new List<string>();
                    i += 1;
                    while (i < lines.Length && lines[i].Trim() != "```")
                    {
                        content.Add(lines[i]);
                        i += 1;
                    }
                    if (i < lines.Length && !string.IsNullOrEmpty(blockPath) && IsSafeRelativePath(blockPath))
                        proposals.Add(new EditProposal(blockPath, string.Join("\n", content)));
                }
                i += 1;
            }
            return proposals;
        }

        public static List<ShellCommand> ParseShellBlocks(string reply)
        {
            var commands = new List<ShellCommand>();
            var lines = (reply ?? "").Replace("\r\n", "\n").Split('\n');
            var i = 0;
            while (i < lines.Length)
            {
                var open = FencePattern.Match(lines[i]);
                if (open.Success && open.Groups[1].Value == "shell")
                {
                    var body = new List<string>();
                    i += 1;
                    while (i < lines.Length && lines[i].Trim() != "```")
                    {
                        body.Add(lines[i]);
                        i += 1;
                    }
                    var command = string.Join("\n", body).Trim();
                    if (!string.IsNullOrEmpty(command)) commands.Add(new ShellCommand(command));
                }
                i += 1;
            }
            return commands;
        }
    }
}
