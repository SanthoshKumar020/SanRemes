using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

namespace SanRemes.VisualStudio.Core
{
    public sealed class Mention
    {
        public string Path { get; set; }
        public int? StartLine { get; set; }
        public int? EndLine { get; set; }
    }

    public sealed class ContextParts
    {
        public string OpenFile { get; set; }
        public string OpenContent { get; set; }
        public string Selection { get; set; }
        public string Problems { get; set; }
        public List<ResolvedMention> Resolved { get; set; } = new List<ResolvedMention>();
    }

    public sealed class ResolvedMention
    {
        public string Path { get; set; }
        public int? StartLine { get; set; }
        public int? EndLine { get; set; }
        public string ResolvedPath { get; set; }
        public string Content { get; set; }
    }

    public static class Context
    {
        public const int MaxFileChars = 4000;
        public const int MaxTotalChars = 12000;
        public const int MaxDiagnostics = 10;

        public static readonly string EditFormatNote =
            "You are chatting from Visual Studio. When you want a file changed, answer with a fenced block " +
            "```edit:relative/path.cs\n" +
            "then the new file content in full\n" +
            "```\n" +
            "When you want a shell command run, use a fenced block ```shell. " +
            "Keep each file's content in one block, and use the workspace-relative path. " +
            "Put explanations as normal text outside the blocks. " +
            "Do not wrap the edit blocks in anything else.";

        public const string PlanInstruction =
            "Plan only: do not change any files and do not run any commands. Write a concrete step-by-step plan for this task, naming the files each step touches. End with one line: 'Ready to implement — say so and I will do it.'";

        private static readonly Regex MentionPattern = new Regex(@"(?:^|\s)@([^\s]+)");

        public static List<Mention> ParseMentions(string text)
        {
            var mentions = new List<Mention>();
            foreach (Match match in MentionPattern.Matches(text ?? ""))
            {
                var raw = match.Groups[1].Value;
                var split = raw.Split(':');
                var path = split[0];
                if (string.IsNullOrEmpty(path)) continue;
                int? start = null;
                int? end = null;
                if (split.Length > 1)
                {
                    var range = split[1].Split('-');
                    if (int.TryParse(range[0], out var startValue) && startValue > 0)
                        start = startValue;
                    if (range.Length > 1 && int.TryParse(range[1], out var endValue) && endValue > 0)
                        end = endValue;
                }
                if (end == null && split.Length > 2 && int.TryParse(split[2], out var endValue2) && endValue2 > 0)
                    end = endValue2;
                mentions.Add(new Mention { Path = path, StartLine = start, EndLine = end });
            }
            return mentions;
        }

        public static string SliceLines(string content, int? startLine, int? endLine)
        {
            if (startLine == null && endLine == null) return content;
            var lines = (content ?? "").Replace("\r\n", "\n").Split('\n');
            var from = (startLine ?? 1) - 1;
            var to = (endLine ?? lines.Length) - 1;
            from = Math.Max(0, Math.Min(from, lines.Length - 1));
            to = Math.Max(from, Math.Min(to, lines.Length - 1));
            var outLines = new List<string>();
            for (var i = from; i <= to; i++) outLines.Add(lines[i]);
            return string.Join("\n", outLines);
        }

        public static (string Text, bool Truncated) Truncate(string content, int limit)
        {
            if (content.Length <= limit) return (content, false);
            return (content.Substring(0, limit) + "\n… (truncated)", true);
        }

        public static string FormatContextBlock(ContextParts parts)
        {
            var block = new StringBuilder();
            block.Append("\n\n---\n[Visual Studio context]");
            if (!string.IsNullOrEmpty(parts.OpenFile))
            {
                block.Append("\nOpen file: ").Append(parts.OpenFile);
                if (!string.IsNullOrEmpty(parts.OpenContent))
                {
                    var (text, truncated) = Truncate(parts.OpenContent, MaxFileChars);
                    block.Append("\n```\n").Append(text).Append("\n```");
                    if (truncated) block.Append("\n(Open file truncated.)");
                }
            }
            if (!string.IsNullOrEmpty(parts.Selection))
            {
                var (text, truncated) = Truncate(parts.Selection, MaxFileChars);
                block.Append("\nSelection:\n```\n").Append(text).Append("\n```");
                if (truncated) block.Append("\n(Selection truncated.)");
            }
            if (parts.Resolved != null)
            {
                foreach (var mention in parts.Resolved)
                {
                    block.Append("\n@").Append(mention.ResolvedPath ?? mention.Path).Append(":\n```\n")
                        .Append(mention.Content ?? "").Append("\n```");
                }
            }
            if (!string.IsNullOrEmpty(parts.Problems))
            {
                block.Append("\nProblems:\n").Append(parts.Problems);
            }
            return block.ToString();
        }

        public static (string Message, bool ContextAttached) ComposeMessage(string text, ContextParts parts,
            bool planMode = false, bool includeFormatNote = false, string permissionModeLine = null)
        {
            var chunks = new List<string> { text };
            if (planMode) chunks.Add(PlanInstruction);
            if (!string.IsNullOrEmpty(permissionModeLine)) chunks.Add(permissionModeLine);
            if (includeFormatNote) chunks.Add(EditFormatNote);
            var message = string.Join("\n\n", chunks);
            var block = FormatContextBlock(parts);
            var contextAttached = block.Trim().Length > "---\n[Visual Studio context]".Length;
            if (contextAttached)
            {
                var room = 19000 - message.Length;
                if (room > 200) message += block.Substring(0, Math.Min(block.Length, room));
            }
            return (message, contextAttached);
        }

        public static (List<ResolvedMention> Resolved, List<string> Missing, List<string> Truncated) ResolveMentions(
            List<Mention> mentions, List<string> folders, Func<string, string> readFile)
        {
            var resolved = new List<ResolvedMention>();
            var missing = new List<string>();
            var truncated = new List<string>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var mention in mentions)
            {
                if (!seen.Add(mention.Path)) continue;
                string foundRelative = null;
                string foundContent = null;
                foreach (var folder in folders)
                {
                    var candidate = folder.TrimEnd('/', '\\') + "/" + mention.Path;
                    var content = readFile(candidate);
                    if (content != null)
                    {
                        foundRelative = mention.Path;
                        foundContent = content;
                        break;
                    }
                }
                if (foundContent == null)
                {
                    missing.Add(mention.Path);
                    continue;
                }
                var ranged = SliceLines(foundContent, mention.StartLine, mention.EndLine);
                var (text, wasTruncated) = Truncate(ranged, MaxFileChars);
                if (wasTruncated) truncated.Add(foundRelative);
                resolved.Add(new ResolvedMention
                {
                    Path = mention.Path,
                    StartLine = mention.StartLine,
                    EndLine = mention.EndLine,
                    ResolvedPath = foundRelative,
                    Content = text,
                });
            }
            return (resolved, missing, truncated);
        }
    }
}
