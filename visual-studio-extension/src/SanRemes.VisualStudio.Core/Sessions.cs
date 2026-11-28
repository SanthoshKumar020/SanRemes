using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Newtonsoft.Json;

namespace SanRemes.VisualStudio.Core
{
    public enum ChatRole
    {
        User,
        Bot,
        Notice,
        Error,
    }

    public sealed class ChatEntry
    {
        public ChatRole Role { get; set; }
        public string Text { get; set; }
    }

    public sealed class SessionRecord
    {
        public string ThreadId { get; set; }
        public string BotId { get; set; }
        public string Title { get; set; }
        public long UpdatedAt { get; set; }
        public List<ChatEntry> Entries { get; set; } = new List<ChatEntry>();
    }

    public interface IKeyValueStore
    {
        string Get(string key);
        void Set(string key, string value);
    }

    public sealed class SessionStore
    {
        public const string SessionsKey = "sanremes.sessions";
        public const int MaxSessions = 20;
        public const int MaxEntriesPerSession = 200;

        private readonly IKeyValueStore _store;

        public SessionStore(IKeyValueStore store)
        {
            _store = store ?? throw new ArgumentNullException(nameof(store));
        }

        public static string SessionTitle(List<ChatEntry> entries)
        {
            string text = "New chat";
            foreach (var entry in entries)
            {
                if (entry.Role == ChatRole.User)
                {
                    text = entry.Text ?? "New chat";
                    break;
                }
            }
            text = Regex.Replace(text, @"\s+", " ").Trim();
            return text.Length > 60 ? text.Substring(0, 57) + "…" : text;
        }

        public List<SessionRecord> List()
        {
            var raw = _store.Get(SessionsKey);
            if (string.IsNullOrEmpty(raw)) return new List<SessionRecord>();
            try
            {
                var records = JsonConvert.DeserializeObject<List<SessionRecord>>(raw);
                if (records == null) return new List<SessionRecord>();
                records.RemoveAll(r => r == null || string.IsNullOrEmpty(r.ThreadId) || r.Entries == null);
                return records;
            }
            catch (JsonException)
            {
                return new List<SessionRecord>();
            }
        }

        public void Save(SessionRecord record)
        {
            if (record == null) throw new ArgumentNullException(nameof(record));
            var trimmed = new SessionRecord
            {
                ThreadId = record.ThreadId,
                BotId = record.BotId,
                Title = string.IsNullOrEmpty(record.Title) ? SessionTitle(record.Entries) : record.Title,
                UpdatedAt = record.UpdatedAt,
                Entries = record.Entries.Count > MaxEntriesPerSession
                    ? record.Entries.GetRange(record.Entries.Count - MaxEntriesPerSession, MaxEntriesPerSession)
                    : new List<ChatEntry>(record.Entries),
            };
            var rest = List();
            rest.RemoveAll(r => r.ThreadId == record.ThreadId);
            var next = new List<SessionRecord> { trimmed };
            next.AddRange(rest);
            if (next.Count > MaxSessions) next.RemoveRange(MaxSessions, next.Count - MaxSessions);
            _store.Set(SessionsKey, JsonConvert.SerializeObject(next));
        }

        public void Remove(string threadId)
        {
            var rest = List();
            rest.RemoveAll(r => r.ThreadId == threadId);
            _store.Set(SessionsKey, JsonConvert.SerializeObject(rest));
        }
    }
}
