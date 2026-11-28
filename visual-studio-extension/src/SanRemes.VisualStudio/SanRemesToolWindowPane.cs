using System;
using System.Runtime.InteropServices;
using Microsoft.VisualStudio.Shell;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    [Guid(Guids.ToolWindowGuidString)]
    public sealed class SanRemesToolWindowPane : ToolWindowPane
    {
        private ChatController _controller;

        public SanRemesToolWindowPane() : base(null)
        {
            Caption = "SanRemes";
        }

        protected override void Initialize()
        {
            base.Initialize();
            ThreadHelper.ThrowIfNotOnUIThread();
            var dte = (EnvDTE.DTE)GetService(typeof(EnvDTE.DTE));
            var solution = new SolutionContext(dte);
            var diff = new DiffService(dte);
            var terminal = new OutputTerminal(dte);
            var picker = new FilePickerDialogs();
            var settingsPath = System.IO.Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SanRemes", "visual-studio-settings.json");
            var store = new JsonFileStore(settingsPath);
            var keys = new CredentialStore();
            var runner = new ProcessRunner();
            _controller = new ChatController(solution, diff, terminal, picker, store, keys, runner);
            Content = new ChatControl(_controller);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                var control = Content as ChatControl;
                control?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
