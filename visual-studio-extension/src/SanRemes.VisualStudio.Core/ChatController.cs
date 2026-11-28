using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace SanRemes.VisualStudio.Core
{
    public sealed class ChatMessage
    {
        public ChatRole Role { get; set; }
        public string Text { get; set; }
        public List<EditProposal> Edits { get; set; }
        public List<ShellCommand> ShellCommands { get; set; }
        public string CheckpointId { get; set; }
    }

    public sealed class ChatController
    {
        private readonly IOpenSolution _solution;
        private readonly IDiffViewer _diffViewer;
        private readonly ITerminal _terminal;
        private readonly IFilePicker _picker;
        private readonly IKeyValueStore _store;
        private readonly IKeyStore _keys;
        private readonly IProcessRunner _processRunner;
        private readonly SessionStore _sessions;
        private readonly SettingsStore _settingsStore;

        private BotApiClient _client;
        private SanRemesSettings _settings;
        private readonly List<Checkpoint> _checkpoints = new List<Checkpoint>();
        private readonly System.Net.Http.HttpMessageHandler _httpHandler;

        public List<ChatMessage> Messages { get; } = new List<ChatMessage>();
        public string ThreadId { get; private set; } = "";
        public string BotId => _settings?.BotId ?? "";
        public PermissionMode PermissionMode { get; private set; } = PermissionMode.Ask;
        public bool PlanMode { get; private set; }
        public bool IsBusy { get; private set; }
        public string Status { get; private set; } = "";

        public event Action MessagesChanged;
        public event Action StatusChanged;

        public ChatController(IOpenSolution solution, IDiffViewer diffViewer, ITerminal terminal,
            IFilePicker picker, IKeyValueStore store, IKeyStore keys, IProcessRunner processRunner,
            System.Net.Http.HttpMessageHandler httpHandler = null)
        {
            _solution = solution;
            _diffViewer = diffViewer;
            _terminal = terminal;
            _picker = picker;
            _store = store;
            _keys = keys;
            _processRunner = processRunner;
            _httpHandler = httpHandler;
            _sessions = new SessionStore(store);
            _settingsStore = new SettingsStore(store);
            _settings = _settingsStore.Load();
            PermissionMode = Permissions.Parse(_settings.PermissionMode);
            RebuildClient();
        }

        private void RebuildClient()
        {
            var config = new BotApiConfig
            {
                BaseUrl = string.IsNullOrEmpty(_settings.BotApiUrl) ? "http://127.0.0.1:8800" : _settings.BotApiUrl,
                BotId = _settings.BotId,
            };
            _keys.TryRead(_settings.BotId, out var key);
            config.Key = key ?? "";
            _client = _httpHandler != null
                ? new BotApiClient(config, new System.Net.Http.HttpClient(_httpHandler, false))
                : new BotApiClient(config);
        }

        public void SaveSettings()
        {
            _settings.PermissionMode = PermissionMode == PermissionMode.Always ? "always"
                : PermissionMode == PermissionMode.Full ? "full" : "ask";
            _settingsStore.Save(_settings);
        }

        public void SetBot(string botId, string botApiUrl = null)
        {
            var changed = !string.Equals(_settings.BotId, botId ?? "", StringComparison.Ordinal);
            _settings.BotId = botId ?? "";
            if (!string.IsNullOrEmpty(botApiUrl)) _settings.BotApiUrl = botApiUrl;
            SaveSettings();
            RebuildClient();
            if (changed) NewChat();
        }

        public void SetPermissionMode(PermissionMode mode)
        {
            PermissionMode = mode;
            SaveSettings();
            AppendNotice("Permission mode: " + Permissions.Info(mode).Label + " — " + Permissions.Info(mode).Description);
        }

        public void SetKey(string key)
        {
            _keys.TryWrite(_settings.BotId, key ?? "");
            RebuildClient();
        }

        public async Task<ProbeOutcome> ProbeAsync()
        {
            return await _client.ProbeAsync().ConfigureAwait(false);
        }

        public void NewChat()
        {
            SaveCurrentSession();
            ThreadId = "";
            Messages.Clear();
            _checkpoints.Clear();
            PlanMode = false;
            RaiseMessagesChanged();
        }

        public void ClearMessages()
        {
            Messages.Clear();
            RaiseMessagesChanged();
        }

        private void Append(ChatMessage message)
        {
            Messages.Add(message);
            RaiseMessagesChanged();
        }

        private void AppendNotice(string text)
        {
            Append(new ChatMessage { Role = ChatRole.Notice, Text = text });
        }

        private void AppendError(string text)
        {
            Append(new ChatMessage { Role = ChatRole.Error, Text = text });
        }

        private void RaiseMessagesChanged()
        {
            MessagesChanged?.Invoke();
        }

        private void SetStatus(string status)
        {
            Status = status;
            StatusChanged?.Invoke();
        }

        private void SaveCurrentSession()
        {
            if (string.IsNullOrEmpty(ThreadId) || Messages.Count == 0) return;
            _sessions.Save(new SessionRecord
            {
                ThreadId = ThreadId,
                BotId = BotId,
                UpdatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                Entries = Messages.Select(m => new ChatEntry { Role = m.Role, Text = m.Text }).ToList(),
            });
        }

        public List<SessionRecord> ListSessions()
        {
            return _sessions.List();
        }

        public void OpenSession(SessionRecord record)
        {
            SaveCurrentSession();
            ThreadId = record.ThreadId;
            Messages.Clear();
            foreach (var entry in record.Entries)
                Messages.Add(new ChatMessage { Role = entry.Role, Text = entry.Text });
            _checkpoints.Clear();
            RaiseMessagesChanged();
        }

        public async Task SendAsync(string text, CancellationToken cancellationToken)
        {
            var trimmed = (text ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed) || IsBusy) return;
            var slash = Slash.ParseSlash(trimmed);
            if (slash != null)
            {
                await HandleSlashAsync(slash.Value.Name, slash.Value.Args, cancellationToken).ConfigureAwait(false);
                return;
            }
            if (string.IsNullOrEmpty(BotId))
            {
                AppendError("No bot is set. Pick a bot first — the bot ID comes from the desktop app.");
                return;
            }
            var probe = await _client.ProbeAsync().ConfigureAwait(false);
            if (!probe.Reachable)
            {
                AppendError("Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
                return;
            }
            if (probe.Auth == ProbeAuth.InvalidKey)
            {
                AppendError("The Bot API key was rejected. Set the key from the bot's Bot API card again.");
                return;
            }
            if (probe.Auth == ProbeAuth.ApiOff)
            {
                AppendError("The Bot API is off for this bot. Turn it on in the bot's settings in the desktop app.");
                return;
            }
            IsBusy = true;
            SetStatus("Working…");
            Append(new ChatMessage { Role = ChatRole.User, Text = trimmed });
            WorkspaceSnapshot before = null;
            var workspaceRoot = _solution.WorkspaceRoot;
            if (!string.IsNullOrEmpty(workspaceRoot)) before = Changes.Snapshot(workspaceRoot);
            try
            {
                var parts = BuildContextParts(trimmed);
                var (message, _) = Context.ComposeMessage(trimmed, parts,
                    planMode: PlanMode,
                    includeFormatNote: true,
                    permissionModeLine: Permissions.PermissionModeLine(PermissionMode));
                var result = await _client.SendMessageAsync(message, ThreadId, cancellationToken).ConfigureAwait(false);
                if (result.Kind == BotApiResultKind.Working)
                {
                    result = await _client.WaitForReplyAsync(result.Thread, cancellationToken).ConfigureAwait(false);
                }
                if (!string.IsNullOrEmpty(result.Thread)) ThreadId = result.Thread;
                if (result.Kind == BotApiResultKind.Reply)
                {
                    var edits = Edits.ParseEditBlocks(result.Reply);
                    var shells = Edits.ParseShellBlocks(result.Reply);
                    Append(new ChatMessage
                    {
                        Role = ChatRole.Bot,
                        Text = result.Reply,
                        Edits = edits,
                        ShellCommands = shells,
                    });
                    if (!string.IsNullOrEmpty(workspaceRoot))
                    {
                        var after = Changes.Snapshot(workspaceRoot);
                        var changed = Changes.Diff(before, after);
                        if (changed.Count > 0)
                        {
                            var checkpoint = Changes.MakeCheckpoint(ThreadId, "Before bot reply", before);
                            _checkpoints.Add(checkpoint);
                            if (_checkpoints.Count > Changes.MaxCheckpointsPerThread)
                                _checkpoints.RemoveAt(0);
                            AppendNotice("Changed: " + string.Join(", ", changed.Select(c => c.RelativePath)) +
                                ". Checkpoint saved — Undo restores the files as they were before this reply.");
                        }
                        if (edits.Count > 0 && Permissions.ModeAllowsEdit(PermissionMode))
                        {
                            foreach (var edit in edits) ApplyEdit(edit);
                        }
                        if (shells.Count > 0 && Permissions.ModeAllowsShell(PermissionMode))
                        {
                            foreach (var shell in shells) RunShell(shell);
                        }
                    }
                    SaveCurrentSession();
                }
                else if (result.Kind == BotApiResultKind.NeedsApproval)
                {
                    AppendNotice("The bot is waiting for an approval. Answer it in the SanRemes desktop app — approvals cannot be answered from here yet.");
                }
                else
                {
                    AppendNotice("The bot is still working. Send again in a moment to check, or wait for the reply.");
                }
            }
            catch (BotApiError error)
            {
                AppendError(error.Message);
            }
            finally
            {
                IsBusy = false;
                SetStatus("");
            }
        }

        private ContextParts BuildContextParts(string text)
        {
            var parts = new ContextParts
            {
                OpenFile = _solution.OpenFilePath,
                OpenContent = _solution.OpenFileContent,
                Selection = _solution.SelectionText,
                Problems = _solution.ProblemsText,
            };
            var mentions = Context.ParseMentions(text);
            if (mentions.Count > 0)
            {
                var (resolved, missing, truncated) = Context.ResolveMentions(mentions, _solution.WorkspaceFolders,
                    path =>
                    {
                        try { return _solution.ReadFile(path); }
                        catch { return null; }
                    });
                parts.Resolved = resolved;
                if (missing.Count > 0)
                    AppendNotice("Could not find: " + string.Join(", ", missing));
                if (truncated.Count > 0)
                    AppendNotice("Truncated to 4,000 characters: " + string.Join(", ", truncated));
            }
            return parts;
        }

        public void PreviewDiff(EditProposal edit)
        {
            if (edit == null || string.IsNullOrEmpty(_solution.WorkspaceRoot)) return;
            var before = _solution.ReadFile(edit.Path);
            _diffViewer.ShowDiff(edit.Path, before ?? "", edit.Content);
        }

        public void ApplyEdit(EditProposal edit)
        {
            if (edit == null || string.IsNullOrEmpty(_solution.WorkspaceRoot)) return;
            var before = _solution.ReadFile(edit.Path);
            try
            {
                _solution.WriteFile(edit.Path, edit.Content);
                _solution.OpenFile(edit.Path);
                AppendNotice("Applied: " + edit.Path);
                if (before != null)
                    _diffViewer.ShowDiff(edit.Path, before, edit.Content);
            }
            catch (Exception ex)
            {
                AppendError("Could not write " + edit.Path + ": " + ex.Message);
            }
        }

        public void RunShell(ShellCommand shell)
        {
            if (shell == null) return;
            if (Permissions.IsDestructiveShell(shell.Command))
            {
                AppendNotice("That command looks destructive, so it never runs from a bot proposal — run it yourself in a terminal if you mean it.");
                return;
            }
            _terminal.WriteLine("> " + shell.Command);
            try
            {
                _terminal.RunCommand(shell.Command, _solution.WorkspaceRoot ?? "");
            }
            catch (Exception ex)
            {
                AppendError("Could not run that command: " + ex.Message);
            }
        }

        public void UndoLastCheckpoint()
        {
            if (_checkpoints.Count == 0)
            {
                AppendNotice("No checkpoint to undo yet.");
                return;
            }
            var checkpoint = _checkpoints[_checkpoints.Count - 1];
            _checkpoints.RemoveAt(_checkpoints.Count - 1);
            Changes.Restore(checkpoint, _solution.WorkspaceRoot, out var restored, out var skipped);
            var note = restored.Count > 0 ? "Restored: " + string.Join(", ", restored) + "." : "Nothing was restored.";
            if (skipped.Count > 0) note += " Skipped (binary or too large to restore): " + string.Join(", ", skipped) + ".";
            AppendNotice(note);
        }

        public async Task HandleSlashAsync(string name, string args, CancellationToken cancellationToken)
        {
            switch (name)
            {
                case "new":
                    NewChat();
                    AppendNotice("New chat started.");
                    break;
                case "plan":
                    PlanMode = !PlanMode;
                    AppendNotice(PlanMode
                        ? "Plan mode on — the bot plans, you approve, then it builds."
                        : "Plan mode off.");
                    break;
                case "clear":
                    ClearMessages();
                    break;
                case "history":
                    var sessions = ListSessions();
                    if (sessions.Count == 0)
                    {
                        AppendNotice("No earlier chats yet.");
                        break;
                    }
                    if (int.TryParse(args, out var index) && index >= 1 && index <= sessions.Count)
                    {
                        OpenSession(sessions[index - 1]);
                        break;
                    }
                    var lines = new List<string> { "Earlier chats — reply /history <number> to reopen one:" };
                    for (var i = 0; i < sessions.Count; i++)
                        lines.Add((i + 1) + ". " + sessions[i].Title);
                    AppendNotice(string.Join("\n", lines));
                    break;
                case "model":
                    AppendNotice("Answering bot: " + (string.IsNullOrEmpty(BotId) ? "(none set)" : BotId) +
                        ". The bot picks its own model — there is no model field on the Bot API. Switch bots from the bot picker at the top of the panel.");
                    break;
                case "mode":
                    if (args == "ask" || args == "always" || args == "full")
                        SetPermissionMode(Permissions.Parse(args));
                    else
                        AppendNotice("Permission modes: Ask, Always allow, Full control. Reply /mode ask, /mode always, or /mode full.");
                    break;
                case "doc":
                    await MakeDocumentAsync(args, cancellationToken).ConfigureAwait(false);
                    break;
                case "usage":
                    AppendNotice("Connection: " + (_settings.BotApiUrl ?? "") + " · Bot: " +
                        (string.IsNullOrEmpty(BotId) ? "(none set)" : BotId) +
                        " · Thread: " + (string.IsNullOrEmpty(ThreadId) ? "(new)" : ThreadId) +
                        " · Call limit: 10 calls a minute per key.");
                    break;
                case "retry":
                    var probe = await ProbeAsync().ConfigureAwait(false);
                    AppendNotice(!probe.Reachable ? "Still unreachable — check that SanRemes is running."
                        : probe.Auth == ProbeAuth.InvalidKey ? "Reachable, but the key was rejected."
                        : probe.Auth == ProbeAuth.ApiOff ? "Reachable, but the Bot API is off for this bot."
                        : "Connected to SanRemes.");
                    break;
                case "help":
                    AppendNotice(Slash.HelpText());
                    break;
                default:
                    AppendNotice("Unknown command /" + name + ". Commands:\n" + Slash.HelpText());
                    break;
            }
        }

        public async Task MakeDocumentAsync(string args, CancellationToken cancellationToken)
        {
            var kind = (args ?? "").Trim().ToLowerInvariant();
            if (kind != "pdf" && kind != "docx") kind = "pdf";
            var text = string.Join("\n\n", Messages
                .Where(m => m.Role == ChatRole.User || m.Role == ChatRole.Bot)
                .Select(m => (m.Role == ChatRole.User ? "You: " : "SanRemes: ") + m.Text));
            if (string.IsNullOrWhiteSpace(text))
            {
                AppendNotice("Nothing to put in a document yet — chat first, then /doc.");
                return;
            }
            var blocks = Documents.MarkdownToBlocks(text);
            byte[] bytes;
            try
            {
                bytes = kind == "pdf" ? Documents.GeneratePdfBytes(blocks) : Documents.GenerateDocxBytes(blocks);
            }
            catch (Exception ex)
            {
                AppendError("Could not build that document: " + ex.Message);
                return;
            }
            var defaultName = "sanremes-chat." + kind;
            var path = _picker.PickSaveFile(defaultName, kind == "pdf" ? "PDF (*.pdf)|*.pdf" : "Word (*.docx)|*.docx");
            if (string.IsNullOrEmpty(path)) return;
            try
            {
                File.WriteAllBytes(path, bytes);
                AppendNotice("Saved " + kind.ToUpperInvariant() + " (" + bytes.Length + " bytes): " + path);
            }
            catch (Exception ex)
            {
                AppendError("Could not save that document: " + ex.Message);
            }
            await Task.CompletedTask.ConfigureAwait(false);
        }

        public void ConvertDocument()
        {
            var path = _picker.PickDocumentFile();
            if (string.IsNullOrEmpty(path)) return;
            var kind = Documents.DocKindFor(path);
            if (kind == "doc")
            {
                AppendNotice("Legacy .doc files need LibreOffice to convert — open the file in Word and save it as .docx first.");
                return;
            }
            if (kind == null)
            {
                AppendNotice("That file is not a PDF or Word document.");
                return;
            }
            var targetKind = kind == "pdf" ? "docx" : "pdf";
            var targetPath = Path.ChangeExtension(path, "." + targetKind);
            try
            {
                var bytes = File.ReadAllBytes(path);
                var converted = kind == "pdf" ? Documents.PdfToDocxBytes(bytes) : Documents.DocxToPdfBytes(bytes);
                File.WriteAllBytes(targetPath, converted);
                AppendNotice("Converted to " + targetPath + " (" + converted.Length + " bytes). Words survive; layout, fonts and images do not.");
            }
            catch (Exception ex)
            {
                AppendError("Could not convert that file: " + ex.Message);
            }
        }

        public void EditDocumentAsText()
        {
            var path = _picker.PickDocumentFile();
            if (string.IsNullOrEmpty(path)) return;
            var kind = Documents.DocKindFor(path);
            if (kind == "doc")
            {
                AppendNotice("Legacy .doc files need LibreOffice to convert — open the file in Word and save it as .docx first.");
                return;
            }
            if (kind == null)
            {
                AppendNotice("That file is not a PDF or Word document.");
                return;
            }
            try
            {
                var bytes = File.ReadAllBytes(path);
                var text = kind == "pdf" ? Documents.ExtractPdfText(bytes) : Documents.ExtractDocxText(bytes);
                var textPath = Path.ChangeExtension(path, ".sanremes-edit.txt");
                File.WriteAllText(textPath, text);
                _solution.OpenFile(textPath);
                AppendNotice("Extracted the text to " + textPath + ". Edit it, save it, then use Convert to make a fresh " +
                    (kind == "pdf" ? "PDF" : "Word document") + " from it.");
            }
            catch (Exception ex)
            {
                AppendError("Could not read that file: " + ex.Message);
            }
        }

        public async Task AnalyseVideoAsync(CancellationToken cancellationToken)
        {
            var path = _picker.PickVideoFile();
            if (string.IsNullOrEmpty(path)) return;
            if (!Video.IsVideoFile(path))
            {
                AppendNotice("Pick an .mp4, .webm or .mov file.");
                return;
            }
            if (!Video.FfmpegAvailable(_processRunner))
            {
                AppendNotice("ffmpeg is not on PATH, so keyframes cannot be taken. Install ffmpeg, restart Visual Studio, and try again.");
                return;
            }
            VideoInfo info;
            try
            {
                info = Video.ProbeVideo(path, _processRunner);
            }
            catch (Exception ex)
            {
                AppendError("Could not read that video: " + ex.Message);
                return;
            }
            var workspaceRoot = _solution.WorkspaceRoot;
            if (string.IsNullOrEmpty(workspaceRoot))
            {
                AppendNotice("Open a solution first — keyframes are saved inside it, under sanremes-videos.");
                return;
            }
            var outputDirectory = Path.Combine(workspaceRoot, "sanremes-videos");
            var frames = Video.ExtractKeyframes(path, outputDirectory, Video.KeyframeTimes(info.DurationSeconds), _processRunner);
            if (frames.Count == 0)
            {
                AppendNotice("ffmpeg could not take any keyframes from that video.");
                return;
            }
            AppendNotice("Keyframes saved under sanremes-videos (" + frames.Count + "). Sending the brief to the bot…");
            await SendAsync(Video.VideoBrief(info, frames, Path.GetFileName(path)), cancellationToken).ConfigureAwait(false);
        }
    }
}
