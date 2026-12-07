using System.Globalization;
using System.Reflection;
using System.Security.Cryptography;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Infrastructure.Imports;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2af;

/// <summary>
/// Repair-U2af (placeholder due dates, user decision 6 Dec 2026): the embedded QC / RTG lists are the 06_12 versions in which every
/// row has a Next Due Replacement. Rows that had a due date in the 03_12 lists (kept in assets/reference as the audit baseline) are
/// identical in every column; every other row has a random placeholder date from 1 Apr to 30 Jun 2027, the remark text, a lifetime
/// computed from its start date, and (QC) the How derived text. Reads the workbooks only; no database.
/// </summary>
public sealed class PlaceholderDueDateListTests
{
    private const string Remark = "Need to update previous records";
    private const string Derived = "Placeholder due date (random, Apr-Jun 2027)";
    private static readonly DateOnly From = new(2027, 4, 1), To = new(2027, 6, 30);
    private static readonly DateOnly Epoch = new(1899, 12, 30);

    private sealed record Spec(string Kind, string Sheet, string Old, string New, string Embedded, string Resource, int Parts, int Cranes, int Remark, int Due, int Life,
        int Derived, int? Fitted, int Untouched, int Filled);

    private static readonly Spec Qc = new("QC", "All QCs", "assets/reference/qc-selected-part-list-history-20261203.xlsx", "assets/reference/qc-selected-part-list-history-20261206.xlsx", "assets/reference/qc-selected-part-list-history-20261207.xlsx",
        "Cict.EqMaintenance.QcPartRegister.xlsx", 341, 14, 9, 10, 11, 14, null, 2715, 2059);
    private static readonly Spec Rtg = new("RTG", "All RTGs", "assets/reference/rtg-selected-part-list-final-20261203.xlsx", "assets/reference/rtg-selected-part-list-final-20261206.xlsx", "assets/reference/rtg-selected-part-list-final-20261206.xlsx",
        "Cict.EqMaintenance.RtgPartRegister.xlsx", 164, 46, 10, 11, 12, -1, 15, 5288, 2256);

    public static TheoryData<string> Kinds => new() { "QC", "RTG" };

    [Theory, MemberData(nameof(Kinds))]
    public void The_app_embeds_the_current_list(string kind)
    {
        var spec = kind == "QC" ? Qc : Rtg;
        var infrastructure = typeof(PartWorkbookImporter).Assembly;
        using var stream = infrastructure.GetManifestResourceStream(spec.Resource)!;
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        // QC: the 07_12 list (Repair-U2ah, Long rail life 180 months); RTG: the 06_12 list. The 06_12 QC list stays as the baseline of the data test below.
        Assert.Equal(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(P06Database.Ref(spec.Embedded)))), Convert.ToHexString(SHA256.HashData(bytes.ToArray())));
        Assert.NotEqual(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(P06Database.Ref(spec.Old)))), Convert.ToHexString(SHA256.HashData(bytes.ToArray())));
    }

    [Theory, MemberData(nameof(Kinds))]
    public void Every_row_has_a_due_date_untouched_rows_are_identical_and_filled_rows_follow_the_rules(string kind)
    {
        var spec = kind == "QC" ? Qc : Rtg;
        var before = ReadList(P06Database.Ref(spec.Old), spec.Sheet);
        var after = ReadList(P06Database.Ref(spec.New), spec.Sheet);
        Assert.Equal(spec.Parts * spec.Cranes, before.Rows.Count);
        Assert.Equal(before.Rows.Count, after.Rows.Count);
        var latestHistory = before.History;
        int untouched = 0, filled = 0, noStart = 0;
        var seen = new HashSet<DateOnly>();
        for (var i = 0; i < before.Rows.Count; i++)
        {
            var old = before.Rows[i];
            var now = after.Rows[i];
            Assert.NotNull(now[spec.Due]);                                   // every list row has a due date now
            if (old[spec.Due] is not null)
            {
                untouched++;
                Assert.Equal(old, now);                                      // byte-for-byte the same values, every column
                continue;
            }
            filled++;
            var due = Date(now[spec.Due]!);
            Assert.InRange(due, From, To);
            seen.Add(due);
            Assert.Equal(old[spec.Remark] is null ? Remark : $"{old[spec.Remark]}; {Remark}", now[spec.Remark]);
            if (spec.Kind == "QC") Assert.Equal(old[spec.Derived] is null ? Derived : $"{old[spec.Derived]}; {Derived}", now[spec.Derived]);
            for (var c = 0; c < old.Length; c++)
                if (c != spec.Due && c != spec.Remark && c != spec.Life && c != spec.Derived) Assert.Equal(old[c], now[c]);
            // lifetime: kept when the row had one, else whole months from the start date to the placeholder date
            DateOnly? start = old[7] is { } last ? Date(last)
                : spec.Fitted is { } fitted && old[fitted] is { } fit ? Date(fit)
                : spec.Kind == "QC" && latestHistory.TryGetValue(string.Join('|', old[..5]), out var h) ? h : null;
            if (old[spec.Life] is not null) Assert.Equal(old[spec.Life], now[spec.Life]);
            else if (start is null) { noStart++; Assert.Null(now[spec.Life]); }
            else
            {
                var months = int.Parse(now[spec.Life]!, CultureInfo.InvariantCulture);
                Assert.InRange(months, 1, 600);
                Assert.True(start.Value.AddMonths(months) <= due && start.Value.AddMonths(months + 1) > due, $"{string.Join('|', old[..5])}: {months} months from {start} to {due}");
            }
        }
        Assert.Equal(spec.Untouched, untouched);
        Assert.Equal(spec.Filled, filled);
        Assert.Equal(spec.Kind == "QC" ? 4 : 0, noStart);                    // QC13 / QC14 anti-creeper units without any history event
        Assert.True(seen.Count > 80, "placeholder dates are spread over the whole range");
        Assert.Equal(From, seen.Min());
        Assert.Equal(To, seen.Max());
    }

    private sealed record Listing(List<string?[]> Rows, Dictionary<string, DateOnly> History);

    private static DateOnly Date(string serial) => Epoch.AddDays((int)decimal.Floor(decimal.Parse(serial, CultureInfo.InvariantCulture)));

    private static Listing ReadList(string path, string sheetName)
    {
        using var doc = SpreadsheetDocument.Open(path, false);
        var book = doc.WorkbookPart!;
        var shared = book.SharedStringTablePart?.SharedStringTable.Elements<SharedStringItem>().Select(s => s.InnerText).ToArray() ?? [];
        List<string?[]> Read(string name, int width, int firstRow)
        {
            var sheet = book.Workbook.Descendants<Sheet>().Single(s => s.Name?.Value == name);
            var worksheet = ((WorksheetPart)book.GetPartById(sheet.Id!.Value!)).Worksheet;
            var rows = new List<string?[]>();
            foreach (var row in worksheet.Descendants<Row>().Where(r => r.RowIndex!.Value >= firstRow))
            {
                var cells = new string?[width];
                foreach (var cell in row.Elements<Cell>())
                {
                    var reference = cell.CellReference!.Value!;
                    var column = reference[0] - 'A';
                    if (column >= width || reference.Length < 2 || !char.IsAsciiDigit(reference[1])) continue;
                    var value = cell.CellValue?.Text;
                    if (cell.DataType?.Value == CellValues.SharedString) value = shared[int.Parse(value!, CultureInfo.InvariantCulture)];
                    else if (cell.DataType?.Value == CellValues.InlineString) value = cell.InlineString?.InnerText;
                    cells[column] = string.IsNullOrWhiteSpace(value) ? null : value;
                }
                if (cells[0] is not null) rows.Add(cells);
            }
            return rows;
        }
        var list = Read(sheetName, 17, 5);
        var history = new Dictionary<string, DateOnly>();
        foreach (var h in Read("History", 7, 5))
        {
            var key = string.Join('|', h[..5]);
            var date = Date(h[6]!);
            if (!history.TryGetValue(key, out var existing) || date > existing) history[key] = date;
        }
        return new Listing(list, history);
    }
}
