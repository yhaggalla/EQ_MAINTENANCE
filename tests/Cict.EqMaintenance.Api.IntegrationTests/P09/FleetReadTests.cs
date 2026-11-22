using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P09;

public sealed class FleetReadTests(P07Database db) : IClassFixture<P07Database>
{
    private const string A = Work.A;
    [Fact]
    public async Task Counts_are_equipment_based_status_filters_leave_base_and_overdue_counts_positions()
    {
        db.RequireDb(); var w = await Work.StartAsync(db, role: EqRoles.Admin); using var factory = w.Factory;
        var id = await db.EquipmentIdAsync("SYN-QC01");
        var baseline = await w.Api.Ok(w.Api.Get(A + "/fleet?type=QC&q=SYN-QC"));
        var initial = baseline.GetProperty("totals").GetProperty("all").GetInt32();
        for (var i = 0; i < 3; i++) await w.CreateJobAsync(id, "repair");
        var ps = new[] { await db.Next("SYN-QC01"), await db.Next("SYN-QC01") };
        foreach (var p in ps) await w.Api.Ok(w.Api.Post($"{A}/equipment/{id}/spare-parts", new { positionId = p.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "replaced", replacedOn = "2020-01-01", itemDescription = "P09 synthetic overdue motor" }));
        var job = await w.CreateJobAsync(id);
        var lines = new List<object>(); foreach (var p in ps) lines.Add(Work.Line(p.Id, Work.DaysAgo(3), await w.CurrentInstallationAsync(id, p.Id)));
        await w.CompletedAsync(job, Work.DaysAgo(3), lines.ToArray());
        // Replacement updates the same register rows, then use original old dates on two different positions for overdue population.
        foreach (var p in new[] { await db.Next("SYN-QC01"), await db.Next("SYN-QC01") }) await w.Api.Ok(w.Api.Post($"{A}/equipment/{id}/spare-parts", new { positionId = p.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "replaced", replacedOn = "2020-01-01", itemDescription = "P09 synthetic overdue motor" }));
        var fleet = await w.Api.Ok(w.Api.Get(A + "/fleet?type=QC&q=SYN-QC&status=isolated"));
        var totals = fleet.GetProperty("totals"); Assert.Equal(initial, totals.GetProperty("all").GetInt32());
        Assert.Equal(initial, totals.GetProperty("readyForOps").GetInt32() + totals.GetProperty("isolated").GetInt32());
        var overdue = await w.Api.Ok(w.Api.Get(A + "/fleet?type=QC&q=SYN-QC&flag=overdue"));
        Assert.Equal(2, overdue.GetProperty("totals").GetProperty("sparePartsOverdue").GetInt32());
        var item = overdue.GetProperty("groups")[0].GetProperty("items").EnumerateArray().Single();
        Assert.Equal(id, item.GetProperty("id").GetGuid()); Assert.Equal(2, item.GetProperty("overdueParts").GetInt32());
        Assert.Equal(3, item.GetProperty("openJobs").GetProperty("pending").GetInt32());
    }

    [Fact]
    public async Task Hierarchy_and_current_state_keep_identity_and_allowlists_even_with_jobs_access()
    {
        db.RequireDb(); var w = await Work.StartAsync(db); using var factory = w.Factory;
        var id = await db.EquipmentIdAsync("SYN-QC02"); var p = await db.Next("SYN-QC02");
        var job = await w.CreateJobAsync(id, target: new { level = "part", partPositionId = p.Id });
        await w.CompletedAsync(job, Work.DaysAgo(2), Work.Line(p.Id, Work.DaysAgo(2)));
        var hierarchy = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}/hierarchy"));
        var positions = hierarchy.GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray()).SelectMany(s => s.GetProperty("positions").EnumerateArray()).ToList();
        Assert.Contains(positions, x => x.GetProperty("id").GetGuid() == p.Id && x.GetProperty("semanticKey").GetString() == p.Key);
        var result = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}/current-state/special?scope=part&targetId={p.Id}"));
        Assert.Equal(p.Id, result.GetProperty("targetId").GetGuid()); Assert.Equal("part", result.GetProperty("scope").GetString());
        var projected = result.GetProperty("jobs").EnumerateArray().Single();
        Assert.Equal(Work.Id(job), projected.GetProperty("id").GetString());
        foreach (var forbidden in new[] { "progress", "description", "completionNote", "corrections", "attachments", "completedBy", "lines" }) Assert.False(projected.TryGetProperty(forbidden, out _), forbidden);
        var tech = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}/current-state/technical?scope=part&targetId={p.Id}"));
        Assert.Single(tech.GetProperty("currentInstallations").EnumerateArray()); Assert.False(tech.TryGetProperty("latestEvent", out _));
        var foreign = await db.SameKeyOn("SYN-QC01", p.Key);
        var denied = await w.Api.Get($"{A}/equipment/{id}/current-state/technical?scope=part&targetId={foreign.Id}");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, denied.Status); Assert.Equal("target_not_in_equipment", P06.Api.Code(denied.Body));
    }

    [Fact]
    public async Task Hidden_work_is_absent_and_retirement_does_not_change_active_KPI_population()
    {
        db.RequireDb(); var w = await Work.StartAsync(db, role: EqRoles.Admin); using var factory = w.Factory;
        var e = await w.Api.CreateEquipmentAsync("SYN-P09-RETIRE", "ES", "isolated", "Synthetic retirement test"); var id = e.GetProperty("id").GetString();
        var job = await w.CreateJobAsync(Guid.Parse(id!), "repair");
        await w.Api.Ok(w.Api.Put($"{A}/jobs/{Work.Id(job)}/display", new { version = Work.Version(job), showOnDashboard = false, reason = "P09 synthetic" }));
        var state = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}/current-state/special")); Assert.Empty(state.GetProperty("jobs").EnumerateArray());
        job = await w.JobAsync(job);
        await w.CompletedAsync(job, Work.Today);
        e = await w.Api.Ok(w.Api.Get($"{A}/admin/equipment/{id}"));
        await w.Api.Ok(w.Api.Post($"{A}/admin/equipment/{id}/retire", new { version = e.GetProperty("version").GetString(), reason = "P09 synthetic" }));
        var fleet = await w.Api.Ok(w.Api.Get(A + "/fleet?q=SYN-P09-RETIRE&lifecycle=all"));
        Assert.Equal(0, fleet.GetProperty("totals").GetProperty("all").GetInt32()); Assert.Equal(JsonValueKind.Null, fleet.GetProperty("totals").GetProperty("readyPercent").ValueKind);
        Assert.Single(fleet.GetProperty("groups").EnumerateArray().SelectMany(g => g.GetProperty("items").EnumerateArray()));
        Assert.Equal(HttpStatusCode.OK, (await w.Api.Get($"{A}/equipment/{id}")).Status);
    }

    [Theory]
    [InlineData("SYN-RTG01")][InlineData("SYN-ES01")][InlineData("SYN-QC03")]
    public async Task Unverified_models_and_stage_one_types_are_honest_record_fallbacks(string code)
    {
        db.RequireDb(); var w = await Work.StartAsync(db); using var factory = w.Factory;
        var id = await db.EquipmentIdAsync(code); var detail = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}"));
        Assert.False(detail.GetProperty("scene").GetProperty("available").GetBoolean()); Assert.Equal(JsonValueKind.Null, detail.GetProperty("model").ValueKind);
        var tech = await w.Api.Ok(w.Api.Get($"{A}/equipment/{id}/current-state/technical"));
        Assert.Empty(tech.GetProperty("parameters").EnumerateArray()); Assert.False(tech.GetProperty("sourceReferences").GetProperty("available").GetBoolean());
    }

    [Theory]
    [InlineData("maintenance")][InlineData("unreported")][InlineData("Ready")]
    public async Task Fleet_rejects_legacy_or_unknown_current_status(string value)
    {
        db.RequireDb(); var w = await Work.StartAsync(db); using var factory = w.Factory;
        var result = await w.Api.Get(A + "/fleet?status=" + value); Assert.Equal(HttpStatusCode.UnprocessableEntity, result.Status); Assert.Equal("invalid_status", P06.Api.Code(result.Body));
    }

    [Fact]
    public async Task Large_register_has_no_silent_500_item_limit_and_empty_ratios_are_null()
    {
        db.RequireDb(); var w = await Work.StartAsync(db); using var factory = w.Factory;
        await using (var c = db.NewContext())
        {
            var type = await c.EquipmentTypes.FirstAsync(t => t.Code == "RTG"); var now = DateTime.UtcNow;
            var es = Enumerable.Range(0, 650).Select(i => new Equipment { Id = Guid.CreateVersion7(), Code = $"SYN-P09-LARGE{i:0000}", NormalizedCode = $"SYN-P09-LARGE{i:0000}", EquipmentTypeId = type.Id, CurrentStatus = i % 2 == 0 ? "readyForOps" : "isolated", CurrentStatusSinceUtc = now, LastActivityUtc = now, CreatedUtc = now, DataOrigin = "developmentFixture" }).ToList();
            c.Equipment.AddRange(es); await c.SaveChangesAsync();
            foreach (var e in es) { var change = new OperationalStatusChange { Id = Guid.CreateVersion7(), EquipmentId = e.Id, Sequence = 1, Status = e.CurrentStatus, Kind = "initialization", EffectiveUtc = now, Reason = "Explicit synthetic status for scale test" }; c.OperationalStatusChanges.Add(change); }
            await c.SaveChangesAsync(); foreach (var e in es) e.CurrentStatusChangeId = c.OperationalStatusChanges.Local.Single(x => x.EquipmentId == e.Id).Id; await c.SaveChangesAsync();
        }
        var fleet = await w.Api.Ok(w.Api.Get(A + "/fleet?q=SYN-P09-LARGE")); Assert.Equal(650, fleet.GetProperty("totals").GetProperty("all").GetInt32()); Assert.Equal(325, fleet.GetProperty("totals").GetProperty("isolated").GetInt32());
        Assert.Equal(650, fleet.GetProperty("groups").EnumerateArray().Sum(g => g.GetProperty("items").GetArrayLength()));
        var empty = await w.Api.Ok(w.Api.Get(A + "/fleet?q=SYN-P09-NO-SUCH-RECORD")); Assert.Equal(JsonValueKind.Null, empty.GetProperty("totals").GetProperty("readyPercent").ValueKind);
    }
}
