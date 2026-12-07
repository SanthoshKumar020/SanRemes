using System.Collections.Generic;
using SanRemes.VisualStudio.Core;
using Xunit;

namespace SanRemes.VisualStudio.Tests
{
    public sealed class ContextSlashSessionsTests
    {
        [Fact]
        public void ParseMentions()
        {
            var mentions = Context.ParseMentions("Fix @src/Program.cs:12-20 and @README.md please");
            Assert.Equal(2, mentions.Count);
            Assert.Equal("src/Program.cs", mentions[0].Path);
            Assert.Equal(12, mentions[0].StartLine);
            Assert.Equal(20, mentions[0].EndLine);
            Assert.Equal("README.md", mentions[1].Path);
            Assert.Null(mentions[1].StartLine);
        }

        [Fact]
        public void SliceLines()
        {
            var content = "one\ntwo\nthree\nfour";
            Assert.Equal("two\nthree", Context.SliceLines(content, 2, 3));
            Assert.Equal(content, Context.SliceLines(content, null, null));
        }

        [Fact]
        public void ComposeMessageKeepsUnderLimit()
        {
            var parts = new ContextParts { OpenFile = "a.cs", OpenContent = new string('x', 5000) };
            var (message, attached) = Context.ComposeMessage("hello", parts, includeFormatNote: true);
            Assert.True(attached);
            Assert.True(message.Length <= 20000);
            Assert.Contains("[Visual Studio context]", message);
        }

        [Fact]
        public void ResolveMentions()
        {
            var (resolved, missing, truncated) = Context.ResolveMentions(
                new List<Mention> { new Mention { Path = "a.cs" }, new Mention { Path = "gone.cs" } },
                new List<string> { "/root" },
                path => path == "/root/a.cs" ? "line1\nline2" : null);
            Assert.Single(resolved);
            Assert.Equal("a.cs", resolved[0].ResolvedPath);
            Assert.Equal(new[] { "gone.cs" }, missing);
            Assert.Empty(truncated);
        }

        [Fact]
        public void ParseSlash()
        {
            var parsed = Slash.ParseSlash("/plan");
            Assert.NotNull(parsed);
            Assert.Equal("plan", parsed.Value.Name);
            Assert.Equal("", parsed.Value.Args);
            var withArgs = Slash.ParseSlash("  /mode always  ");
            Assert.Equal("mode", withArgs.Value.Name);
            Assert.Equal("always", withArgs.Value.Args);
            Assert.Null(Slash.ParseSlash("hello /plan"));
            Assert.Null(Slash.ParseSlash("/"));
            Assert.True(Slash.IsKnownSlash("doc"));
            Assert.False(Slash.IsKnownSlash("dance"));
            Assert.Contains("/help — List these commands", Slash.HelpText());
        }

        [Fact]
        public void SessionStoreRoundTrip()
        {
            var store = new DictionaryStore();
            var sessions = new SessionStore(store);
            var record = new SessionRecord
            {
                ThreadId = "th-1",
                BotId = "bot-1",
                UpdatedAt = 1,
                Entries = new List<ChatEntry>
                {
                    new ChatEntry { Role = ChatRole.User, Text = "first message here" },
                    new ChatEntry { Role = ChatRole.Bot, Text = "reply" },
                },
            };
            sessions.Save(record);
            var listed = sessions.List();
            Assert.Single(listed);
            Assert.Equal("first message here", listed[0].Title);
            Assert.Equal(2, listed[0].Entries.Count);
            sessions.Remove("th-1");
            Assert.Empty(sessions.List());
        }

        [Fact]
        public void SessionTitleTruncates()
        {
            var entries = new List<ChatEntry>
            {
                new ChatEntry { Role = ChatRole.User, Text = new string('a', 100) },
            };
            Assert.Equal(58, SessionStore.SessionTitle(entries).Length);
        }
    }
}
