using System.Text.RegularExpressions;

namespace SanRemes.VisualStudio.Core
{
    public enum PermissionMode
    {
        Ask,
        Always,
        Full,
    }

    public sealed class PermissionModeInfo
    {
        public PermissionMode Mode { get; }
        public string Label { get; }
        public string Description { get; }

        public PermissionModeInfo(PermissionMode mode, string label, string description)
        {
            Mode = mode;
            Label = label;
            Description = description;
        }
    }

    public static class Permissions
    {
        public static readonly PermissionModeInfo[] Modes =
        {
            new PermissionModeInfo(PermissionMode.Ask, "Ask",
                "Every edit and every command asks first, with an Apply or Run button."),
            new PermissionModeInfo(PermissionMode.Always, "Always allow",
                "File edits apply themselves; commands still ask. Everything is checkpointed and undoable."),
            new PermissionModeInfo(PermissionMode.Full, "Full control",
                "Edits and commands run without asking. Dangerous commands still ask. Use only in a folder you can afford to rebuild."),
        };

        public static PermissionModeInfo Info(PermissionMode mode)
        {
            foreach (var entry in Modes)
            {
                if (entry.Mode == mode) return entry;
            }
            return Modes[0];
        }

        public static PermissionMode Parse(object value)
        {
            if (value is string text)
            {
                if (text == "always") return PermissionMode.Always;
                if (text == "full") return PermissionMode.Full;
            }
            return PermissionMode.Ask;
        }

        public static bool ModeAllowsEdit(PermissionMode mode)
        {
            return mode != PermissionMode.Ask;
        }

        public static bool ModeAllowsShell(PermissionMode mode)
        {
            return mode == PermissionMode.Full;
        }

        private static readonly Regex[] DestructiveWords =
        {
            new Regex(@"\brm\s+[^|;&\n]*-[a-z]*r[a-z]*\b", RegexOptions.IgnoreCase),
            new Regex(@"\b(format|mkfs|fdisk|diskpart)\b", RegexOptions.IgnoreCase),
            new Regex(@"\b(del|rmdir)\s+\/[sq]\b", RegexOptions.IgnoreCase),
            new Regex(@"\b(shutdown|reboot|halt|poweroff)\b", RegexOptions.IgnoreCase),
            new Regex(@"\b(chmod|chown)\s+.*\s(\/|\/etc|\/usr|\/var)\b", RegexOptions.IgnoreCase),
            new Regex(@">\s*~\/(?:\.bashrc|\.zshrc|\.profile)\b"),
            new Regex(@"\bgit\s+(push\s+--force|reset\s+--hard|clean\s+-[a-z]*f[a-z]*)\b", RegexOptions.IgnoreCase),
            new Regex(@"\b(drop\s+database|drop\s+table)\b", RegexOptions.IgnoreCase),
        };

        public static bool IsDestructiveShell(string command)
        {
            if (command == null) return false;
            var normalized = Regex.Replace(command, @"\s+", " ").Trim();
            foreach (var pattern in DestructiveWords)
            {
                if (pattern.IsMatch(normalized)) return true;
            }
            return false;
        }

        public static string PermissionModeLine(PermissionMode mode)
        {
            if (mode == PermissionMode.Ask)
                return "Panel permission mode: Ask — I approve every edit and command you propose before it runs.";
            if (mode == PermissionMode.Always)
                return "Panel permission mode: Always allow — file edits you propose are applied automatically (checkpointed, undoable); shell commands still wait for my click.";
            return "Panel permission mode: Full control — file edits and shell commands you propose run without asking; dangerous commands still wait for my click.";
        }
    }
}
