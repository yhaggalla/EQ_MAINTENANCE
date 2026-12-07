using System.Globalization;
using System.Reflection;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace Cict.EqMaintenance.Infrastructure.Imports;

internal sealed record WorkbookInstallation(bool Original, DateOnly FittedOn, string? Brand, string? SerialNumber, string? Remark, string Reference);

internal sealed record PartWorkbookRow(string Equipment, string Mechanism, string Assembly, string SubAssembly, string Component,
    decimal? Quantity, string? Specification, DateOnly? ReplacedOn, string? Brand, string? Remark, DateOnly? DueOn, decimal? Life, int Row,
    string? SerialNumber, string? ManualPage, DateOnly? FittedOn)
{
    public string Path => ComponentHierarchy.PathKey(Mechanism, Assembly, SubAssembly, Component);
}

internal sealed record PartWorkbook(string FileName, string Sha256, IReadOnlyList<PartWorkbookRow> Rows,
    ILookup<(string Equipment, string Path), WorkbookInstallation> Installations)
{
    private static readonly string[] Hierarchy = ["Mechanism", "Major Assembly", "Sub Assembly", "Major Component"];
    private static readonly string[] Current = ["Qty", "Type / Spec", "Last Replacement", "Current Component Brand"];
    private static readonly string[] Forecast = ["Remark", "Next Due Replacement", "Average Lifetime (months)"];
    // Repair-U2y step 2 (U2-C58, D-504): the 3 December 2026 lists (commissioning Originals, D-487..D-495 as amended); Repair-U2af (U2-C76, D-568..D-571): the 6 December 2026 versions with placeholder due dates; Repair-U2ah: the QC list is the 7 December 2026 version (Long rail life 180 months).
    private static readonly Lazy<PartWorkbook> Qc = new(() => Read("QC", "All QCs", "QcPartRegister",
        "QC Selected Part List - All QCs 07_12_2026 - long rail 180.xlsx", 14, 341));
    private static readonly Lazy<PartWorkbook> Rtg = new(() => Read("RTG", "All RTGs", "RtgPartRegister",
        "RTG Selected Part List - All RTGs 06_12_2026 - placeholder due dates.xlsx", 46, 164));

    internal static PartWorkbook ForType(string type) => type == "RTG" ? Rtg.Value : Qc.Value;

    private static PartWorkbook Read(string type, string sheetName, string resource, string fileName, int assetCount, int partCount)
    {
        using var source = Assembly.GetExecutingAssembly().GetManifestResourceStream($"Cict.EqMaintenance.{resource}.xlsx")
            ?? throw new ImportRefusedException($"Final {type} workbook reference is missing.");
        using var bytes = new MemoryStream();
        source.CopyTo(bytes);
        bytes.Position = 0;
        using var document = SpreadsheetDocument.Open(bytes, false);
        var book = document.WorkbookPart ?? throw new ImportRefusedException("Workbook has no content.");
        var shared = book.SharedStringTablePart?.SharedStringTable.Elements<SharedStringItem>().Select(s => s.InnerText).ToArray() ?? [];
        var epoch = book.Workbook.WorkbookProperties?.Date1904?.Value == true ? new DateOnly(1904, 1, 1) : new DateOnly(1899, 12, 30);
        var rtg = type == "RTG";
        string[] columns = rtg
            ? [type, .. Hierarchy, .. Current, "Serial No.", .. Forecast, "Manual page", "Condition", "Fitted On"]
            : [type, .. Hierarchy, .. Current, .. Forecast];
        var rows = ReadSheet(sheetName, columns).Select(row =>
        {
            var offset = rtg ? 1 : 0;
            return new PartWorkbookRow(row.Required(0), row.Required(1), row.Required(2), row.Required(3), row.Required(4),
                row.Number(5), row.Cells[6], row.Date(7), row.Cells[8], row.Cells[9 + offset], row.Date(10 + offset), row.Number(11 + offset), row.NumberInSheet,
                rtg ? row.Cells[9] : null, rtg ? row.Cells[13] : null, rtg ? row.Date(15) : null);
        }).ToArray();
        var byEquipment = rows.ToLookup(r => r.Equipment);
        var codes = Enumerable.Range(1, assetCount).Select(i => $"{type}{i:00}").ToArray();
        var first = byEquipment[codes[0]].Select(r => r.Path).ToHashSet();
        if (byEquipment.Count != assetCount || codes.Any(code => byEquipment[code].Count() != partCount
            || byEquipment[code].Select(r => r.Path).Distinct().Count() != partCount
            || !rtg && !first.SetEquals(byEquipment[code].Select(r => r.Path))))
            throw new ImportRefusedException($"Expected {partCount} unique paths for each asset from {codes[0]} through {codes[^1]}.");

        var history = new List<((string, string) Part, WorkbookInstallation Installation)>();
        var paths = rows.Select(row => (row.Equipment, row.Path)).ToHashSet();
        foreach (var row in ReadSheet("History", [type, .. Hierarchy, "Event", "Fitted On", "Brand", "Serial No.",
            "Remark / Details", "Source Sheet", "Source Cell", "Other Source Cells"]))
        {
            var part = (row.Required(0), ComponentHierarchy.PathKey(row.Required(1), row.Required(2), row.Required(3), row.Required(4)));
            var kind = row.Required(5);
            var fittedOn = row.Date(6);
            if (!paths.Contains(part) || kind is not ("Original" or "Replacement") || fittedOn is null)
                throw new ImportRefusedException($"History row {row.NumberInSheet} has an invalid part, event or fitted date.");
            var reference = $"{row.Required(10)}!{row.Required(11)}";
            if (row.Cells[12] is { } other) reference += $" / {other}";
            history.Add((part, new WorkbookInstallation(kind == "Original", fittedOn.Value, row.Cells[7], row.Cells[8], row.Cells[9], reference)));
        }
        var installations = history.OrderByDescending(h => h.Installation.Original).ThenBy(h => h.Installation.FittedOn)
            .ToLookup(h => h.Part, h => h.Installation);
        // Repair-U2y step 2 (D-505): the QC layout has no Fitted On column. As on RTG, the fitted date is the latest History event:
        // the Original (commissioning or a specific earlier original) while the current part is the original, else Last Replacement.
        if (!rtg)
            rows = rows.Select(r => r with { FittedOn = installations[(r.Equipment, r.Path)].Select(h => (DateOnly?)h.FittedOn).Max() }).ToArray();
        if (rows.Any(r => installations[(r.Equipment, r.Path)].Select(h => (DateOnly?)h.FittedOn).Max() != r.FittedOn
            || installations[(r.Equipment, r.Path)].Where(h => !h.Original).Select(h => (DateOnly?)h.FittedOn).Max() != r.ReplacedOn))
            throw new ImportRefusedException($"{type} current dates do not reconcile to the History sheet.");
        return new PartWorkbook(fileName, Hashing.Sha256Hex(bytes.ToArray()), rows, installations);

        IEnumerable<SheetRow> ReadSheet(string name, string[] headers)
        {
            var sheet = book.Workbook.Descendants<Sheet>().SingleOrDefault(s => s.Name?.Value == name)
                ?? throw new ImportRefusedException($"Workbook must contain the {name} sheet.");
            var worksheet = ((WorksheetPart)book.GetPartById(sheet.Id!.Value!)).Worksheet;
            var rowsInSheet = worksheet.Descendants<Row>().Where(r => r.RowIndex?.Value >= 4)
                .Select(row => new SheetRow(checked((int)row.RowIndex!.Value), ReadCells(row, headers.Length), headers, epoch));
            using var cursor = rowsInSheet.GetEnumerator();
            if (!cursor.MoveNext() || cursor.Current.NumberInSheet != 4 || !cursor.Current.Cells.SequenceEqual(headers))
                throw new ImportRefusedException($"The {name} workbook headers do not match the approved columns.");
            while (cursor.MoveNext())
                if (cursor.Current.Cells.Any(value => value is not null)) yield return cursor.Current;
        }

        string?[] ReadCells(Row row, int count)
        {
            var cells = new string?[count];
            foreach (var cell in row.Elements<Cell>())
            {
                var reference = cell.CellReference?.Value;
                if (reference is null || reference.Length < 2 || !char.IsAsciiDigit(reference[1]) || reference[0] < 'A' || reference[0] >= 'A' + count) continue;
                var value = cell.CellValue?.Text;
                if (cell.DataType?.Value == CellValues.SharedString) value = shared[int.Parse(value!, CultureInfo.InvariantCulture)];
                else if (cell.DataType?.Value == CellValues.InlineString) value = cell.InlineString?.InnerText;
                cells[reference[0] - 'A'] = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
            }
            return cells;
        }
    }

    private sealed record SheetRow(int NumberInSheet, string?[] Cells, string[] Columns, DateOnly Epoch)
    {
        public string Required(int index) => Cells[index] ?? throw new ImportRefusedException($"Row {NumberInSheet}: {Columns[index]} is required.");
        public decimal? Number(int index) => Cells[index] is not { } value ? null
            : decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var result) && result > 0 ? result
            : throw new ImportRefusedException($"Row {NumberInSheet}: invalid {Columns[index]}.");
        public DateOnly? Date(int index) => Cells[index] is not { } value ? null
            : DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date
            : Epoch.AddDays(decimal.ToInt32(decimal.Floor(Number(index)!.Value)));
    }
}
