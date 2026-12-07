using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace SanRemes.VisualStudio.Core
{
    public sealed class SanRemesSettings
    {
        public string BotApiUrl { get; set; } = "http://127.0.0.1:8800";
        public string BotId { get; set; } = "";
        public string PermissionMode { get; set; } = "ask";
    }

    public sealed class JsonFileStore : IKeyValueStore
    {
        private readonly string _filePath;
        private readonly object _gate = new object();

        public JsonFileStore(string filePath)
        {
            _filePath = filePath ?? throw new ArgumentNullException(nameof(filePath));
        }

        public string Get(string key)
        {
            lock (_gate)
            {
                var data = ReadAll();
                return data.TryGetValue(key, out var value) ? value : null;
            }
        }

        public void Set(string key, string value)
        {
            lock (_gate)
            {
                var data = ReadAll();
                data[key] = value;
                WriteAll(data);
            }
        }

        private Dictionary<string, string> ReadAll()
        {
            try
            {
                if (!File.Exists(_filePath)) return new Dictionary<string, string>();
                var json = File.ReadAllText(_filePath);
                var parsed = JObject.Parse(json);
                var result = new Dictionary<string, string>();
                foreach (var property in parsed.Properties())
                {
                    if (property.Value.Type == JTokenType.String)
                        result[property.Name] = property.Value.Value<string>();
                }
                return result;
            }
            catch
            {
                return new Dictionary<string, string>();
            }
        }

        private void WriteAll(Dictionary<string, string> data)
        {
            var directory = Path.GetDirectoryName(_filePath);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            File.WriteAllText(_filePath, JsonConvert.SerializeObject(data, Formatting.Indented));
        }
    }

    public sealed class SettingsStore
    {
        public const string SettingsKey = "sanremes.settings";

        private readonly IKeyValueStore _store;

        public SettingsStore(IKeyValueStore store)
        {
            _store = store ?? throw new ArgumentNullException(nameof(store));
        }

        public SanRemesSettings Load()
        {
            var raw = _store.Get(SettingsKey);
            if (string.IsNullOrEmpty(raw)) return new SanRemesSettings();
            try
            {
                return JsonConvert.DeserializeObject<SanRemesSettings>(raw) ?? new SanRemesSettings();
            }
            catch (JsonException)
            {
                return new SanRemesSettings();
            }
        }

        public void Save(SanRemesSettings settings)
        {
            _store.Set(SettingsKey, JsonConvert.SerializeObject(settings));
        }
    }
}
