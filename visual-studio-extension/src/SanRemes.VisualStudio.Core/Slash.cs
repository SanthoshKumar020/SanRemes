using System;
using System.Text.RegularExpressions;

namespace SanRemes.VisualStudio.Core
{
    public sealed class SlashCommandInfo
    {
        public string Name { get; }
        public string Description { get; }

        public SlashCommandInfo(string name, string description)
        {
            Name = name;
            Description = description;
        }
    }

    public static class Slash
    {
        public static readonly SlashCommandInfo[] Commands =
        {
            new SlashCommandInfo("new", "Start a new chat"),
            new SlashCommandInfo("plan", "Toggle plan mode: the bot plans, you approve, then it builds"),
            new SlashCommandInfo("clear", "Clear this chat's messages (the thread stays on the server)"),
            new SlashCommandInfo("history", "Pick an earlier chat to reopen"),
            new SlashCommandInfo("model", "Show which bot and model answer, and switch bots"),
            new SlashCommandInfo("mode", "Pick the permission mode: Ask, Always allow, or Full control"),
            new SlashCommandInfo("doc", "Make a PDF or Word document from this chat"),
            new SlashCommandInfo("usage", "Show the connection, the thread, and the call limit"),
            new SlashCommandInfo("retry", "Retry the connection to SanRemes"),
            new SlashCommandInfo("help", "List these commands"),
        };

        public static string HelpText()
        {
            var lines = new string[Commands.Length];
            for (var i = 0; i < Commands.Length; i++)
                lines[i] = "/" + Commands[i].Name + " — " + Commands[i].Description;
            return string.Join("\n", lines);
        }

        private static readonly Regex SlashPattern = new Regex(@"^\/([A-Za-z][A-Za-z0-9_-]*)(?:\s+(.*))?$",
            RegexOptions.Singleline);

        public static (string Name, string Args)? ParseSlash(string text)
        {
            var match = SlashPattern.Match((text ?? "").TrimStart());
            if (!match.Success) return null;
            return (match.Groups[1].Value.ToLowerInvariant(), (match.Groups[2].Value ?? "").Trim());
        }

        public static bool IsKnownSlash(string name)
        {
            foreach (var command in Commands)
            {
                if (string.Equals(command.Name, name, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }
    }
}
