using SanRemes.VisualStudio.Core;
using Xunit;

namespace SanRemes.VisualStudio.Tests
{
    public sealed class PermissionsEditsTests
    {
        [Theory]
        [InlineData("ask", PermissionMode.Ask)]
        [InlineData("always", PermissionMode.Always)]
        [InlineData("full", PermissionMode.Full)]
        [InlineData("bogus", PermissionMode.Ask)]
        [InlineData(null, PermissionMode.Ask)]
        public void ParseMode(object value, PermissionMode expected)
        {
            Assert.Equal(expected, Permissions.Parse(value));
        }

        [Fact]
        public void ModeGates()
        {
            Assert.False(Permissions.ModeAllowsEdit(PermissionMode.Ask));
            Assert.True(Permissions.ModeAllowsEdit(PermissionMode.Always));
            Assert.True(Permissions.ModeAllowsEdit(PermissionMode.Full));
            Assert.False(Permissions.ModeAllowsShell(PermissionMode.Ask));
            Assert.False(Permissions.ModeAllowsShell(PermissionMode.Always));
            Assert.True(Permissions.ModeAllowsShell(PermissionMode.Full));
        }

        [Theory]
        [InlineData("rm -rf /tmp/x", true)]
        [InlineData("rm -r node_modules", true)]
        [InlineData("git push --force", true)]
        [InlineData("git reset --hard HEAD", true)]
        [InlineData("DROP TABLE users", true)]
        [InlineData("drop database prod", true)]
        [InlineData("echo hi > ~/.bashrc", true)]
        [InlineData("format C:", true)]
        [InlineData("shutdown /s", true)]
        [InlineData("git status", false)]
        [InlineData("dotnet build", false)]
        [InlineData("npm test", false)]
        [InlineData("echo hello", false)]
        [InlineData("git clean -fd", true)]
        public void DestructiveShellDetection(string command, bool expected)
        {
            Assert.Equal(expected, Permissions.IsDestructiveShell(command));
        }

        [Fact]
        public void ParseEditBlocks()
        {
            var reply = "Here is the change:\n```edit:src/Program.cs\nusing System;\n```\nAnd another:\n```edit:../escape.cs\nbad\n```\n```edit:\nempty\n```";
            var edits = Edits.ParseEditBlocks(reply);
            Assert.Single(edits);
            Assert.Equal("src/Program.cs", edits[0].Path);
            Assert.Equal("using System;", edits[0].Content);
        }

        [Fact]
        public void ParseShellBlocks()
        {
            var reply = "Run this:\n```shell\ndotnet build\n```\nThen this:\n```shell\nnpm test\n```";
            var shells = Edits.ParseShellBlocks(reply);
            Assert.Equal(2, shells.Count);
            Assert.Equal("dotnet build", shells[0].Command);
            Assert.Equal("npm test", shells[1].Command);
        }

        [Theory]
        [InlineData("src/Program.cs", true)]
        [InlineData("a/b/c.txt", true)]
        [InlineData("/absolute/path.cs", false)]
        [InlineData("../escape.cs", false)]
        [InlineData("C:\\Windows\\x.cs", false)]
        [InlineData("a//b.cs", false)]
        [InlineData("", false)]
        [InlineData("a/./b.cs", false)]
        public void SafeRelativePath(string value, bool expected)
        {
            Assert.Equal(expected, Edits.IsSafeRelativePath(value));
        }
    }
}
