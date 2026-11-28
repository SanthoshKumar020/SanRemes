using System;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Microsoft.VisualStudio.Shell;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    public sealed class ChatControl : UserControl, IDisposable
    {
        private readonly ChatController _controller;
        private readonly StackPanel _messagesPanel;
        private readonly ScrollViewer _scroller;
        private readonly TextBox _input;
        private readonly TextBlock _status;
        private readonly TextBox _botIdBox;
        private readonly PasswordBox _keyBox;
        private readonly ComboBox _modeBox;
        private readonly CheckBox _planBox;
        private readonly Button _sendButton;

        public ChatControl(ChatController controller)
        {
            _controller = controller ?? throw new ArgumentNullException(nameof(controller));

            var root = new DockPanel { LastChildFill = true };

            var topBar = new StackPanel { Orientation = Orientation.Vertical, Margin = new Thickness(6, 6, 6, 0) };

            var botRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 4) };
            botRow.Children.Add(new TextBlock
            {
                Text = "SanRemes",
                FontWeight = FontWeights.Bold,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 8, 0),
            });
            _botIdBox = new TextBox { Width = 150, Text = controller.BotId, ToolTip = "Bot ID from the desktop app" };
            botRow.Children.Add(_botIdBox);
            _keyBox = new PasswordBox { Width = 130, Margin = new Thickness(4, 0, 0, 0), ToolTip = "Bot API key (bak_…) — stored in Windows Credential Manager, never in a file" };
            botRow.Children.Add(_keyBox);
            var saveButton = new Button { Content = "Save", Margin = new Thickness(4, 0, 0, 0), Padding = new Thickness(8, 2, 8, 2) };
            saveButton.Click += OnSaveBotClicked;
            botRow.Children.Add(saveButton);
            var connectButton = new Button { Content = "Connect", Margin = new Thickness(4, 0, 0, 0), Padding = new Thickness(8, 2, 8, 2) };
            connectButton.Click += OnConnectClicked;
            botRow.Children.Add(connectButton);
            topBar.Children.Add(botRow);

            var actionRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 4) };
            _modeBox = new ComboBox { Width = 110, ToolTip = "Permission mode" };
            _modeBox.Items.Add("Ask");
            _modeBox.Items.Add("Always allow");
            _modeBox.Items.Add("Full control");
            _modeBox.SelectedIndex = controller.PermissionMode == PermissionMode.Always ? 1
                : controller.PermissionMode == PermissionMode.Full ? 2 : 0;
            _modeBox.SelectionChanged += OnModeChanged;
            actionRow.Children.Add(_modeBox);
            _planBox = new CheckBox { Content = "Plan", Margin = new Thickness(8, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center, ToolTip = "Plan mode: the bot plans, you approve, then it builds" };
            _planBox.Checked += (_, __) => SetPlan(true);
            _planBox.Unchecked += (_, __) => SetPlan(false);
            actionRow.Children.Add(_planBox);
            actionRow.Children.Add(MakeActionButton("New", () => _controller.NewChat()));
            actionRow.Children.Add(MakeActionButton("Undo", () => _controller.UndoLastCheckpoint()));
            actionRow.Children.Add(MakeActionButton("Doc", () => FireAndForget(() => _controller.MakeDocumentAsync("pdf", CancellationToken.None))));
            actionRow.Children.Add(MakeActionButton("Convert", () => _controller.ConvertDocument()));
            actionRow.Children.Add(MakeActionButton("Video", () => FireAndForget(() => _controller.AnalyseVideoAsync(CancellationToken.None))));
            actionRow.Children.Add(MakeActionButton("History", () => FireAndForget(() => _controller.HandleSlashAsync("history", "", CancellationToken.None))));
            topBar.Children.Add(actionRow);
            DockPanel.SetDock(topBar, Dock.Top);
            root.Children.Add(topBar);

            var bottomBar = new StackPanel { Orientation = Orientation.Vertical, Margin = new Thickness(6, 4, 6, 6) };
            _status = new TextBlock { Margin = new Thickness(0, 0, 0, 4) };
            bottomBar.Children.Add(_status);
            var inputRow = new DockPanel { LastChildFill = true };
            _sendButton = new Button { Content = "Send", Padding = new Thickness(12, 4, 12, 4), Margin = new Thickness(4, 0, 0, 0) };
            _sendButton.Click += OnSendClicked;
            DockPanel.SetDock(_sendButton, Dock.Right);
            inputRow.Children.Add(_sendButton);
            _input = new TextBox
            {
                AcceptsReturn = true,
                MinLines = 2,
                MaxLines = 6,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                TextWrapping = TextWrapping.Wrap,
                ToolTip = "Enter sends, Shift+Enter adds a line. @file.cs or @file.cs:12-20 attaches a file. /help lists commands.",
            };
            _input.KeyDown += OnInputKeyDown;
            inputRow.Children.Add(_input);
            bottomBar.Children.Add(inputRow);
            DockPanel.SetDock(bottomBar, Dock.Bottom);
            root.Children.Add(bottomBar);

            _messagesPanel = new StackPanel { Orientation = Orientation.Vertical, Margin = new Thickness(6) };
            _scroller = new ScrollViewer { Content = _messagesPanel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
            root.Children.Add(_scroller);

            Content = root;

            _controller.MessagesChanged += OnMessagesChanged;
            _controller.StatusChanged += OnStatusChanged;
            Loaded += (_, __) => FireAndForget(CheckConnectionAsync);
        }

        private Button MakeActionButton(string label, Action action)
        {
            var button = new Button
            {
                Content = label,
                Margin = new Thickness(4, 0, 0, 0),
                Padding = new Thickness(8, 2, 8, 2),
            };
            button.Click += (_, __) => action();
            return button;
        }

        private void SetPlan(bool on)
        {
            if (_controller.PlanMode != on)
                FireAndForget(() => _controller.HandleSlashAsync("plan", "", CancellationToken.None));
        }

        private void OnSaveBotClicked(object sender, RoutedEventArgs e)
        {
            _controller.SetBot(_botIdBox.Text.Trim());
            if (!string.IsNullOrEmpty(_keyBox.Password))
            {
                _controller.SetKey(_keyBox.Password);
                _keyBox.Clear();
            }
            FireAndForget(CheckConnectionAsync);
        }

        private async System.Threading.Tasks.Task CheckConnectionAsync()
        {
            var probe = await _controller.ProbeAsync();
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            _status.Text = !probe.Reachable ? "Not connected — open the SanRemes desktop app."
                : probe.Auth == ProbeAuth.InvalidKey ? "Connected, but the key was rejected."
                : probe.Auth == ProbeAuth.ApiOff ? "Connected, but the Bot API is off for this bot."
                : "Connected to SanRemes.";
        }

        private void OnConnectClicked(object sender, RoutedEventArgs e)
        {
            FireAndForget(CheckConnectionAsync);
        }

        private void OnModeChanged(object sender, SelectionChangedEventArgs e)
        {
            var mode = _modeBox.SelectedIndex == 1 ? PermissionMode.Always
                : _modeBox.SelectedIndex == 2 ? PermissionMode.Full : PermissionMode.Ask;
            _controller.SetPermissionMode(mode);
        }

        private void OnMessagesChanged()
        {
            _ = ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
            {
                try
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    RenderMessages();
                }
                catch
                {
                }
            });
        }

        private void OnStatusChanged()
        {
            _ = ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
            {
                try
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    _status.Text = _controller.Status;
                    _sendButton.IsEnabled = !_controller.IsBusy;
                    _input.IsEnabled = !_controller.IsBusy;
                }
                catch
                {
                }
            });
        }

        private void RenderMessages()
        {
            _messagesPanel.Children.Clear();
            foreach (var message in _controller.Messages)
            {
                var label = message.Role == ChatRole.User ? "You"
                    : message.Role == ChatRole.Bot ? "SanRemes"
                    : message.Role == ChatRole.Error ? "Error" : "Note";
                var block = new TextBlock
                {
                    TextWrapping = TextWrapping.Wrap,
                    Margin = new Thickness(0, 0, 0, 2),
                };
                block.Inlines.Add(new System.Windows.Documents.Run(label + ": ") { FontWeight = FontWeights.Bold });
                block.Inlines.Add(new System.Windows.Documents.Run(message.Text ?? ""));
                if (message.Role == ChatRole.Error) block.Foreground = Brushes.IndianRed;
                if (message.Role == ChatRole.Notice) block.FontStyle = FontStyles.Italic;
                _messagesPanel.Children.Add(block);

                if (message.Edits != null)
                {
                    foreach (var edit in message.Edits)
                    {
                        var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(12, 2, 0, 6) };
                        row.Children.Add(new TextBlock { Text = "Edit: " + edit.Path, VerticalAlignment = VerticalAlignment.Center });
                        var apply = new Button { Content = "Apply", Margin = new Thickness(8, 0, 0, 0), Padding = new Thickness(8, 2, 8, 2) };
                        var capturedEdit = edit;
                        apply.Click += (_, __) => _controller.ApplyEdit(capturedEdit);
                        row.Children.Add(apply);
                        var diff = new Button { Content = "Diff", Margin = new Thickness(4, 0, 0, 0), Padding = new Thickness(8, 2, 8, 2) };
                        diff.Click += (_, __) => _controller.PreviewDiff(capturedEdit);
                        row.Children.Add(diff);
                        _messagesPanel.Children.Add(row);
                    }
                }
                if (message.ShellCommands != null)
                {
                    foreach (var shell in message.ShellCommands)
                    {
                        var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(12, 2, 0, 6) };
                        row.Children.Add(new TextBlock { Text = "Run: " + shell.Command, VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap });
                        var run = new Button { Content = "Run", Margin = new Thickness(8, 0, 0, 0), Padding = new Thickness(8, 2, 8, 2) };
                        var capturedShell = shell;
                        run.Click += (_, __) => _controller.RunShell(capturedShell);
                        row.Children.Add(run);
                        _messagesPanel.Children.Add(row);
                    }
                }
            }
            _scroller.ScrollToBottom();
        }

        private void OnInputKeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Enter && (Keyboard.Modifiers & ModifierKeys.Shift) == 0)
            {
                e.Handled = true;
                SendCurrentInput();
            }
        }

        private void OnSendClicked(object sender, RoutedEventArgs e)
        {
            SendCurrentInput();
        }

        private void SendCurrentInput()
        {
            var text = _input.Text;
            if (string.IsNullOrWhiteSpace(text) || _controller.IsBusy) return;
            _input.Clear();
            FireAndForget(() => _controller.SendAsync(text, CancellationToken.None));
        }

        private static void FireAndForget(Func<System.Threading.Tasks.Task> work)
        {
            _ = System.Threading.Tasks.Task.Run(async () =>
            {
                try
                {
                    await work();
                }
                catch
                {
                }
            });
        }

        public void Dispose()
        {
            _controller.MessagesChanged -= OnMessagesChanged;
            _controller.StatusChanged -= OnStatusChanged;
        }
    }
}
