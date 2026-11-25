using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08;

/// <summary>
/// Scoped, de-duplicated history served to the EQ Jobs tab (HIS01, HIS02, HIS03, HIS04, JOB03; DATA s9; API s4.6). Every scope is
/// anchored to one equipment item; descendant work is included once per job with only its matching lines.
/// </summary>
public class HistoryTests(P08Database db) : IClassFixture<P08Database>
{
    private HashSet<Guid> _used => db.Used; // shared by the tests of this class (one database, one instance per test)

    private static string H(Guid equipment, string scope = "equipment", Guid? target = null, string extra = "") =>
        $"{A}/equipment/{equipment}/history?scope={scope}{(target is { } t ? $"&targetId={t}" : "")}{extra}";

    private static List<JsonElement> All(JsonElement h) =>
        [.. h.GetProperty("openJobs").EnumerateArray(), .. h.GetProperty("completedJobs").GetProperty("items").EnumerateArray()];

    private static List<string> Numbers(JsonElement h) => All(h).Select(j => j.GetProperty("number").GetString()!).ToList();

    /// <summary>Unused serialized positions of QC01: two under one sub mechanism and one under another main mechanism.</summary>
    private async Task<(PartPosition A1, PartPosition A2, PartPosition Other)> PickAsync()
    {
        await using var ctx = db.NewContext();
        var qc1 = await db.EquipmentIdAsync("QC01");
        var positions = await ctx.PartPositions.AsNoTracking().Where(p => p.EquipmentId == qc1 && p.State == PositionStates.Active && p.PositionKind == PositionKinds.Serialized)
            .OrderByDescending(p => p.SemanticKey).ToListAsync();
        positions = positions.Where(p => !_used.Contains(p.Id)).ToList();
        var group = positions.GroupBy(p => p.SubInstanceId).First(g => g.Count() >= 2);
        var a1 = group.ElementAt(0);
        var a2 = group.ElementAt(1);
        var other = positions.First(p => p.MainInstanceId != a1.MainInstanceId);
        _used.UnionWith([a1.Id, a2.Id, other.Id]);
        return (a1, a2, other);
    }

    [Fact]
    public async Task Same_semantic_position_on_two_QCs_keeps_separate_history_and_foreign_targets_are_refused()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var (qc1, qc2) = (await db.EquipmentIdAsync("QC01"), await db.EquipmentIdAsync("QC02"));
        var (motor, _, _) = await PickAsync();
        var twin = await db.SameKeyOn("QC02", motor.SemanticKey);
        var j1 = await w.CreateJobAsync(qc1, "replacement", new { level = "part", partPositionId = motor.Id }, "current", title: "QC01 motor replacement (synthetic)");
        await w.CompletedAsync(j1, DaysAgo(4), Line(motor.Id, DaysAgo(4), serial: "SYN-HIS01-QC01"));
        var j2 = await w.CreateJobAsync(qc2, "replacement", new { level = "part", partPositionId = twin.Id }, "current", title: "QC02 motor replacement (synthetic)");
        await w.CompletedAsync(j2, DaysAgo(2), Line(twin.Id, DaysAgo(2), serial: "SYN-HIS01-QC02"));

        var h1 = await w.Api.Ok(w.Api.Get(H(qc1, "part", motor.Id)));
        Assert.Equal([j1.GetProperty("number").GetString()!], Numbers(h1));
        Assert.Equal("SYN-HIS01-QC01", h1.GetProperty("position").GetProperty("current")[0].GetProperty("serialNumber").GetString());
        Assert.Equal(qc1.ToString(), h1.GetProperty("equipmentId").GetString());
        Assert.Equal(motor.Id.ToString(), h1.GetProperty("targetId").GetString()); // echoed for the client race guard (HIS05)
        var h2 = await w.Api.Ok(w.Api.Get(H(qc2, "part", twin.Id)));
        Assert.Equal([j2.GetProperty("number").GetString()!], Numbers(h2));
        Assert.DoesNotContain(j2.GetProperty("number").GetString()!, Numbers(await w.Api.Ok(w.Api.Get(H(qc1)))));
        Assert.DoesNotContain(j2.GetProperty("number").GetString()!, Numbers(await w.Api.Ok(w.Api.Get(H(qc1, "main", motor.MainInstanceId)))));

        // QC02's position, QC02's sub or a guessed id under QC01: refused, never answered with someone else's history.
        foreach (var (scope, target) in new[] { ("part", twin.Id), ("sub", twin.Sub), ("main", twin.Main), ("part", Guid.NewGuid()) })
        {
            var (st, body, _) = await w.Api.Get(H(qc1, scope, target));
            Assert.Equal(HttpStatusCode.UnprocessableEntity, st);
            Assert.Equal("target_not_in_equipment", HttpApi.Code(body));
        }
        Assert.Equal(HttpStatusCode.NotFound, (await w.Api.Get(H(Guid.NewGuid()))).Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await w.Api.Get(H(qc1, "part"))).Status); // targetId required
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Api.Get(H(qc1) + "&mesh=structure.portal")).Status);
    }

    [Fact]
    public async Task Main_and_sub_scopes_include_descendant_work_once_with_matching_lines_and_parts_are_exact()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var (a1, a2, other) = await PickAsync();

        // One equipment-level multicomponent job with three lines (two under one sub, one under another main).
        var multi = await w.CreateJobAsync(qc1, "replacement", initial: "current", title: "Multicomponent (synthetic)");
        await w.CompletedAsync(multi, DaysAgo(6), Line(a1.Id, DaysAgo(6)), Line(a2.Id, DaysAgo(6)), Line(other.Id, DaysAgo(6)));
        var subRepair = await w.CreateJobAsync(qc1, "repair", new { level = "sub", mainInstanceId = a1.MainInstanceId, subInstanceId = a1.SubInstanceId }, "current", title: "Sub repair (synthetic)");
        var equipmentRepair = await w.CreateJobAsync(qc1, "repair", title: "Equipment-level repair (synthetic)");
        var (n, s, e) = (multi.GetProperty("number").GetString()!, subRepair.GetProperty("number").GetString()!, equipmentRepair.GetProperty("number").GetString()!);

        var main = await w.Api.Ok(w.Api.Get(H(qc1, "main", a1.MainInstanceId)));
        Assert.Single(Numbers(main), x => x == n); // de-duplicated: three lines, one job
        Assert.Contains(s, Numbers(main));          // direct work on a descendant sub
        Assert.DoesNotContain(e, Numbers(main));    // JOB03: an equipment-level job without lines below is not copied in
        var inMain = All(main).Single(j => j.GetProperty("number").GetString() == n);
        Assert.Equal(new[] { a1.Id, a2.Id }.Order(), inMain.GetProperty("matchingLines").EnumerateArray().Select(l => l.GetProperty("position").GetProperty("id").GetGuid()).Order());
        Assert.Equal(3, inMain.GetProperty("lines").GetArrayLength()); // the full record stays available inside the job

        var sub = await w.Api.Ok(w.Api.Get(H(qc1, "sub", a1.SubInstanceId)));
        Assert.Equal(1, Numbers(sub).Count(x => x == n));
        Assert.Contains(s, Numbers(sub));
        Assert.Equal(2, All(sub).Single(j => j.GetProperty("number").GetString() == n).GetProperty("matchingLines").GetArrayLength());

        var part = await w.Api.Ok(w.Api.Get(H(qc1, "part", a2.Id)));
        Assert.Equal([n], Numbers(part)); // exact position: neither the sub repair nor the equipment job
        Assert.Equal(a2.Id, Assert.Single(All(part)[0].GetProperty("matchingLines").EnumerateArray()).GetProperty("position").GetProperty("id").GetGuid());

        var otherMain = await w.Api.Ok(w.Api.Get(H(qc1, "main", other.MainInstanceId)));
        Assert.Equal(other.Id, Assert.Single(All(otherMain).Single(j => j.GetProperty("number").GetString() == n).GetProperty("matchingLines").EnumerateArray()).GetProperty("position").GetProperty("id").GetGuid());

        var equipment = await w.Api.Ok(w.Api.Get(H(qc1)));
        Assert.Equal(1, Numbers(equipment).Count(x => x == n));
        Assert.Contains(e, Numbers(equipment));
        Assert.NotEmpty(equipment.GetProperty("statusChanges").EnumerateArray()); // operational status is its own section
        Assert.Equal(JsonValueKind.Null, equipment.GetProperty("installationEvents").ValueKind);
        Assert.Equal(JsonValueKind.Null, main.GetProperty("statusChanges").ValueKind);
        // Job progression is per job, separate from the replacement lines.
        Assert.Contains(inMain.GetProperty("progress").EnumerateArray(), p => p.GetProperty("kind").GetString() == "completed");

        // Cancelled work only with includeCancelled; kind filter.
        await w.Api.ApproveAsync(await w.Api.Post($"{A}/jobs/{Id(subRepair)}/cancel", new { version = Version(await w.JobAsync(subRepair)), reason = "Duplicate (synthetic)" }), await db.AddUserAsync(EqRoles.Admin));
        Assert.DoesNotContain(s, Numbers(await w.Api.Ok(w.Api.Get(H(qc1, "sub", a1.SubInstanceId)))));
        Assert.Contains(s, Numbers(await w.Api.Ok(w.Api.Get(H(qc1, "sub", a1.SubInstanceId, "&includeCancelled=true")))));
        Assert.DoesNotContain(n, Numbers(await w.Api.Ok(w.Api.Get(H(qc1, "main", a1.MainInstanceId, "&kind=repair")))));
    }

    [Fact]
    public async Task A_same_display_name_in_another_rope_category_does_not_leak_into_part_history()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        await using var ctx = db.NewContext();
        var ropes = await (from p in ctx.PartPositions join s in ctx.SubMechanismInstances on p.SubInstanceId equals s.Id join d in ctx.SubMechanismDefinitions on s.SubDefinitionId equals d.Id
                           where p.EquipmentId == qc1 && (d.Code == "015" || d.Code == "024") && p.PositionKind == PositionKinds.QuantityLot
                           select new { p.Id, p.MainInstanceId, p.SubInstanceId, d.Code }).ToListAsync();
        var hoistRope = ropes.First(r => r.Code == "015");
        var trolleyRope = ropes.First(r => r.Code == "024");
        // Test setup only: give the trolley rope set the hoist rope set's display name.
        var name = await ctx.PartPositions.Where(p => p.Id == hoistRope.Id).Select(p => p.DisplayName).SingleAsync();
        await db.ExecAsync("UPDATE eq.PartPosition SET DisplayName = {0} WHERE Id = {1}", name, trolleyRope.Id);

        var job = await w.CreateJobAsync(qc1, "repair", new { level = "part", mainInstanceId = hoistRope.MainInstanceId, subInstanceId = hoistRope.SubInstanceId, partPositionId = hoistRope.Id }, "current", title: "Hoist rope lubrication (synthetic)");
        Assert.Contains(job.GetProperty("number").GetString()!, Numbers(await w.Api.Ok(w.Api.Get(H(qc1, "part", hoistRope.Id)))));
        var trolley = await w.Api.Ok(w.Api.Get(H(qc1, "part", trolleyRope.Id)));
        Assert.Empty(All(trolley));
        Assert.Equal("noWorkRecorded", trolley.GetProperty("emptyState").GetString());
    }

    [Fact]
    public async Task Exact_position_history_keeps_every_replacement_removed_item_and_superseded_correction()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc1 = await db.EquipmentIdAsync("QC01");
        var (motor, _, _) = await PickAsync();
        var target = new { level = "part", partPositionId = motor.Id };

        var jobA = await w.CreateJobAsync(qc1, "replacement", target, "current", title: "First replacement (synthetic)");
        await w.CompletedAsync(jobA, DaysAgo(30), Line(motor.Id, DaysAgo(30), item: "Brake A (synthetic)", serial: "SYN-HIS03-A"));
        var installedA = await w.CurrentInstallationAsync(qc1, motor.Id);
        var jobB = await w.CreateJobAsync(qc1, "replacement", target, "current", title: "Second replacement (synthetic)");
        var doneB = await w.CompletedAsync(jobB, DaysAgo(20), Line(motor.Id, DaysAgo(20), expected: installedA, item: "Brake B (synthetic)", serial: "SYN-HIS03-B"));
        var installedB = await w.CurrentInstallationAsync(qc1, motor.Id);
        var jobC = await w.CreateJobAsync(qc1, "replacement", target, "current", title: "Third replacement (synthetic)");
        var doneC = await w.CompletedAsync(jobC, DaysAgo(10), Line(motor.Id, DaysAgo(10), expected: installedB, item: "Brake C (synthetic)", serial: "SYN-HIS03-C"));

        // Admin amends C's serial (audited correction), then voids C's line (latest event) and records the job as a repair.
        var lineC = doneC.GetProperty("lines")[0];
        var amended = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(doneC)}/corrections", new { version = Version(doneC), reason = "Serial misread (synthetic)",
            lineAmendments = new[] { new { lineId = lineC.GetProperty("id").GetString(), lineVersion = lineC.GetProperty("version").GetString(), serialNumber = "SYN-HIS03-C2" } } }, asUser: admin));
        var cNow = amended.GetProperty("job");
        lineC = cNow.GetProperty("lines")[0];
        await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(cNow)}/corrections", new { version = Version(cNow), reason = "Wrong job, no replacement happened (synthetic)", job = new { kind = "repair" },
            voidLines = new[] { new { lineId = lineC.GetProperty("id").GetString(), lineVersion = lineC.GetProperty("version").GetString() } } }, asUser: admin));

        var h = await w.Api.Ok(w.Api.Get(H(qc1, "part", motor.Id)));
        var jobs = h.GetProperty("completedJobs").GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(new[] { Id(jobC), Id(jobB), Id(jobA) }, jobs.Select(j => j.GetProperty("id").GetString()));          // newest completion first, each once
        var c = jobs[0];
        Assert.Empty(c.GetProperty("matchingLines").EnumerateArray());                                                      // no committed line any more
        Assert.Equal("SYN-HIS03-C2", Assert.Single(c.GetProperty("supersededLines").EnumerateArray()).GetProperty("serialNumber").GetString()); // still readable
        Assert.Equal(2, c.GetProperty("corrections").GetArrayLength());
        var b = jobs[1].GetProperty("matchingLines")[0];
        Assert.Equal("SYN-HIS03-A", b.GetProperty("removed").GetProperty("installation").GetProperty("serialNumber").GetString()); // removed item kept
        var events = h.GetProperty("installationEvents").EnumerateArray().ToList();
        Assert.Equal(new[] { 3, 2, 1 }, events.Select(x => x.GetProperty("sequence").GetInt32()));
        Assert.True(events[0].GetProperty("voided").GetBoolean());
        Assert.False(events[1].GetProperty("voided").GetBoolean());
        var position = h.GetProperty("position");
        Assert.Equal("SYN-HIS03-B", Assert.Single(position.GetProperty("current").EnumerateArray()).GetProperty("serialNumber").GetString()); // latest known installation
        var installs = position.GetProperty("installations").EnumerateArray().ToList();
        Assert.Equal(3, installs.Count);
        Assert.Contains(installs, i => i.GetProperty("serialNumber").GetString() == "SYN-HIS03-A" && i.GetProperty("state").GetString() == "closed");
        Assert.Contains(installs, i => i.GetProperty("serialNumber").GetString() == "SYN-HIS03-C2" && i.GetProperty("state").GetString() == "voided");
        Assert.Equal(3, h.GetProperty("counts").GetProperty("installationEvents").GetInt32());
        Assert.Equal(JsonValueKind.Null, h.GetProperty("emptyState").ValueKind);

        // Paging the completed section keeps every job exactly once.
        var p1 = await w.Api.Ok(w.Api.Get(H(qc1, "part", motor.Id, "&limit=2")));
        var cursor = p1.GetProperty("completedJobs").GetProperty("nextCursor").GetString();
        var p2 = await w.Api.Ok(w.Api.Get(H(qc1, "part", motor.Id, $"&limit=2&cursor={cursor}")));
        Assert.Equal(new[] { Id(jobC), Id(jobB), Id(jobA) }, p1.GetProperty("completedJobs").GetProperty("items").EnumerateArray().Concat(p2.GetProperty("completedJobs").GetProperty("items").EnumerateArray()).Select(j => j.GetProperty("id").GetString()));
        Assert.Equal(JsonValueKind.Null, p2.GetProperty("completedJobs").GetProperty("nextCursor").ValueKind);
        _ = doneB;
    }

    [Fact]
    public async Task No_records_is_an_empty_history_without_any_health_or_originality_claim_and_reads_follow_the_jobs_permission()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc3 = await db.EquipmentIdAsync("QC03");
        await using var ctx = db.NewContext();
        var untouched = await ctx.PartPositions.AsNoTracking().Where(p => p.EquipmentId == qc3 && p.State == PositionStates.Active).OrderBy(p => p.SemanticKey).FirstOrDefaultAsync();
        var (scope, target) = untouched is null ? ("equipment", (Guid?)null) : ("part", untouched.Id);
        var h = await w.Api.Ok(w.Api.Get(H(qc3, scope, target)));
        Assert.Equal("noWorkRecorded", h.GetProperty("emptyState").GetString());
        Assert.Empty(All(h));
        if (untouched is not null)
        {
            Assert.Empty(h.GetProperty("position").GetProperty("current").EnumerateArray());
            Assert.Empty(h.GetProperty("installationEvents").EnumerateArray());
        }
        var text = h.GetRawText().ToLowerInvariant();
        foreach (var claim in new[] { "healthy", "original", "neverreplaced", "never replaced", "installedon\":\"" })
            Assert.DoesNotContain(claim, text, StringComparison.Ordinal);

        var management = await db.AddUserAsync(EqRoles.Management);
        Assert.Equal(HttpStatusCode.OK, (await w.Api.Get(H(qc3), management)).Status);
        var anonymous = await w.Factory.CreateClient().SendAsync(new HttpRequestMessage(HttpMethod.Get, H(qc3)));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using var restricted = db.Factory(realAccessMatrix: false);
        restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqJobsView, false);
        var (st, body, _) = await new HttpApi(restricted.CreateClient(), management).Get(H(qc3));
        Assert.Equal(HttpStatusCode.Forbidden, st);
        Assert.Equal("feature_disabled", HttpApi.Code(body));
    }
}
