using System.Globalization;
using System.Text;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace Cict.EqMaintenance.Infrastructure.Exports;

/// <summary>A business date (Asia/Colombo) written as a typed Excel date.</summary>
public readonly record struct XlsxDate(DateOnly Value);

/// <summary>An instant already converted to Asia/Colombo local time, written as a typed Excel date-time.</summary>
public readonly record struct XlsxLocalTime(DateTime Value);

/// <summary>
/// Minimal .xlsx writer (D-121): one sheet, bold header row with an auto filter, typed numbers, dates and booleans, and inline strings.
/// No formulas and no shared formulas are ever written, so text such as "=cmd()" stays text (formula-injection safe). Characters that
/// XML 1.0 does not allow are removed.
/// </summary>
public static class XlsxWriter
{
    private const uint DateStyle = 1, HeaderStyle = 2, DateTimeStyle = 3;

    public static byte[] Write(string sheetName, IReadOnlyList<string> headers, IEnumerable<object?[]> rows)
    {
        using var ms = new MemoryStream();
        using (var doc = SpreadsheetDocument.Create(ms, SpreadsheetDocumentType.Workbook))
        {
            var wb = doc.AddWorkbookPart();
            wb.Workbook = new Workbook();
            var styles = wb.AddNewPart<WorkbookStylesPart>();
            styles.Stylesheet = Stylesheet();
            var ws = wb.AddNewPart<WorksheetPart>();
            var data = new SheetData();
            uint r = 1;
            data.Append(Row(r, headers.Cast<object?>().ToArray(), HeaderStyle));
            foreach (var row in rows) data.Append(Row(++r, row, null));
            var columns = new Columns();
            for (var i = 0; i < headers.Count; i++)
                columns.Append(new Column { Min = (uint)(i + 1), Max = (uint)(i + 1), Width = Math.Clamp(headers[i].Length + 4, 10, 48), CustomWidth = true });
            ws.Worksheet = new Worksheet(
                new SheetViews(new SheetView(new Pane { VerticalSplit = 1, TopLeftCell = "A2", ActivePane = PaneValues.BottomLeft, State = PaneStateValues.Frozen }) { WorkbookViewId = 0 }),
                columns, data, new AutoFilter { Reference = $"A1:{Column(headers.Count - 1)}{Math.Max(r, 1)}" });
            wb.Workbook.AppendChild(new Sheets(new Sheet { Id = wb.GetIdOfPart(ws), SheetId = 1, Name = Clean(sheetName)[..Math.Min(31, sheetName.Length)] }));
            wb.Workbook.Save();
        }
        return ms.ToArray();
    }

    private static Row Row(uint index, object?[] values, uint? style)
    {
        var row = new Row { RowIndex = index };
        for (var i = 0; i < values.Length; i++)
        {
            var cell = Cell(values[i]);
            if (cell is null) continue;
            cell.CellReference = Column(i) + index.ToString(CultureInfo.InvariantCulture);
            if (style is { } s) cell.StyleIndex = s;
            row.Append(cell);
        }
        return row;
    }

    private static Cell? Cell(object? value) => value switch
    {
        null => null,
        string s => s.Length == 0 ? null : Text(s),
        bool b => Text(b ? "Yes" : "No"),
        int or long or short => new Cell { DataType = CellValues.Number, CellValue = new CellValue(Convert.ToString(value, CultureInfo.InvariantCulture)!) },
        decimal d => new Cell { DataType = CellValues.Number, CellValue = new CellValue(d) },
        double d => new Cell { DataType = CellValues.Number, CellValue = new CellValue(d) },
        XlsxDate d => new Cell { StyleIndex = DateStyle, CellValue = new CellValue(d.Value.ToDateTime(TimeOnly.MinValue).ToOADate().ToString(CultureInfo.InvariantCulture)) },
        XlsxLocalTime t => new Cell { StyleIndex = DateTimeStyle, CellValue = new CellValue(t.Value.ToOADate().ToString(CultureInfo.InvariantCulture)) },
        _ => Text(Convert.ToString(value, CultureInfo.InvariantCulture) ?? ""),
    };

    /// <summary>Inline string; never a formula, whatever the first character is.</summary>
    private static Cell Text(string s) => new()
    {
        DataType = CellValues.InlineString,
        InlineString = new InlineString(new Text(Clean(s)) { Space = SpaceProcessingModeValues.Preserve }),
    };

    public static string Clean(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s)
            if (ch is '\t' or '\n' or '\r' || (ch >= 0x20 && ch <= 0xD7FF) || (ch >= 0xE000 && ch <= 0xFFFD) || char.IsSurrogate(ch)) sb.Append(ch);
        return sb.ToString();
    }

    public static string Column(int index)
    {
        var s = "";
        for (var n = index + 1; n > 0; n = (n - 1) / 26) s = (char)('A' + (n - 1) % 26) + s;
        return s;
    }

    private static Stylesheet Stylesheet() => new(
        new NumberingFormats(new NumberingFormat { NumberFormatId = 164, FormatCode = "yyyy-mm-dd hh:mm" }) { Count = 1 },
        new Fonts(new Font(new FontSize { Val = 11 }, new FontName { Val = "Calibri" }), new Font(new Bold(), new FontSize { Val = 11 }, new FontName { Val = "Calibri" })) { Count = 2 },
        new Fills(new Fill(new PatternFill { PatternType = PatternValues.None }), new Fill(new PatternFill { PatternType = PatternValues.Gray125 })) { Count = 2 },
        new Borders(new Border(new LeftBorder(), new RightBorder(), new TopBorder(), new BottomBorder(), new DiagonalBorder())) { Count = 1 },
        new CellFormats(
            new CellFormat { NumberFormatId = 0, FontId = 0, FillId = 0, BorderId = 0 },
            new CellFormat { NumberFormatId = 14, FontId = 0, FillId = 0, BorderId = 0, ApplyNumberFormat = true },
            new CellFormat { NumberFormatId = 0, FontId = 1, FillId = 0, BorderId = 0, ApplyFont = true },
            new CellFormat { NumberFormatId = 164, FontId = 0, FillId = 0, BorderId = 0, ApplyNumberFormat = true }) { Count = 4 });
}
