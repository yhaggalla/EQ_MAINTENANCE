using System.Globalization;
using System.Reflection;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace Cict.EqMaintenance.Infrastructure.Imports;

internal sealed record QcWorkbookRow(string Equipment, string Mechanism, string Assembly, string SubAssembly, string Component,
    decimal? Quantity, string? Specification, DateOnly? ReplacedOn, string? Brand, string? Remark, DateOnly? DueOn, decimal? Life, int Row)
{
    public string Path => ComponentHierarchy.PathKey(Mechanism, Assembly, SubAssembly, Component);
}

internal sealed record QcPartWorkbook(string Sha256, IReadOnlyList<QcWorkbookRow> Rows)
{
    internal const string Resource = "Cict.EqMaintenance.QcPartRegister.xlsx";
    internal const string FileName = "QC Selected Part List - All QCs 27_11_2026 - final.xlsx";
    private static readonly string[] Columns = ["QC", "Mechanism", "Major Assembly", "Sub Assembly", "Major Component", "Qty", "Type / Spec",
        "Last Replacement", "Current Component Brand", "Remark", "Next Due Replacement", "Average Lifetime (months)"];
    private static readonly Lazy<QcPartWorkbook> Bundled = new(() =>
    {
        using var source = Assembly.GetExecutingAssembly().GetManifestResourceStream(Resource) ?? throw new ImportRefusedException("Final QC workbook reference is missing.");
        using var bytes = new MemoryStream();
        source.CopyTo(bytes);
        return Read(bytes.ToArray());
    });

    internal static QcPartWorkbook Reference => Bundled.Value;

    private static QcPartWorkbook Read(byte[] bytes)
    {
        using var stream = new MemoryStream(bytes, writable: false);
        using var document = SpreadsheetDocument.Open(stream, false);
        var book = document.WorkbookPart ?? throw new ImportRefusedException("Workbook has no content.");
        var sheet = book.Workbook.Descendants<Sheet>().SingleOrDefault(s => s.Name?.Value == "All QCs")
            ?? throw new ImportRefusedException("Workbook must contain the All QCs sheet.");
        var shared = book.SharedStringTablePart?.SharedStringTable.Elements<SharedStringItem>().Select(s => s.InnerText).ToArray() ?? [];
        var worksheet = ((WorksheetPart)book.GetPartById(sheet.Id!.Value!)).Worksheet;
        var epoch = book.Workbook.WorkbookProperties?.Date1904?.Value == true ? new DateOnly(1904, 1, 1) : new DateOnly(1899, 12, 30);
        var result = new List<QcWorkbookRow>();
        var checkedHeaders = false;
        foreach (var row in worksheet.Descendants<Row>().Where(r => r.RowIndex?.Value >= 4))
        {
            var number = checked((int)row.RowIndex!.Value);
            var cells = new string?[Columns.Length];
            foreach (var cell in row.Elements<Cell>())
            {
                var reference = cell.CellReference?.Value;
                if (reference is null || reference.Length < 2 || !char.IsAsciiDigit(reference[1]) || reference[0] < 'A' || reference[0] > 'L') continue;
                var value = cell.CellValue?.Text;
                if (cell.DataType?.Value == CellValues.SharedString) value = shared[int.Parse(value!, CultureInfo.InvariantCulture)];
                else if (cell.DataType?.Value == CellValues.InlineString) value = cell.InlineString?.InnerText;
                cells[reference[0] - 'A'] = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
            }
            if (number == 4)
            {
                checkedHeaders = cells.SequenceEqual(Columns);
                if (!checkedHeaders) throw new ImportRefusedException("The final QC workbook headers do not match the approved columns.");
                continue;
            }
            if (cells.All(value => value is null)) continue;
            string Required(int index) => cells[index] ?? throw new ImportRefusedException($"Row {number}: {Columns[index]} is required.");
            decimal? Number(int index) => cells[index] is not { } value ? null : decimal.TryParse(value, CultureInfo.InvariantCulture, out var numeric) && numeric > 0
                ? numeric : throw new ImportRefusedException($"Row {number}: invalid {Columns[index]}.");
            DateOnly? Date(int index) => cells[index] is not { } value ? null : DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
                ? date : epoch.AddDays(decimal.ToInt32(decimal.Floor(Number(index)!.Value)));
            result.Add(new QcWorkbookRow(Required(0), Required(1), Required(2), Required(3), Required(4), Number(5), cells[6], Date(7), cells[8], cells[9], Date(10), Number(11), number));
        }
        var byEquipment = result.ToLookup(r => r.Equipment, StringComparer.Ordinal);
        var expectedCodes = Enumerable.Range(1, 14).Select(i => $"QC{i:00}").ToArray();
        var first = byEquipment[expectedCodes[0]].Select(r => r.Path).ToHashSet(StringComparer.Ordinal);
        if (!checkedHeaders || byEquipment.Count != 14 || first.Count != 341 || expectedCodes.Any(code => byEquipment[code].Count() != 341 || !first.SetEquals(byEquipment[code].Select(r => r.Path))))
            throw new ImportRefusedException("Expected the same 341 unique component paths for each crane from QC01 through QC14.");
        return new QcPartWorkbook(Hashing.Sha256Hex(bytes), result);
    }
}
