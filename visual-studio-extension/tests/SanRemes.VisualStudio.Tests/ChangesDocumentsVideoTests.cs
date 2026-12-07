using System;
using System.IO;
using SanRemes.VisualStudio.Core;
using Xunit;

namespace SanRemes.VisualStudio.Tests
{
    public sealed class ChangesDocumentsVideoTests
    {
        [Fact]
        public void SnapshotDiffRestore()
        {
            var root = Path.Combine(Path.GetTempPath(), "sanremes-vs-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            try
            {
                File.WriteAllText(Path.Combine(root, "a.txt"), "one");
                File.WriteAllText(Path.Combine(root, "b.txt"), "two");
                var before = Changes.Snapshot(root);
                File.WriteAllText(Path.Combine(root, "a.txt"), "ONE");
                File.Delete(Path.Combine(root, "b.txt"));
                File.WriteAllText(Path.Combine(root, "c.txt"), "three");
                var after = Changes.Snapshot(root);
                var diff = Changes.Diff(before, after);
                Assert.Equal(3, diff.Count);
                var checkpoint = Changes.MakeCheckpoint("th-1", "before", before);
                Changes.Restore(checkpoint, root, out var restored, out var skipped);
                Assert.Contains("a.txt", restored);
                Assert.Contains("b.txt", restored);
                Assert.Empty(skipped);
                Assert.Equal("one", File.ReadAllText(Path.Combine(root, "a.txt")));
                Assert.Equal("two", File.ReadAllText(Path.Combine(root, "b.txt")));
            }
            finally
            {
                Directory.Delete(root, true);
            }
        }

        [Fact]
        public void SnapshotSkipsFifo()
        {
            if (!System.Runtime.InteropServices.RuntimeInformation.IsOSPlatform(System.Runtime.InteropServices.OSPlatform.Linux))
                return;
            var root = Path.Combine(Path.GetTempPath(), "sanremes-vs-fifo-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            try
            {
                File.WriteAllText(Path.Combine(root, "real.txt"), "real");
                Assert.Equal(0, Mkfifo(Path.Combine(root, "pipe"), 0x1A4));
                var task = System.Threading.Tasks.Task.Run(() => Changes.Snapshot(root));
                Assert.True(task.Wait(TimeSpan.FromSeconds(10)), "Snapshot hung reading the FIFO.");
                var snapshot = task.Result;
                Assert.Single(snapshot.Files);
                Assert.Equal("real.txt", snapshot.Files[0].RelativePath);
            }
            finally
            {
                Directory.Delete(root, true);
            }
        }

        [System.Runtime.InteropServices.DllImport("libc", EntryPoint = "mkfifo", SetLastError = true)]
        private static extern int Mkfifo(string path, uint mode);

        [Fact]
        public void MarkdownToBlocksAndBack()
        {
            var markdown = "# Title\n\nSome text.\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```csharp\nvar x = 1;\n```";
            var blocks = Documents.MarkdownToBlocks(markdown);
            Assert.Equal(DocBlockKind.Heading, blocks[0].Kind);
            Assert.Equal("Title", blocks[0].Text);
            Assert.Equal(DocBlockKind.Paragraph, blocks[1].Kind);
            Assert.Equal(DocBlockKind.Bullet, blocks[2].Kind);
            Assert.Equal(2, blocks[2].Items.Count);
            var table = blocks[3];
            Assert.Equal(DocBlockKind.Table, table.Kind);
            Assert.Equal(new[] { "A", "B" }, table.Headers);
            Assert.Single(table.Rows);
            Assert.Equal(DocBlockKind.Code, blocks[4].Kind);
            Assert.Contains("var x = 1;", blocks[4].Text);
            var plain = Documents.BlocksToPlainText(blocks);
            Assert.Contains("# Title", plain);
            Assert.Contains("| 1 | 2 |", plain);
        }

        [Fact]
        public void DocxRoundTrip()
        {
            var blocks = Documents.MarkdownToBlocks("# Hello\n\nWorld.\n\n- a\n- b");
            var bytes = Documents.GenerateDocxBytes(blocks);
            Assert.True(bytes.Length > 100);
            var text = Documents.ExtractDocxText(bytes);
            Assert.Contains("Hello", text);
            Assert.Contains("World.", text);
            Assert.Contains("a", text);
        }

        [Fact]
        public void PdfRoundTrip()
        {
            var blocks = Documents.MarkdownToBlocks("# Hello\n\nWorld.");
            var bytes = Documents.GeneratePdfBytes(blocks);
            Assert.True(bytes.Length > 100);
            var text = Documents.ExtractPdfText(bytes);
            Assert.Contains("Hello", text);
            Assert.Contains("World.", text);
        }

        [Fact]
        public void DocxToPdfAndBack()
        {
            var blocks = Documents.MarkdownToBlocks("# Convert me\n\nSome body text.");
            var docx = Documents.GenerateDocxBytes(blocks);
            var pdf = Documents.DocxToPdfBytes(docx);
            Assert.True(pdf.Length > 100);
            Assert.Contains("Convert me", Documents.ExtractPdfText(pdf));
            var back = Documents.PdfToDocxBytes(pdf);
            Assert.Contains("Convert me", Documents.ExtractDocxText(back));
        }

        [Fact]
        public void DocKindAndPaths()
        {
            Assert.Equal("pdf", Documents.DocKindFor("a.PDF"));
            Assert.Equal("docx", Documents.DocKindFor("a.docx"));
            Assert.Equal("doc", Documents.DocKindFor("a.doc"));
            Assert.Null(Documents.DocKindFor("a.txt"));
            var paths = Documents.FindDocPaths("see report.pdf and notes.docx in the folder");
            Assert.Equal(new[] { "report.pdf", "notes.docx" }, paths);
        }

        [Fact]
        public void VideoKeyframeTimes()
        {
            Assert.Equal(2, Video.KeyframeTimes(10).Count);
            Assert.Equal(3, Video.KeyframeTimes(30).Count);
            Assert.Equal(4, Video.KeyframeTimes(120).Count);
            Assert.Empty(Video.KeyframeTimes(0));
        }

        [Fact]
        public void FfprobeDurationParsing()
        {
            var json = "{\"format\":{\"duration\":\"42.5\"}}";
            Assert.Equal(42.5, Video.ParseFfprobeDuration(json));
            Assert.Equal(0, Video.ParseFfprobeDuration("not json"));
        }

        [Fact]
        public void VideoBriefCarriesLimitNote()
        {
            var brief = Video.VideoBrief(
                new VideoInfo { DurationSeconds = 30, SizeBytes = 1024 * 1024, Extension = ".mp4" },
                new System.Collections.Generic.List<string> { "frame-1.png" }, "clip.mp4");
            Assert.Contains("cannot watch the video", brief);
            Assert.Contains("clip.mp4", brief);
        }

        [Fact]
        public void SettingsStoreRoundTrip()
        {
            var root = Path.Combine(Path.GetTempPath(), "sanremes-vs-settings-" + Guid.NewGuid().ToString("N"));
            try
            {
                var file = Path.Combine(root, "settings.json");
                var store = new JsonFileStore(file);
                var settings = new SettingsStore(store);
                var loaded = settings.Load();
                Assert.Equal("http://127.0.0.1:8800", loaded.BotApiUrl);
                loaded.BotId = "bot-9";
                loaded.PermissionMode = "full";
                settings.Save(loaded);
                var reloaded = settings.Load();
                Assert.Equal("bot-9", reloaded.BotId);
                Assert.Equal("full", reloaded.PermissionMode);
            }
            finally
            {
                if (Directory.Exists(root)) Directory.Delete(root, true);
            }
        }

        [Fact]
        public void CredentialStoreTargetFormat()
        {
            Assert.Equal("SanRemes:bot-api-key:bot-1", CredentialStore.KeyTarget("bot-1"));
        }

        [Fact]
        public void CredentialStoreFailsSoftOffWindows()
        {
            if (Environment.OSVersion.Platform == PlatformID.Win32NT) return;
            var store = new CredentialStore();
            Assert.False(store.TryWrite("bot-1", "bak_test"));
            Assert.False(store.TryRead("bot-1", out _));
            Assert.False(store.TryDelete("bot-1"));
        }
    }
}
