using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using UglyToad.PdfPig;

namespace SanRemes.VisualStudio.Core
{
    public enum DocBlockKind
    {
        Heading,
        Paragraph,
        Bullet,
        Code,
        Table,
    }

    public sealed class DocBlock
    {
        public DocBlockKind Kind { get; set; }
        public int Level { get; set; }
        public string Text { get; set; }
        public List<string> Items { get; set; }
        public List<string> Headers { get; set; }
        public List<List<string>> Rows { get; set; }
    }

    public static class Documents
    {
        static Documents()
        {
            QuestPDF.Settings.License = LicenseType.Community;
        }

        public static List<DocBlock> MarkdownToBlocks(string markdown)
        {
            var blocks = new List<DocBlock>();
            var lines = (markdown ?? "").Replace("\r\n", "\n").Split('\n');
            DocBlock table = null;
            var inCode = false;
            var codeLines = new List<string>();
            foreach (var rawLine in lines)
            {
                var line = rawLine;
                var trimmed = line.Trim();
                if (trimmed.StartsWith("```", StringComparison.Ordinal))
                {
                    if (inCode)
                    {
                        inCode = false;
                        if (codeLines.Count > 0)
                            blocks.Add(new DocBlock { Kind = DocBlockKind.Code, Text = string.Join("\n", codeLines) });
                        codeLines = new List<string>();
                    }
                    else
                    {
                        inCode = true;
                    }
                    continue;
                }
                if (inCode)
                {
                    codeLines.Add(line);
                    continue;
                }
                var isTableRow = trimmed.StartsWith("|", StringComparison.Ordinal) && trimmed.EndsWith("|", StringComparison.Ordinal);
                var cells = isTableRow
                    ? trimmed.Trim('|').Split('|').Select(c => c.Trim()).ToList()
                    : null;
                if (isTableRow && cells != null && cells.All(c => c.Trim('-', ' ', ':').Length == 0))
                {
                    if (table != null && table.Rows.Count > 0)
                    {
                        table.Headers = table.Rows[table.Rows.Count - 1];
                        table.Rows.RemoveAt(table.Rows.Count - 1);
                    }
                    continue;
                }
                if (isTableRow)
                {
                    if (table == null)
                    {
                        table = new DocBlock { Kind = DocBlockKind.Table, Rows = new List<List<string>>() };
                        blocks.Add(table);
                    }
                    table.Rows.Add(cells);
                    continue;
                }
                table = null;
                if (trimmed.StartsWith("#", StringComparison.Ordinal))
                {
                    var level = 0;
                    while (level < trimmed.Length && trimmed[level] == '#') level += 1;
                    var text = trimmed.Substring(level).Trim();
                    if (!string.IsNullOrEmpty(text))
                        blocks.Add(new DocBlock { Kind = DocBlockKind.Heading, Level = Math.Min(3, level), Text = text });
                    continue;
                }
                if (trimmed.StartsWith("- ", StringComparison.Ordinal) || trimmed.StartsWith("* ", StringComparison.Ordinal))
                {
                    var text = trimmed.Substring(2).Trim();
                    var last = blocks.Count > 0 ? blocks[blocks.Count - 1] : null;
                    if (last != null && last.Kind == DocBlockKind.Bullet)
                        last.Items.Add(text);
                    else
                        blocks.Add(new DocBlock { Kind = DocBlockKind.Bullet, Items = new List<string> { text } });
                    continue;
                }
                if (!string.IsNullOrEmpty(trimmed))
                    blocks.Add(new DocBlock { Kind = DocBlockKind.Paragraph, Text = trimmed });
            }
            if (inCode && codeLines.Count > 0)
                blocks.Add(new DocBlock { Kind = DocBlockKind.Code, Text = string.Join("\n", codeLines) });
            foreach (var block in blocks)
            {
                if (block.Kind == DocBlockKind.Table && block.Headers == null && block.Rows.Count > 0)
                {
                    block.Headers = block.Rows[0];
                    block.Rows = block.Rows.Skip(1).ToList();
                }
            }
            return blocks;
        }

        public static string BlocksToPlainText(List<DocBlock> blocks)
        {
            var lines = new List<string>();
            foreach (var block in blocks)
            {
                if (block.Kind == DocBlockKind.Heading)
                    lines.Add(new string('#', block.Level) + " " + block.Text);
                else if (block.Kind == DocBlockKind.Paragraph)
                    lines.Add(block.Text);
                else if (block.Kind == DocBlockKind.Code)
                    lines.Add("```\n" + block.Text + "\n```");
                else if (block.Kind == DocBlockKind.Bullet)
                {
                    foreach (var item in block.Items) lines.Add("- " + item);
                }
                else if (block.Kind == DocBlockKind.Table)
                {
                    if (block.Headers != null) lines.Add("| " + string.Join(" | ", block.Headers) + " |");
                    foreach (var row in block.Rows) lines.Add("| " + string.Join(" | ", row) + " |");
                }
                lines.Add("");
            }
            return string.Join("\n", lines).Trim() + "\n";
        }

        private static string TableCellText(string cell)
        {
            return cell ?? "";
        }

        public static byte[] GenerateDocxBytes(List<DocBlock> blocks)
        {
            using (var stream = new MemoryStream())
            {
                using (var document = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
                {
                    var main = document.AddMainDocumentPart();
                    main.Document = new DocumentFormat.OpenXml.Wordprocessing.Document(new Body());
                    var body = main.Document.Body;
                    foreach (var block in blocks)
                    {
                        if (block.Kind == DocBlockKind.Heading)
                        {
                            var style = block.Level == 1 ? "Heading1" : block.Level == 2 ? "Heading2" : "Heading3";
                            body.Append(new Paragraph(
                                new ParagraphProperties(new ParagraphStyleId { Val = style }),
                                new Run(new Text(block.Text) { Space = SpaceProcessingModeValues.Preserve })));
                        }
                        else if (block.Kind == DocBlockKind.Paragraph)
                        {
                            body.Append(new Paragraph(new Run(
                                new Text(block.Text) { Space = SpaceProcessingModeValues.Preserve })));
                        }
                        else if (block.Kind == DocBlockKind.Code)
                        {
                            body.Append(new Paragraph(new Run(
                                new RunProperties(new RunFonts { Ascii = "Consolas", HighAnsi = "Consolas" }),
                                new Text(block.Text) { Space = SpaceProcessingModeValues.Preserve })));
                        }
                        else if (block.Kind == DocBlockKind.Bullet)
                        {
                            foreach (var item in block.Items)
                            {
                                body.Append(new Paragraph(
                                    new ParagraphProperties(new ParagraphStyleId { Val = "ListBullet" }),
                                    new Run(new Text(item) { Space = SpaceProcessingModeValues.Preserve })));
                            }
                        }
                        else if (block.Kind == DocBlockKind.Table)
                        {
                            var table = new Table(new TableProperties(new TableBorders(
                                new TopBorder { Val = BorderValues.Single, Size = 4 },
                                new BottomBorder { Val = BorderValues.Single, Size = 4 },
                                new LeftBorder { Val = BorderValues.Single, Size = 4 },
                                new RightBorder { Val = BorderValues.Single, Size = 4 },
                                new InsideHorizontalBorder { Val = BorderValues.Single, Size = 4 },
                                new InsideVerticalBorder { Val = BorderValues.Single, Size = 4 })));
                            if (block.Headers != null)
                            {
                                var headerRow = new TableRow();
                                foreach (var header in block.Headers)
                                {
                                    headerRow.Append(new TableCell(new Paragraph(new Run(
                                        new RunProperties(new Bold()),
                                        new Text(TableCellText(header)) { Space = SpaceProcessingModeValues.Preserve }))));
                                }
                                table.Append(headerRow);
                            }
                            foreach (var row in block.Rows)
                            {
                                var tableRow = new TableRow();
                                foreach (var cell in row)
                                {
                                    tableRow.Append(new TableCell(new Paragraph(new Run(
                                        new Text(TableCellText(cell)) { Space = SpaceProcessingModeValues.Preserve }))));
                                }
                                table.Append(tableRow);
                            }
                            body.Append(table);
                        }
                    }
                }
                return stream.ToArray();
            }
        }

        public static byte[] TextToDocxBytes(string text)
        {
            var blocks = text.Split(new[] { "\n\n" }, StringSplitOptions.None)
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Select(p => new DocBlock { Kind = DocBlockKind.Paragraph, Text = p.Trim() })
                .ToList();
            return GenerateDocxBytes(blocks);
        }

        public static byte[] GeneratePdfBytes(List<DocBlock> blocks)
        {
            return QuestPDF.Fluent.Document.Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4);
                    page.Margin(1.5f, Unit.Centimetre);
                    page.Content().Column(column =>
                    {
                        column.Spacing(6);
                        foreach (var block in blocks)
                        {
                            if (block.Kind == DocBlockKind.Heading)
                            {
                                var size = block.Level == 1 ? 20 : block.Level == 2 ? 16 : 13;
                                column.Item().Text(block.Text).FontSize(size).Bold().LineHeight(1.25f);
                            }
                            else if (block.Kind == DocBlockKind.Paragraph)
                            {
                                column.Item().Text(block.Text).FontSize(11).LineHeight(1.4f);
                            }
                            else if (block.Kind == DocBlockKind.Code)
                            {
                                column.Item().Text(block.Text).FontSize(10).FontFamily("Consolas").LineHeight(1.3f);
                            }
                            else if (block.Kind == DocBlockKind.Bullet)
                            {
                                foreach (var item in block.Items)
                                    column.Item().Text("•  " + item).FontSize(11).LineHeight(1.4f);
                            }
                            else if (block.Kind == DocBlockKind.Table)
                            {
                                var headers = block.Headers ?? new List<string>();
                                var width = Math.Max(1, headers.Count);
                                column.Item().Table(table =>
                                {
                                    table.ColumnsDefinition(columns =>
                                    {
                                        for (var i = 0; i < width; i++) columns.RelativeColumn();
                                    });
                                    if (headers.Count > 0)
                                    {
                                        table.Header(header =>
                                        {
                                            foreach (var headerText in headers)
                                                header.Cell().Text(headerText).Bold().FontSize(10);
                                        });
                                    }
                                    foreach (var row in block.Rows)
                                    {
                                        foreach (var cell in row)
                                            table.Cell().Text(TableCellText(cell)).FontSize(10);
                                    }
                                });
                            }
                        }
                    });
                    page.Footer().AlignCenter().Text(text =>
                    {
                        text.CurrentPageNumber().FontSize(9);
                    });
                });
            }).GeneratePdf();
        }

        public static byte[] TextToPdfBytes(string text)
        {
            var blocks = text.Split(new[] { "\n\n" }, StringSplitOptions.None)
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Select(p => new DocBlock { Kind = DocBlockKind.Paragraph, Text = p.Trim() })
                .ToList();
            return GeneratePdfBytes(blocks);
        }

        public static string ExtractDocxText(byte[] bytes)
        {
            using (var stream = new MemoryStream(bytes))
            using (var document = WordprocessingDocument.Open(stream, false))
            {
                var lines = new List<string>();
                var body = document.MainDocumentPart.Document.Body;
                foreach (var element in body.Elements())
                {
                    if (element is Paragraph paragraph)
                    {
                        var text = string.Concat(paragraph.Descendants<Text>().Select(t => t.Text));
                        if (!string.IsNullOrEmpty(text)) lines.Add(text);
                    }
                    else if (element is Table table)
                    {
                        foreach (var row in table.Elements<TableRow>())
                        {
                            var cells = row.Elements<TableCell>()
                                .Select(cell => string.Concat(cell.Descendants<Text>().Select(t => t.Text)));
                            lines.Add("| " + string.Join(" | ", cells) + " |");
                        }
                    }
                }
                return string.Join("\n", lines);
            }
        }

        public static string ExtractPdfText(byte[] bytes)
        {
            using (var document = PdfDocument.Open(bytes))
            {
                var lines = new List<string>();
                foreach (var page in document.GetPages())
                {
                    var words = page.GetWords().ToList();
                    var ordered = words
                        .OrderByDescending(w => w.BoundingBox.Bottom)
                        .ThenBy(w => w.BoundingBox.Left)
                        .ToList();
                    double? currentY = null;
                    var lineWords = new List<string>();
                    foreach (var word in ordered)
                    {
                        var y = word.BoundingBox.Bottom;
                        if (currentY == null || Math.Abs(y - currentY.Value) > 2)
                        {
                            if (lineWords.Count > 0) lines.Add(string.Join(" ", lineWords));
                            lineWords = new List<string>();
                            currentY = y;
                        }
                        lineWords.Add(word.Text);
                    }
                    if (lineWords.Count > 0) lines.Add(string.Join(" ", lineWords));
                }
                return string.Join("\n", lines);
            }
        }

        public static byte[] DocxToPdfBytes(byte[] docxBytes)
        {
            var text = ExtractDocxText(docxBytes);
            return TextToPdfBytes(text);
        }

        public static byte[] PdfToDocxBytes(byte[] pdfBytes)
        {
            var text = ExtractPdfText(pdfBytes);
            return TextToDocxBytes(text);
        }

        public static string DocKindFor(string path)
        {
            var lower = (path ?? "").ToLowerInvariant();
            if (lower.EndsWith(".pdf", StringComparison.Ordinal)) return "pdf";
            if (lower.EndsWith(".docx", StringComparison.Ordinal)) return "docx";
            if (lower.EndsWith(".doc", StringComparison.Ordinal)) return "doc";
            return null;
        }

        public static List<string> FindDocPaths(string reply)
        {
            var paths = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (Match match in System.Text.RegularExpressions.Regex.Matches(reply ?? "",
                @"[\w\-./\\]+\.(?:pdf|docx|pptx)", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                var path = match.Value;
                if (seen.Add(path)) paths.Add(path);
            }
            return paths;
        }
    }
}
