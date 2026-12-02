using System.Net;
using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2v;

/// <summary>Repair-U2v (U2-C50, D-472, review M1): the read-time rule of the right-card visibility tick (no database).</summary>
public sealed class SpareVisibilityRuleTests
{
    private const string Due = "2026-12-20";
    private static DateOnly? Date(string? text) => text is null ? null : DateOnly.Parse(text);

    [Theory]
    // Defaults (no explicit choice): Not recorded hidden, every other part shown.
    [InlineData(null, null, null, false, false, false, false, null, "default", false)]
    [InlineData("original", null, null, false, false, false, false, null, "default", true)]
    [InlineData("replaced", "dueSoon", Due, false, false, false, false, null, "default", true)]
    // A tick shows; an untick holds while nothing has changed since (same prediction, not flagged, still Not recorded).
    [InlineData(null, null, null, true, true, false, false, null, "choice", true)]
    [InlineData(null, null, null, true, false, true, false, null, "choice", false)]
    [InlineData("original", null, null, true, false, false, false, null, "choice", false)]
    [InlineData("replaced", null, Due, true, false, false, false, Due, "choice", false)]
    // An untick ends with the first recorded condition (even without a prediction).
    [InlineData("replaced", null, null, true, false, true, false, null, "firstRecord", true)]
    // An untick made before a flag ends when the part becomes Overdue or Due soon (same predicted date).
    [InlineData("replaced", "dueSoon", Due, true, false, false, false, Due, "flagged", true)]
    // An Admin untick made during the flag holds through that cycle (Due soon -> Overdue).
    [InlineData("replaced", "dueSoon", Due, true, false, false, true, Due, "choice", false)]
    [InlineData("replaced", "overdue", Due, true, false, false, true, Due, "choice", false)]
    // Any untick ends when the predicted date changes (replaced, life or workbook change), flagged or not.
    [InlineData("replaced", null, "2027-12-20", true, false, false, false, Due, "newPrediction", true)]
    [InlineData("replaced", null, "2027-12-20", true, false, false, true, Due, "newPrediction", true)]
    [InlineData("replaced", "overdue", "2026-11-20", true, false, false, true, Due, "newPrediction", true)]
    public void Shown_in_right_card_follows_defaults_and_ends_an_untick_for_good(string? condition, string? flag, string? predicted, bool hasChoice, bool shown,
        bool whileNotRecorded, bool whileFlagged, string? storedDue, string basis, bool expected)
    {
        var choice = hasChoice ? new SparePartVisibility { Shown = shown, HiddenWhileNotRecorded = whileNotRecorded, HiddenWhileFlagged = whileFlagged, HiddenDueOn = Date(storedDue) } : null;
        Assert.Equal(expected, SparePartRegister.ShownInRightCard(condition, flag, Date(predicted), choice));
        Assert.Equal(basis, SparePartRegister.RightCardBasis(condition, flag, Date(predicted), choice));
    }

    [Fact]
    public void A_re_show_is_lasting_an_EQ_untick_does_not_return_after_the_flag_cycle()
    {
        // EQ unticks an OK part (prediction D); it becomes Due soon (shown); it is replaced and OK again (new prediction): still shown.
        var untick = new SparePartVisibility { Shown = false, HiddenDueOn = Date(Due) };
        Assert.False(SparePartRegister.ShownInRightCard("replaced", null, Date(Due), untick));
        Assert.True(SparePartRegister.ShownInRightCard("replaced", "dueSoon", Date(Due), untick));
        Assert.True(SparePartRegister.ShownInRightCard("replaced", null, Date("2027-12-20"), untick));
        // An Admin untick in the flag cycle holds until the replacement, then the part is shown again.
        var admin = new SparePartVisibility { Shown = false, HiddenWhileFlagged = true, HiddenDueOn = Date(Due) };
        Assert.False(SparePartRegister.ShownInRightCard("replaced", "overdue", Date(Due), admin));
        Assert.True(SparePartRegister.ShownInRightCard("replaced", null, Date("2027-12-20"), admin));
    }
}


/// <summary>
/// Repair-U2v (U2-C50, D-472): the right-card tick through the HTTP API on a disposable LocalDB database: defaults, the EQ write / Admin
/// rule for flagged parts, who/when and audit, automatic re-show on the first recorded condition (register and job completion) and on a
/// flag, and the Jobs Shown / Hidden filter with its counts.
/// </summary>
public class SpareVisibilityTests(P07Database db) : IClassFixture<P07Database>
{
    private static string Visibility(Guid equipment, Guid position) => $"{A}/equipment/{equipment}/positions/{position}/spare-part/visibility";

    private async Task<long> AuditAsync(Guid position) => await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'sparepart.visibility' AND EntityId = '{position}'");

    private async Task DesignateNotRecordedAsync(Guid position) =>
        await db.ExecAsync("UPDATE eq.PartPosition SET IsMajorSparePart = 1, SparePartTypeId = {0} WHERE Id = {1}", db.SpareTypeId, position); // test setup only

    private static JsonElement RowOf(JsonElement list, Guid position) =>
        list.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("position").GetProperty("id").GetGuid() == position);

    private static (bool Shown, string? Choice, string Basis) Card(JsonElement row)
    {
        var card = row.GetProperty("rightCard");
        Assert.Equal(row.GetProperty("shownInRightCard").GetBoolean(), card.GetProperty("shown").GetBoolean());
        return (card.GetProperty("shown").GetBoolean(), card.GetProperty("choice").ValueKind == JsonValueKind.Null ? null : card.GetProperty("choice").GetString(), card.GetProperty("basis").GetString()!);
    }

    private static int[] Counts(JsonElement list) =>
        new[] { "total", "overdue", "dueSoon", "notRecorded", "ok" }.Select(k => list.GetProperty("counts").GetProperty(k).GetInt32()).ToArray();

    [Fact]
    public async Task Defaults_permissions_audit_and_the_Shown_Hidden_filter_counts()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var management = await db.AddUserAsync(EqRoles.Management);
        var qc = await db.EquipmentIdAsync("QC02");
        var register = $"{A}/spare-parts?equipmentId={qc}";
        var before = await w.Api.Ok(w.Api.Get(register));
        var currentBefore = (await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc}/current-state/spare-parts?scope=equipment"))).GetProperty("rows").GetArrayLength();
        var hiddenBefore = await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden"));
        var shownBefore = await w.Api.Ok(w.Api.Get($"{register}&visibility=shown"));
        Assert.Equal(Counts(before)[0], Counts(hiddenBefore)[0] + Counts(shownBefore)[0]);

        var none = await db.Next("QC02");
        var ok = await db.Next("QC02");
        var soon = await db.Next("QC02");
        await DesignateNotRecordedAsync(none.Id);
        await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/spare-parts", new { positionId = ok.Id, sparePartTypeId = db.SpareTypeId, condition = "original", itemDescription = "Original (synthetic)" }));
        var soonRow = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/spare-parts", new { positionId = soon.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "replaced",
            replacedOn = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).AddMonths(-11).ToString("yyyy-MM-dd"), itemDescription = "Replacement (synthetic)" }));
        Assert.Equal("dueSoon", soonRow.GetProperty("flag").GetString());

        // Defaults: Not recorded hidden, all others shown; no explicit choice is stored.
        var list = await w.Api.Ok(w.Api.Get(register));
        Assert.Equal((false, null, "default"), Card(RowOf(list, none.Id)));
        Assert.Equal((true, null, "default"), Card(RowOf(list, ok.Id)));
        Assert.Equal((true, null, "default"), Card(RowOf(list, soon.Id)));
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartVisibility WHERE EquipmentId = '{qc}'"));
        var visibility = list.GetProperty("visibilityCounts");
        Assert.Equal(visibility.GetProperty("all").GetInt32(), visibility.GetProperty("shown").GetInt32() + visibility.GetProperty("hidden").GetInt32());
        Assert.Equal(hiddenBefore.GetProperty("counts").GetProperty("total").GetInt32() + 1, visibility.GetProperty("hidden").GetInt32());

        // Validation and permissions: a body is required, the position must be in the register, Management cannot change it.
        Assert.Equal((HttpStatusCode)422, (await w.Api.Put(Visibility(qc, ok.Id), new { shown = (bool?)null })).Status);
        var outside = await db.Next("QC02");
        var (ns, nb, _) = await w.Api.Put(Visibility(qc, outside.Id), new { shown = false });
        Assert.Equal((HttpStatusCode)422, ns);
        Assert.Equal("not_major_spare_part", HttpApi.Code(nb));
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Api.Put(Visibility(qc, ok.Id), new { shown = false }, management)).Status);

        // EQ write rights untick an OK part: who and when are stored and the change is audited (no reason, no approval).
        var hidden = await w.Api.Ok(w.Api.Put(Visibility(qc, ok.Id), new { shown = false }));
        Assert.Equal((false, "hidden", "choice"), Card(hidden));
        Assert.Equal(w.Api.User.Binding, hidden.GetProperty("rightCard").GetProperty("changedBy").GetProperty("profileId").GetGuid());
        Assert.True((DateTime.UtcNow - hidden.GetProperty("rightCard").GetProperty("changedUtc").GetDateTime()).TotalMinutes < 5);
        Assert.Equal(1, await AuditAsync(ok.Id));
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ApprovalRequest WHERE Operation = 'sparepart.visibility'"));
        await w.Api.Ok(w.Api.Put(Visibility(qc, ok.Id), new { shown = false })); // a repeat of the same choice changes nothing
        Assert.Equal(1, await AuditAsync(ok.Id));
        // Review L3: a request equal to the default with no stored choice writes no row and no audit entry.
        Assert.Equal((false, null, "default"), Card(await w.Api.Ok(w.Api.Put(Visibility(qc, none.Id), new { shown = false }))));
        Assert.Equal((true, null, "default"), Card(await w.Api.Ok(w.Api.Put(Visibility(qc, soon.Id), new { shown = true }))));
        Assert.Equal(0, await AuditAsync(none.Id) + await AuditAsync(soon.Id));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartVisibility WHERE EquipmentId = '{qc}'"));
        // The register row itself is unchanged by the tick (no history entry, same version).
        Assert.Equal(RowOf(list, ok.Id).GetProperty("version").GetString(), hidden.GetProperty("version").GetString());

        // A Due soon part cannot be unticked by EQ write rights (server-enforced); an Admin can.
        var (fs, fb, _) = await w.Api.Put(Visibility(qc, soon.Id), new { shown = false });
        Assert.Equal(HttpStatusCode.Forbidden, fs);
        Assert.Equal("visibility_admin_only", HttpApi.Code(fb));
        Assert.Equal(0, await AuditAsync(soon.Id));
        var adminHidden = await w.Api.Ok(w.Api.Put(Visibility(qc, soon.Id), new { shown = false }, admin));
        Assert.Equal((false, "hidden", "choice"), Card(adminHidden));
        Assert.Equal(1, await AuditAsync(soon.Id));

        // The Shown / Hidden filter narrows the rows and the tiles; the option counts stay over the whole scope.
        var hiddenList = await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden"));
        var hiddenIds = hiddenList.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("position").GetProperty("id").GetGuid()).ToHashSet();
        Assert.Superset(new HashSet<Guid> { none.Id, ok.Id, soon.Id }, hiddenIds);
        Assert.All(hiddenList.GetProperty("rows").EnumerateArray(), r => Assert.False(r.GetProperty("shownInRightCard").GetBoolean()));
        var expected = Counts(hiddenBefore);
        expected[0] += 3; expected[2] += 1; expected[3] += 1; expected[4] += 1;
        Assert.Equal(expected, Counts(hiddenList));
        Assert.Equal(hiddenList.GetProperty("rows").GetArrayLength(), Counts(hiddenList)[0]);
        var shownList = await w.Api.Ok(w.Api.Get($"{register}&visibility=shown"));
        Assert.Equal(Counts(shownBefore), Counts(shownList));
        Assert.DoesNotContain(shownList.GetProperty("rows").EnumerateArray(), r => hiddenIds.Contains(r.GetProperty("position").GetProperty("id").GetGuid()));
        var all = await w.Api.Ok(w.Api.Get($"{register}&visibility=all"));
        Assert.Equal(Counts(hiddenList).Zip(Counts(shownList), (h, s) => h + s), Counts(all));
        var hiddenSoon = await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden&flag=dueSoon"));
        Assert.Equal([soon.Id], hiddenSoon.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("position").GetProperty("id").GetGuid()));
        Assert.Equal((HttpStatusCode)422, (await w.Api.Get($"{register}&visibility=maybe")).Status);

        // The right card read (current state) carries only the effective value; nothing else changes.
        var current = await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc}/current-state/spare-parts?scope=equipment"));
        var currentOk = RowOf(current, ok.Id);
        Assert.False(currentOk.GetProperty("shownInRightCard").GetBoolean());
        Assert.False(currentOk.TryGetProperty("rightCard", out _));
        Assert.Equal(currentBefore + 3, current.GetProperty("rows").GetArrayLength());

        // An Admin ticks it again.
        Assert.Equal((true, "shown", "choice"), Card(await w.Api.Ok(w.Api.Put(Visibility(qc, soon.Id), new { shown = true }, admin))));
    }

    [Fact]
    public async Task First_recorded_condition_and_a_new_flag_show_a_part_again()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc = await db.EquipmentIdAsync("QC01");
        var register = $"{A}/spare-parts?equipmentId={qc}";

        // Register path: ticked, then unticked while Not recorded; Record Original shows it again.
        var first = await db.Next("QC01");
        await DesignateNotRecordedAsync(first.Id);
        Assert.Equal((true, "shown", "choice"), Card(await w.Api.Ok(w.Api.Put(Visibility(qc, first.Id), new { shown = true }))));
        var unticked = await w.Api.Ok(w.Api.Put(Visibility(qc, first.Id), new { shown = false }));
        Assert.Equal((false, "hidden", "choice"), Card(unticked));
        var recorded = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/positions/{first.Id}/spare-part/record-original",
            new { version = unticked.GetProperty("version").GetString(), itemDescription = "Original item (synthetic)" }));
        Assert.Equal((true, "hidden", "firstRecord"), Card(recorded));
        // Unticked again after it was recorded: the choice holds.
        Assert.Equal((false, "hidden", "choice"), Card(await w.Api.Ok(w.Api.Put(Visibility(qc, first.Id), new { shown = false }))));

        // Job path: a Not recorded part (hidden by default) gets its first condition from a completed replacement job.
        var byJob = await db.Next("QC01");
        await DesignateNotRecordedAsync(byJob.Id);
        Assert.False(Card(RowOf(await w.Api.Ok(w.Api.Get(register)), byJob.Id)).Shown);
        await w.CompletedAsync(await w.CreateJobAsync(qc, "replacement"), DaysAgo(2), Line(byJob.Id, DaysAgo(2)));
        Assert.Equal((true, null, "default"), Card(RowOf(await w.Api.Ok(w.Api.Get(register)), byJob.Id)));

        // Flag path: an OK part unticked by an EQ user shows again while Overdue; EQ cannot untick it then, an Admin can, and the Admin's
        // untick holds for that flag cycle only.
        var part = await db.Next("QC01");
        var row = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/spare-parts", new { positionId = part.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12,
            condition = "replaced", replacedOn = DaysAgo(30), itemDescription = "Replacement (synthetic)" }));
        Assert.Null(row.GetProperty("flag").GetString());
        row = await w.Api.Ok(w.Api.Put(Visibility(qc, part.Id), new { shown = false }));
        Assert.Equal((false, "hidden", "choice"), Card(row));
        await db.ExecAsync("UPDATE eq.SparePartCondition SET ReplacedOn = DATEADD(day, -400, ReplacedOn) WHERE PartPositionId = {0}", part.Id); // test setup: time passes
        row = RowOf(await w.Api.Ok(w.Api.Get(register)), part.Id);
        Assert.Equal("overdue", row.GetProperty("flag").GetString());
        Assert.Equal((true, "hidden", "flagged"), Card(row));
        var flaggedHidden = await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden&flag=overdue"));
        Assert.DoesNotContain(flaggedHidden.GetProperty("rows").EnumerateArray(), r => r.GetProperty("position").GetProperty("id").GetGuid() == part.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Api.Put(Visibility(qc, part.Id), new { shown = false })).Status);
        row = await w.Api.Ok(w.Api.Put(Visibility(qc, part.Id), new { shown = false }, admin));
        Assert.Equal((false, "hidden", "choice"), Card(row));
        Assert.Contains((await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden&flag=overdue"))).GetProperty("rows").EnumerateArray(),
            r => r.GetProperty("position").GetProperty("id").GetGuid() == part.Id);
        // A new predicted date (here a changed expected life) that is again overdue is a new flag cycle: shown again.
        await db.ExecAsync("UPDATE eq.PartPosition SET ExpectedLifeMonthsOverride = 13 WHERE Id = {0}", part.Id); // test setup only
        var again = RowOf(await w.Api.Ok(w.Api.Get(register)), part.Id);
        Assert.Equal("overdue", again.GetProperty("flag").GetString());
        Assert.NotEqual(row.GetProperty("nextPredictedReplacement").GetString(), again.GetProperty("nextPredictedReplacement").GetString());
        Assert.Equal((true, "hidden", "newPrediction"), Card(again));
        // Review M1: an Admin untick during a flag cycle ends with the replacement; the part stays shown once OK again.
        row = await w.Api.Ok(w.Api.Put(Visibility(qc, part.Id), new { shown = false }, admin));
        Assert.Equal((false, "hidden", "choice"), Card(row));
        var renewed = await ReplaceTodayAsync(w, qc, part.Id, row);
        Assert.Equal(JsonValueKind.Null, renewed.GetProperty("flag").ValueKind);
        Assert.Equal((true, "hidden", "newPrediction"), Card(renewed));
        Assert.Equal(3, await AuditAsync(first.Id));
        Assert.Equal(3, await AuditAsync(part.Id));
    }

    private static async Task<JsonElement> ReplaceTodayAsync(Work w, Guid qc, Guid position, JsonElement row) =>
        await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/positions/{position}/spare-part/record-replacement", new { version = row.GetProperty("version").GetString(),
            expectedCurrentInstallationId = row.GetProperty("currentInstallationId").GetGuid(), replacedOn = Today, itemDescription = "New replacement (synthetic)",
            removedItemKnown = false, quantity = 1, uom = "ea" }));

    [Fact]
    public async Task An_EQ_untick_holds_while_nothing_changes_and_ends_for_good_after_a_flag_and_replacement()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc = await db.EquipmentIdAsync("QC01");
        var register = $"{A}/spare-parts?equipmentId={qc}";
        var part = await db.Next("QC01");
        var row = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/spare-parts", new { positionId = part.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12,
            condition = "replaced", replacedOn = DaysAgo(30), itemDescription = "Replacement (synthetic)" }));
        row = await w.Api.Ok(w.Api.Put(Visibility(qc, part.Id), new { shown = false }));
        Assert.Equal((false, "hidden", "choice"), Card(row));
        // Unchanged prediction (a remarks edit changes no date): the untick holds.
        row = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc}/positions/{part.Id}/spare-part/remarks", new { version = row.GetProperty("version").GetString(), remarks = "Checked (synthetic)" }));
        Assert.Equal((false, "hidden", "choice"), Card(row));
        Assert.Contains((await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden"))).GetProperty("rows").EnumerateArray(),
            r => r.GetProperty("position").GetProperty("id").GetGuid() == part.Id);
        // Time passes: Due soon on the same predicted date shows it again.
        await db.ExecAsync("UPDATE eq.SparePartCondition SET ReplacedOn = DATEADD(day, -300, ReplacedOn) WHERE PartPositionId = {0}", part.Id); // test setup only
        row = RowOf(await w.Api.Ok(w.Api.Get(register)), part.Id);
        Assert.Equal("dueSoon", row.GetProperty("flag").GetString());
        Assert.Equal((true, "hidden", "flagged"), Card(row));
        // Replaced and OK again: the old untick does not come back (lasting re-show), in C# and in the Jobs SQL.
        var replaced = await ReplaceTodayAsync(w, qc, part.Id, row);
        Assert.Equal(JsonValueKind.Null, replaced.GetProperty("flag").ValueKind);
        Assert.Equal((true, "hidden", "newPrediction"), Card(replaced));
        Assert.Contains((await w.Api.Ok(w.Api.Get($"{register}&visibility=shown"))).GetProperty("rows").EnumerateArray(),
            r => r.GetProperty("position").GetProperty("id").GetGuid() == part.Id);
        Assert.DoesNotContain((await w.Api.Ok(w.Api.Get($"{register}&visibility=hidden"))).GetProperty("rows").EnumerateArray(),
            r => r.GetProperty("position").GetProperty("id").GetGuid() == part.Id);
        Assert.Equal(1, await AuditAsync(part.Id));
    }
}

/// <summary>Repair-U2v (U2-C50): the new migration completes a partial schema and can run again without changing data.</summary>
public class SpareVisibilityMigrationTests(P07Database db) : IClassFixture<P07Database>
{
    [Fact]
    public async Task The_visibility_migration_is_idempotent_and_completes_a_partial_schema()
    {
        db.RequireDb();
        var sql = new Infrastructure.Persistence.Migrations.SparePartRightCardVisibility().UpOperations
            .OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.SqlOperation>().Single().Sql;
        var position = await db.Next("QC02");
        await db.ExecAsync("UPDATE eq.PartPosition SET IsMajorSparePart = 1, SparePartTypeId = {0} WHERE Id = {1}", db.SpareTypeId, position.Id);
        var equipment = await db.EquipmentIdAsync("QC02");
        await db.ExecAsync("INSERT INTO eq.SparePartVisibility (PartPositionId, EquipmentId, Shown, HiddenWhileNotRecorded, HiddenWhileFlagged, ChangedUtc) VALUES ({0}, {1}, 1, 0, 0, SYSUTCDATETIME())", position.Id, equipment);
        await db.ExecAsync("DROP INDEX [IX_SparePartVisibility_ChangedByProfileId] ON [eq].[SparePartVisibility]"); // a partial earlier run
        await db.ExecAsync(sql);
        await db.ExecAsync(sql);
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM sys.indexes WHERE [object_id] = OBJECT_ID(N'eq.SparePartVisibility') AND [name] LIKE 'IX[_]SparePartVisibility[_]%'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartVisibility WHERE PartPositionId = '{position.Id}' AND Shown = 1"));
        // Review L2: Down refuses to drop stored choices.
        var guard = new Infrastructure.Persistence.Migrations.SparePartRightCardVisibility().DownOperations
            .OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.SqlOperation>().First().Sql;
        var refused = await Assert.ThrowsAnyAsync<Exception>(() => db.ExecAsync(guard));
        Assert.Contains("Cannot roll back the right-card visibility choices", refused.Message);
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartVisibility WHERE PartPositionId = '{position.Id}'"));
    }
}

/// <summary>Repair-U2v (U2-C50): a QC workbook re-import keeps explicit choices and its recorded condition shows a part again.</summary>
public sealed class SpareVisibilityImportTests
{
    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Qc_import_follows_the_default_and_keeps_explicit_choices()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(2));
        var clock = new SystemClock();
        var storage = Directory.CreateTempSubdirectory("eq-u2v-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2v-test", default);
            var qc = await database.EquipmentIdAsync("QC01");
            var work = await Work.StartAsync(database);
            await using var host = work.Factory;
            var register = $"{A}/spare-parts?equipmentId={qc}";

            // Imported parts follow the default: every Not recorded part is hidden, every other part shown.
            var list = await work.Api.Ok(work.Api.Get(register));
            Assert.Equal(list.GetProperty("counts").GetProperty("notRecorded").GetInt32(), list.GetProperty("visibilityCounts").GetProperty("hidden").GetInt32());
            Assert.All(list.GetProperty("rows").EnumerateArray(), r =>
                Assert.Equal(r.GetProperty("condition").ValueKind != JsonValueKind.Null, r.GetProperty("shownInRightCard").GetBoolean()));

            var motor = await db.PartPositions.AsNoTracking().SingleAsync(p => p.EquipmentId == qc && p.SemanticKey == "hoist.drive.motor.a");
            var kept = list.GetProperty("rows").EnumerateArray().First(r => r.GetProperty("condition").ValueKind != JsonValueKind.Null && r.GetProperty("flag").ValueKind == JsonValueKind.Null
                && r.GetProperty("position").GetProperty("id").GetGuid() != motor.Id).GetProperty("position").GetProperty("id").GetGuid();
            await work.Api.Ok(work.Api.Put($"{A}/equipment/{qc}/positions/{kept}/spare-part/visibility", new { shown = false }));

            // Simulate the earlier import that cleared the motor's current row, then untick it while it is Not recorded.
            await db.SparePartConditions.Where(r => r.PartPositionId == motor.Id).ExecuteUpdateAsync(update => update
                .SetProperty(r => r.CurrentInstallationId, (Guid?)null).SetProperty(r => r.LastSource, "qcWorkbook")
                .SetProperty(r => r.Condition, (string?)null).SetProperty(r => r.ReplacedOn, (DateOnly?)null));
            await work.Api.Ok(work.Api.Put($"{A}/equipment/{qc}/positions/{motor.Id}/spare-part/visibility", new { shown = true }));
            var unticked = await work.Api.Ok(work.Api.Put($"{A}/equipment/{qc}/positions/{motor.Id}/spare-part/visibility", new { shown = false }));
            Assert.False(unticked.GetProperty("shownInRightCard").GetBoolean());
            Assert.Equal("hidden", unticked.GetProperty("rightCard").GetProperty("choice").GetString());

            var importer = new QcPartImporter(db, clock);
            Assert.Equal("imported", (await importer.ImportAsync(default)).Outcome);
            Assert.Equal("unchanged", (await importer.ImportAsync(default)).Outcome);

            var after = await work.Api.Ok(work.Api.Get(register));
            var motorRow = after.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("position").GetProperty("id").GetGuid() == motor.Id);
            Assert.NotEqual(JsonValueKind.Null, motorRow.GetProperty("condition").ValueKind);
            Assert.True(motorRow.GetProperty("shownInRightCard").GetBoolean());
            Assert.Equal(motorRow.GetProperty("flag").ValueKind == JsonValueKind.Null ? "firstRecord" : "flagged", motorRow.GetProperty("rightCard").GetProperty("basis").GetString());
            var keptRow = after.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("position").GetProperty("id").GetGuid() == kept);
            Assert.False(keptRow.GetProperty("shownInRightCard").GetBoolean());
            Assert.Equal("choice", keptRow.GetProperty("rightCard").GetProperty("basis").GetString());
            Assert.Equal(2, await db.SparePartVisibility.CountAsync(v => v.EquipmentId == qc));
        }
        finally { storage.Delete(recursive: true); }
    }
}
