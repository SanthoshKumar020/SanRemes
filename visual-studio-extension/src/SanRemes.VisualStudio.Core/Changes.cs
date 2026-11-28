using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace SanRemes.VisualStudio.Core
{
    public sealed class TrackedFile
    {
        public string RelativePath { get; set; }
        public string Hash { get; set; }
        public string Content { get; set; }
        public bool IsText { get; set; }
    }

    public sealed class WorkspaceSnapshot
    {
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public List<TrackedFile> Files { get; set; } = new List<TrackedFile>();
    }

    public sealed class FileChange
    {
        public string RelativePath { get; set; }
        public ChangeKind Kind { get; set; }
    }

    public enum ChangeKind
    {
        Added,
        Modified,
        Deleted,
    }

    public sealed class Checkpoint
    {
        public string Id { get; set; } = Guid.NewGuid().ToString("N");
        public string ThreadId { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public string Label { get; set; }
        public List<TrackedFile> Files { get; set; } = new List<TrackedFile>();
    }

    public static class Changes
    {
        public const int MaxTextBytes = 1024 * 1024;
        public const int MaxCheckpointsPerThread = 8;

        public static string Sha256Hex(byte[] bytes)
        {
            using (var sha = SHA256.Create())
            {
                var hash = sha.ComputeHash(bytes);
                var builder = new StringBuilder(hash.Length * 2);
                foreach (var b in hash) builder.Append(b.ToString("x2"));
                return builder.ToString();
            }
        }

        private static bool LooksText(byte[] bytes)
        {
            var sample = bytes.Take(4096).ToArray();
            return !sample.Any(b => b == 0);
        }

        // .NET reports FIFOs, sockets and devices as FileAttributes.Normal, and
        // opening one for read blocks forever (a FIFO waits for a writer). On
        // Linux, stat(2) is the only reliable regular-file check; Windows named
        // pipes never appear as files, so no check is needed there.
        private static bool IsRegularFile(string path)
        {
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Linux)) return true;
            try
            {
                if (LinuxStat(path, out var info) != 0) return true;
                return (info.st_mode & 0xF000) == 0x8000;
            }
            catch
            {
                return true;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct LinuxStatInfo
        {
            public ulong st_dev;
            public ulong st_ino;
            public ulong st_nlink;
            public uint st_mode;
            public uint st_uid;
            public uint st_gid;
            public int __pad0;
            public ulong st_rdev;
            public long st_size;
            public long st_blksize;
            public long st_blocks;
            public long st_atime;
            public ulong st_atime_nsec;
            public long st_mtime;
            public ulong st_mtime_nsec;
            public long st_ctime;
            public ulong st_ctime_nsec;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 3)]
            public long[] __unused;
        }

        [DllImport("libc", EntryPoint = "stat", SetLastError = true)]
        private static extern int LinuxStat(string path, out LinuxStatInfo buf);

        public static WorkspaceSnapshot Snapshot(string workspaceRoot)
        {
            var snapshot = new WorkspaceSnapshot();
            if (string.IsNullOrEmpty(workspaceRoot) || !Directory.Exists(workspaceRoot)) return snapshot;
            var root = new DirectoryInfo(workspaceRoot);
            foreach (var file in root.EnumerateFiles("*", SearchOption.AllDirectories))
            {
                var relative = GetRelativePath(workspaceRoot, file.FullName);
                if (relative.StartsWith(".git" + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                    || relative.StartsWith(".vs" + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                    || relative.StartsWith("bin" + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                    || relative.StartsWith("obj" + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                    || relative == ".git" || relative == ".vs" || relative == "bin" || relative == "obj")
                    continue;
                if (!IsRegularFile(file.FullName)) continue;
                byte[] bytes;
                try
                {
                    bytes = File.ReadAllBytes(file.FullName);
                }
                catch
                {
                    continue;
                }
                var isText = bytes.Length <= MaxTextBytes && LooksText(bytes);
                snapshot.Files.Add(new TrackedFile
                {
                    RelativePath = relative,
                    Hash = Sha256Hex(bytes),
                    Content = isText ? Encoding.UTF8.GetString(bytes) : null,
                    IsText = isText,
                });
            }
            return snapshot;
        }

        public static string GetRelativePath(string root, string fullPath)
        {
            var rootUri = new Uri(EnsureTrailingSeparator(Path.GetFullPath(root)));
            var fileUri = new Uri(Path.GetFullPath(fullPath));
            return Uri.UnescapeDataString(rootUri.MakeRelativeUri(fileUri).ToString())
                .Replace('/', Path.DirectorySeparatorChar);
        }

        private static string EnsureTrailingSeparator(string path)
        {
            return path.EndsWith(Path.DirectorySeparatorChar.ToString(), StringComparison.Ordinal)
                ? path : path + Path.DirectorySeparatorChar;
        }

        public static List<FileChange> Diff(WorkspaceSnapshot before, WorkspaceSnapshot after)
        {
            var changes = new List<FileChange>();
            var beforeMap = before.Files.ToDictionary(f => f.RelativePath, StringComparer.OrdinalIgnoreCase);
            var afterMap = after.Files.ToDictionary(f => f.RelativePath, StringComparer.OrdinalIgnoreCase);
            foreach (var file in after.Files)
            {
                if (!beforeMap.TryGetValue(file.RelativePath, out var oldFile))
                    changes.Add(new FileChange { RelativePath = file.RelativePath, Kind = ChangeKind.Added });
                else if (!string.Equals(oldFile.Hash, file.Hash, StringComparison.Ordinal))
                    changes.Add(new FileChange { RelativePath = file.RelativePath, Kind = ChangeKind.Modified });
            }
            foreach (var file in before.Files)
            {
                if (!afterMap.ContainsKey(file.RelativePath))
                    changes.Add(new FileChange { RelativePath = file.RelativePath, Kind = ChangeKind.Deleted });
            }
            return changes;
        }

        public static Checkpoint MakeCheckpoint(string threadId, string label, WorkspaceSnapshot snapshot)
        {
            return new Checkpoint
            {
                ThreadId = threadId,
                Label = label,
                Files = snapshot.Files.Select(f => new TrackedFile
                {
                    RelativePath = f.RelativePath,
                    Hash = f.Hash,
                    Content = f.Content,
                    IsText = f.IsText,
                }).ToList(),
            };
        }

        public static void Restore(Checkpoint checkpoint, string workspaceRoot, out List<string> restored, out List<string> skipped)
        {
            restored = new List<string>();
            skipped = new List<string>();
            foreach (var file in checkpoint.Files)
            {
                var target = Path.Combine(workspaceRoot, file.RelativePath);
                if (!file.IsText || file.Content == null)
                {
                    skipped.Add(file.RelativePath);
                    continue;
                }
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    File.WriteAllText(target, file.Content, new UTF8Encoding(false));
                    restored.Add(file.RelativePath);
                }
                catch
                {
                    skipped.Add(file.RelativePath);
                }
            }
        }
    }
}
