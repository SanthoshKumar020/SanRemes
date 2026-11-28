using System.Collections.Generic;

namespace SanRemes.VisualStudio.Core
{
    public interface IOpenSolution
    {
        string WorkspaceRoot { get; }
        List<string> WorkspaceFolders { get; }
        string OpenFilePath { get; }
        string OpenFileContent { get; }
        string SelectionText { get; }
        string ProblemsText { get; }
        string ReadFile(string relativePath);
        void WriteFile(string relativePath, string content);
        void OpenFile(string relativePath);
    }

    public interface IDiffViewer
    {
        void ShowDiff(string relativePath, string beforeContent, string afterContent);
    }

    public interface ITerminal
    {
        void WriteLine(string text);
        void RunCommand(string command, string workingDirectory);
    }

    public interface IFilePicker
    {
        string PickVideoFile();
        string PickDocumentFile();
        string PickSaveFile(string defaultFileName, string filter);
    }
}
