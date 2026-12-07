using System.Globalization;
using System.Reflection;
using System.Runtime.Versioning;
using System.Security.Cryptography;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Work;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ah;

/// <summary>
/// Repair-U2ah (user, 7 Dec 2026: "add 180 months (life) for long rail - left and long rail right, for all QCs.. then adjust next
/// replacement accordingly"): the embedded QC list is the 07_12 version. The 28 rows "Long rail - left side" / "Long rail - right side"
/// of QC01-QC14 have Average Lifetime 180 and Next Due Replacement = commissioning date + 180 months (2028-02-01 for QC01-QC12,
/// 2034-02-01 for QC13-QC14); every other row, in every column, is identical to the 06_12 list (kept in assets/reference as the
/// baseline). A repeat import brings the new life and date to a database with the old values, and what someone set in the app stays.
/// </summary>
public sealed class LongRailLifeTests
{
    private const string Old = "assets/reference/qc-selected-part-list-history-20261206.xlsx";
    private const string New = "assets/reference/qc-selected-part-list-history-20261207.xlsx";
    private const string Floor = "Due floor (user 3 Dec 2026)";
    private const string RemarkText = "Life 180 months (user 7 Dec 2026)";
    private const int Remark = 9, Due = 10, Life = 11, Derived = 14;
    private static readonly DateOnly Epoch = new(1899, 12, 30);
    private static readonly string[] Names = ["Long rail - left side", "Long rail - right side"];

    private static DateOnly Date(string serial) => Epoch.AddDays((int)decimal.Floor(decimal.Parse(serial, CultureInfo.InvariantCulture)));

    private static List<string?[]> ReadAllQcs(string path)
    {
        using var doc = SpreadsheetDocument.Open(path, false);
        var book = doc.WorkbookPart!;
        var shared = book.SharedStringTablePart?.SharedStringTable.Elements<SharedStringItem>().Select(s => s.InnerText).ToArray() ?? [];
        var sheet = book.Workbook.Descendants<Sheet>().Single(s => s.Name?.Value == "All QCs");
        var worksheet = ((WorksheetPart)book.GetPartById(sheet.Id!.Value!)).Worksheet;
        var rows = new List<string?[]>();
        foreach (var row in worksheet.Descendants<Row>().Where(r => r.RowIndex!.Value >= 5))
        {
            var cells = new string?[17];
            foreach (var cell in row.Elements<Cell>())
            {
                var reference = cell.CellReference!.Value!;
                var column = reference[0] - 'A';
                if (column >= 17 || reference.Length < 2 || !char.IsAsciiDigit(reference[1])) continue;
                var value = cell.CellValue?.Text;
                if (cell.DataType?.Value == CellValues.SharedString) value = shared[int.Parse(value!, CultureInfo.InvariantCulture)];
                else if (cell.DataType?.Value == CellValues.InlineString) value = cell.InlineString?.InnerText;
                cells[column] = string.IsNullOrWhiteSpace(value) ? null : value;
            }
            if (cells[0] is not null) rows.Add(cells);
        }
        return rows;
    }

    [Fact]
    public void The_app_embeds_the_07_12_list_and_only_the_28_long_rail_rows_differ_from_06_12()
    {
        using var stream = typeof(PartWorkbookImporter).Assembly.GetManifestResourceStream("Cict.EqMaintenance.QcPartRegister.xlsx")!;
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        var embedded = Convert.ToHexString(SHA256.HashData(bytes.ToArray()));
        Assert.Equal(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(P06Database.Ref(New)))), embedded);
        Assert.NotEqual(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(P06Database.Ref(Old)))), embedded);

        var before = ReadAllQcs(P06Database.Ref(Old));
        var after = ReadAllQcs(P06Database.Ref(New));
        Assert.Equal(14 * 341, before.Count);
        Assert.Equal(before.Count, after.Count);
        var changed = 0;
        for (var i = 0; i < before.Count; i++)
        {
            var (o, n) = (before[i], after[i]);
            if (o[3] != "Long rail" || !Names.Contains(o[4]))
            {
                Assert.Equal(o, n);                                         // every other row: every column identical
                continue;
            }
            changed++;
            for (var c = 0; c < o.Length; c++)
                if (c is not (Remark or Due or Life or Derived)) Assert.Equal(o[c], n[c]);
            Assert.Null(o[7]);                                              // never replaced: the start is the commissioning date (History)
            Assert.Equal("156", o[Life]);
            Assert.Equal("180", n[Life]);
            var expected = int.Parse(o[0]![2..], CultureInfo.InvariantCulture) <= 12 ? new DateOnly(2028, 2, 1) : new DateOnly(2034, 2, 1);
            Assert.Equal(expected, Date(n[Due]!));
            Assert.True(Date(n[Due]!) > Date(o[Due]!));                      // the new date is later than the floored / 156-month date
            Assert.DoesNotContain(Floor, n[Remark] ?? "");
            Assert.EndsWith(RemarkText, n[Remark]);
            Assert.EndsWith("Lifetime = user value 180 m (7 Dec 2026)", n[Derived]);
        }
        Assert.Equal(28, changed);
    }

    /// <summary>The import brings the 180 months and the new dates to a database holding the 06_12 values; an app value stays (D-476 / D-477 / D-506).</summary>
    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task A_repeat_import_brings_life_180_and_the_new_next_replacement_and_keeps_what_was_set_in_the_app()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var context = database.NewContext();
        context.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ah-test-");
        try
        {
            var clock = new SystemClock();
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(context, clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ah-test", default);
            var work = await Work.StartAsync(database, role: EqRoles.Admin);
            using var host = work.Factory;
            var api = work.Api;
            var qc = new Dictionary<string, Guid>();
            for (var n = 1; n <= 14; n++) qc[$"QC{n:00}"] = await database.EquipmentIdAsync($"QC{n:00}");

            var rails = await context.PartPositions.AsNoTracking().Where(p => qc.Values.Contains(p.EquipmentId) && p.ComponentWorkbookRow != null
                && p.State == PositionStates.Active && Names.Contains(p.DisplayName)).ToListAsync();
            Assert.Equal(28, rails.Count);
            DateOnly Expected(Guid equipment) => qc.Single(x => x.Value == equipment).Key.CompareTo("QC12") <= 0 ? new DateOnly(2028, 2, 1) : new DateOnly(2034, 2, 1);

            async Task<JsonElement> RowAsync(Guid equipment, Guid part) =>
                (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={equipment}&positionId={part}"))).GetProperty("rows")[0];

            // A fresh seed already has the new facts and the register shows them: life 180 from the workbook, next replacement from the workbook.
            foreach (var rail in rails)
            {
                var row = await RowAsync(rail.EquipmentId, rail.Id);
                Assert.Equal((180m, "workbook", "workbook", BusinessDate.Text(Expected(rail.EquipmentId))),
                    (row.GetProperty("expectedLifeMonths").GetDecimal(), row.GetProperty("expectedLifeSource").GetString(), row.GetProperty("predictionSource").GetString(),
                        row.GetProperty("nextPredictedReplacement").GetString()));
            }

            // The state a database holds from the 06_12 list: life 156 and the due floor / 2032 dates. Two parts were changed in the app.
            var qc02Left = rails.Single(p => p.EquipmentId == qc["QC02"] && p.DisplayName == Names[0]);
            var qc03Left = rails.Single(p => p.EquipmentId == qc["QC03"] && p.DisplayName == Names[0]);
            foreach (var rail in rails)
            {
                var oldDue = Expected(rail.EquipmentId) == new DateOnly(2028, 2, 1) ? new DateOnly(2027, 2, 1) : new DateOnly(2032, 2, 1);
                await context.PartPositions.Where(p => p.Id == rail.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentLifeMonths, 156m)
                    .SetProperty(p => p.ComponentWorkbookDueOn, oldDue));
            }
            await context.PartPositions.Where(p => p.Id == qc02Left.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ExpectedLifeMonthsOverride, 100));       // life set in the app
            await context.SparePartConditions.Where(c => c.PartPositionId == qc03Left.Id).ExecuteUpdateAsync(u => u.SetProperty(c => c.ManualNextReplacementOn, new DateOnly(2035, 6, 1))); // date set in the app
            context.ChangeTracker.Clear();
            foreach (var rail in rails.Where(r => r.Id != qc02Left.Id && r.Id != qc03Left.Id))
            {
                var row = await RowAsync(rail.EquipmentId, rail.Id);
                Assert.Equal(156m, row.GetProperty("expectedLifeMonths").GetDecimal());
                Assert.Equal(Expected(rail.EquipmentId) == new DateOnly(2028, 2, 1) ? "2027-02-01" : "2032-02-01", row.GetProperty("nextPredictedReplacement").GetString());
            }

            // Preview, import, preview again, import again.
            var preview = (QcPartImportReport)await new QcPartImporter(context, clock).PreviewAsync(default);
            Assert.All(preview.Equipment, e => Assert.Equal(2, e.Refreshed));                       // exactly the two long rails of each crane; nothing held
            Assert.All(preview.Equipment, e => Assert.Equal(0, e.Held));
            var imported = (QcPartImportReport)await new QcPartImporter(context, clock).ImportAsync(default);
            Assert.All(imported.Equipment, e => Assert.Equal(2, e.Refreshed));
            context.ChangeTracker.Clear();
            var again = (QcPartImportReport)await new QcPartImporter(context, clock).PreviewAsync(default);
            Assert.All(again.Equipment, e => Assert.Equal(0, e.Refreshed));

            foreach (var rail in rails)
            {
                var row = await RowAsync(rail.EquipmentId, rail.Id);
                var position = await context.PartPositions.AsNoTracking().SingleAsync(p => p.Id == rail.Id);
                Assert.Equal((180m, Expected(rail.EquipmentId)), (position.ComponentLifeMonths, position.ComponentWorkbookDueOn));   // workbook facts refreshed on all 28
                if (rail.Id == qc02Left.Id)
                {
                    // the app's life override wins: life 100 from the override, the date from the life, not the workbook
                    Assert.Equal((100m, "override", "life"), (row.GetProperty("expectedLifeMonths").GetDecimal(), row.GetProperty("expectedLifeSource").GetString(), row.GetProperty("predictionSource").GetString()));
                }
                else if (rail.Id == qc03Left.Id)
                {
                    Assert.Equal(("manual", "2035-06-01"), (row.GetProperty("predictionSource").GetString(), row.GetProperty("nextPredictedReplacement").GetString()));
                }
                else
                {
                    Assert.Equal((180m, "workbook", "workbook", BusinessDate.Text(Expected(rail.EquipmentId))),
                        (row.GetProperty("expectedLifeMonths").GetDecimal(), row.GetProperty("expectedLifeSource").GetString(), row.GetProperty("predictionSource").GetString(),
                            row.GetProperty("nextPredictedReplacement").GetString()));
                }
            }
            // The two named parts of the run prompt: QC01 and QC13 long rail left show 180 months and 2028-02-01 / 2034-02-01 from the workbook.
            foreach (var (code, date) in new[] { ("QC01", "2028-02-01"), ("QC13", "2034-02-01") })
            {
                var rail = rails.Single(p => p.EquipmentId == qc[code] && p.DisplayName == Names[0]);
                var row = await RowAsync(rail.EquipmentId, rail.Id);
                Assert.Equal((180m, date, "workbook"), (row.GetProperty("expectedLifeMonths").GetDecimal(), row.GetProperty("nextPredictedReplacement").GetString(), row.GetProperty("predictionSource").GetString()));
            }
        }
        finally
        {
            try { storage.Delete(true); } catch (IOException) { /* temp store still locked */ }
        }
    }
}
