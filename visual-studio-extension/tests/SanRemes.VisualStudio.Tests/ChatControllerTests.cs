using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using SanRemes.VisualStudio.Core;
using Xunit;

namespace SanRemes.VisualStudio.Tests
{
    public sealed class ChatControllerTests : IDisposable
    {
        private readonly List<string> _tempRoots = new List<string>();

        private string NewTempRoot()
        {
            var root = Path.Combine(Path.GetTempPath(), "sanremes-vs-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            _tempRoots.Add(root);
            return root;
        }

        public void Dispose()
        {
            foreach (var root in _tempRoots)
            {
                try { Directory.Delete(root, true); } catch { }
            }
        }

        private ChatController BuildController(FakeHttpHandler handler, FakeSolution solution = null)
        {
            solution ??= new FakeSolution { WorkspaceRoot = NewTempRoot() };
            var store = new DictionaryStore();
            store.Set("sanremes.settings",
                "{\"BotApiUrl\":\"http://127.0.0.1:8800\",\"BotId\":\"bot-1\",\"PermissionMode\":\"ask\"}");
            var keys = new FakeKeyStore();
            keys.TryWrite("bot-1", "bak_test");
            return new ChatController(solution, new FakeDiffViewer(), new FakeTerminal(),
                new FakePicker(), store, keys, new FakeProcessRunner(), handler);
        }

        [Fact]
        public async Task SendAppliesReplyAndRecordsThread()
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{\"reply\":\"Done.\",\"thread\":\"th-1\"}"));
            var controller = BuildController(handler);
            await controller.SendAsync("hello", CancellationToken.None);
            Assert.Equal("th-1", controller.ThreadId);
            Assert.Equal(2, controller.Messages.Count);
            Assert.Equal(ChatRole.Bot, controller.Messages[1].Role);
            Assert.Equal("Done.", controller.Messages[1].Text);
        }

        [Fact]
        public async Task SendWithEditBlockInAskModeDoesNotAutoApply()
        {
            var reply = "Here:\n```edit:hello.txt\nHello world\n```";
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{\"reply\":" + Newtonsoft.Json.JsonConvert.SerializeObject(reply) + ",\"thread\":\"th-1\"}"));
            var solution = new FakeSolution { WorkspaceRoot = NewTempRoot() };
            var controller = BuildController(handler, solution);
            await controller.SendAsync("make a file", CancellationToken.None);
            Assert.Single(controller.Messages[1].Edits);
            Assert.Null(solution.ReadFile("hello.txt"));
            controller.ApplyEdit(controller.Messages[1].Edits[0]);
            Assert.Equal("Hello world", solution.ReadFile("hello.txt"));
        }

        [Fact]
        public async Task SendWithEditBlockInAlwaysModeAutoApplies()
        {
            var reply = "Here:\n```edit:auto.txt\nAuto\n```";
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{\"reply\":" + Newtonsoft.Json.JsonConvert.SerializeObject(reply) + ",\"thread\":\"th-1\"}"));
            var solution = new FakeSolution { WorkspaceRoot = NewTempRoot() };
            var controller = BuildController(handler, solution);
            controller.SetPermissionMode(PermissionMode.Always);
            await controller.SendAsync("make a file", CancellationToken.None);
            Assert.Equal("Auto", solution.ReadFile("auto.txt"));
        }

        [Fact]
        public async Task SendNeedsApprovalShowsNotice()
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.Accepted, "{\"thread\":\"th-1\",\"status\":\"needs_approval\"}"));
            var controller = BuildController(handler);
            await controller.SendAsync("do it", CancellationToken.None);
            Assert.Contains(controller.Messages, m => m.Role == ChatRole.Notice && m.Text.Contains("desktop app"));
        }

        [Fact]
        public async Task SendUnreachableShowsError()
        {
            var handler = new FakeHttpHandler(_ => throw new HttpRequestException("down"));
            var controller = BuildController(handler);
            await controller.SendAsync("hello", CancellationToken.None);
            Assert.Contains(controller.Messages, m => m.Role == ChatRole.Error);
        }

        [Fact]
        public async Task SlashHelpAndMode()
        {
            var controller = BuildController(new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{}")));
            await controller.HandleSlashAsync("help", "", CancellationToken.None);
            Assert.Contains(controller.Messages, m => m.Text.Contains("/plan"));
            await controller.HandleSlashAsync("mode", "full", CancellationToken.None);
            Assert.Equal(PermissionMode.Full, controller.PermissionMode);
            await controller.HandleSlashAsync("plan", "", CancellationToken.None);
            Assert.True(controller.PlanMode);
            await controller.HandleSlashAsync("bogus", "", CancellationToken.None);
            Assert.Contains(controller.Messages, m => m.Text.Contains("Unknown command"));
        }

        [Fact]
        public void DestructiveShellAlwaysAsksEvenInFullMode()
        {
            var controller = BuildController(new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{}")));
            controller.SetPermissionMode(PermissionMode.Full);
            var terminal = new FakeTerminal();
            var solution = new FakeSolution { WorkspaceRoot = NewTempRoot() };
            var store = new DictionaryStore();
            store.Set("sanremes.settings",
                "{\"BotApiUrl\":\"http://127.0.0.1:8800\",\"BotId\":\"bot-1\",\"PermissionMode\":\"full\"}");
            var keys = new FakeKeyStore();
            keys.TryWrite("bot-1", "bak_test");
            var full = new ChatController(solution, new FakeDiffViewer(), terminal,
                new FakePicker(), store, keys, new FakeProcessRunner(),
                new FakeHttpHandler(_ => FakeHttpHandler.Json(HttpStatusCode.OK, "{}")));
            full.RunShell(new ShellCommand("rm -rf /tmp/x"));
            Assert.Empty(terminal.Commands);
            Assert.Contains(full.Messages, m => m.Text.Contains("destructive"));
            full.RunShell(new ShellCommand("dotnet build"));
            Assert.Single(terminal.Commands);
        }

        [Fact]
        public void UndoRestoresCheckpoint()
        {
            var root = Path.Combine(Path.GetTempPath(), "sanremes-vs-undo-" + System.Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            try
            {
                File.WriteAllText(Path.Combine(root, "a.txt"), "before");
                var solution = new FakeSolution { WorkspaceRoot = root };
                var controller = BuildController(new FakeHttpHandler(_ =>
                    FakeHttpHandler.Json(HttpStatusCode.OK, "{}")), solution);
                var before = Changes.Snapshot(root);
                File.WriteAllText(Path.Combine(root, "a.txt"), "after");
                var after = Changes.Snapshot(root);
                Assert.Single(Changes.Diff(before, after));
                var checkpoint = Changes.MakeCheckpoint("th-1", "before", before);
                Changes.Restore(checkpoint, root, out var restored, out _);
                Assert.Contains("a.txt", restored);
                Assert.Equal("before", File.ReadAllText(Path.Combine(root, "a.txt")));
            }
            finally
            {
                Directory.Delete(root, true);
            }
        }
    }
}
