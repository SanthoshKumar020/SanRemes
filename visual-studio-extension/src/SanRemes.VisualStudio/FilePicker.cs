using Microsoft.Win32;
using SanRemes.VisualStudio.Core;

namespace SanRemes.VisualStudio
{
    internal sealed class FilePickerDialogs : IFilePicker
    {
        public string PickVideoFile()
        {
            var dialog = new OpenFileDialog
            {
                Title = "Pick a video to analyse",
                Filter = "Video files (*.mp4;*.webm;*.mov)|*.mp4;*.webm;*.mov|All files (*.*)|*.*",
            };
            return dialog.ShowDialog() == true ? dialog.FileName : null;
        }

        public string PickDocumentFile()
        {
            var dialog = new OpenFileDialog
            {
                Title = "Pick a document",
                Filter = "Documents (*.pdf;*.docx)|*.pdf;*.docx|PDF (*.pdf)|*.pdf|Word (*.docx)|*.docx",
            };
            return dialog.ShowDialog() == true ? dialog.FileName : null;
        }

        public string PickSaveFile(string defaultFileName, string filter)
        {
            var dialog = new SaveFileDialog
            {
                Title = "Save document",
                FileName = defaultFileName,
                Filter = filter,
            };
            return dialog.ShowDialog() == true ? dialog.FileName : null;
        }
    }
}
