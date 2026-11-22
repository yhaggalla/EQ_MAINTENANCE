using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Fleet;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

/// <summary>
/// Replacement completion: atomic, retry-safe and position-exact (JOB04, JOB05, JOB06, JOB08, JOB10, SP02; DATA s5.1, s5.2, s8).
/// </summary>
public class CompletionTests(P07Database db) : IClassFixture<P07Database>
{
    private async Task<long> CountAsync(string table, string where) => await db.ScalarAsync($"SELECT COUNT(*) FROM eq.{table} WHERE {where}");

    [Fact]
    public async Task Replacement_at_one_motor_with_unknown_old_item_records_exactly_that_position_without_fabricated_history()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var qc2 = await db.EquipmentIdAsync("SYN-QC02");
        var motor = await db.Next("SYN-QC01");
        var twin = await db.SameKeyOn("SYN-QC02", motor.Key);
        var empty = await w.InstallationsAsync(qc1, motor.Id);
        Assert.Equal("noWorkRecorded", empty.GetProperty("emptyState").GetString());
        Assert.Empty(empty.GetProperty("current").EnumerateArray());

        var job = await w.CreateJobAsync(qc1, "replacement", new { level = "part", partPositionId = motor.Id });
        var done = await w.CompletedAsync(job, DaysAgo(3), Line(motor.Id, DaysAgo(3), item: "Hoist motor (synthetic)", serial: "SYN-MTR-0001"));
        var line = done.GetProperty("lines")[0];
        Assert.True(line.GetProperty("removed").GetProperty("unknown").GetBoolean());
        Assert.Equal(JsonValueKind.Null, line.GetProperty("removed").GetProperty("installation").ValueKind);

        var state = await w.InstallationsAsync(qc1, motor.Id);
        var current = Assert.Single(state.GetProperty("current").EnumerateArray());
        Assert.Equal("SYN-MTR-0001", current.GetProperty("serialNumber").GetString());
        Assert.Equal(DaysAgo(3), current.GetProperty("installedOn").GetString());
        Assert.Single(state.GetProperty("installations").EnumerateArray()); // no opening installation was invented for the removed item
        var ev = Assert.Single(state.GetProperty("events").EnumerateArray());
        Assert.True(ev.GetProperty("removedUnknown").GetBoolean());
        Assert.Equal(JsonValueKind.Null, ev.GetProperty("removedItemSerial").ValueKind);

        // The same semantic key on the other QC is a different position with independent (empty) history (P1, HIS01).
        Assert.Equal("noWorkRecorded", (await w.InstallationsAsync(qc2, twin.Id)).GetProperty("emptyState").GetString());
        Assert.Equal(0, await CountAsync("InstallationEvent", $"PartPositionId = '{twin.Id}'"));
    }

    [Fact]
    public async Task Multicomponent_completion_commits_every_line_once_and_invalid_line_sets_change_nothing()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var (m1, m2, rope) = (await db.Next("SYN-QC01"), await db.Next("SYN-QC01"), await db.Next("SYN-QC01", PositionKinds.QuantityLot));
        var job = await w.CreateJobAsync(qc1, "replacement", title: "Multicomponent replacement (synthetic)");
        var done = await w.CompletedAsync(job, Today, Line(m1.Id, Today), Line(m2.Id, DaysAgo(1)), Line(rope.Id, Today, quantity: 4, uom: rope.Uom));
        Assert.Equal(3, done.GetProperty("committedLineCount").GetInt32());
        Assert.Equal(3, await CountAsync("InstallationEvent", $"ReplacementLineId IN (SELECT Id FROM eq.ReplacementLine WHERE JobId = '{Id(job)}')"));

        var (n1, n2) = (await db.Next("SYN-QC01"), await db.Next("SYN-QC01"));
        var other = await db.Next("SYN-QC02");
        var bad = await w.CreateJobAsync(qc1, "replacement", title: "Refused line sets (synthetic)");
        var lines0 = await CountAsync("ReplacementLine", "1=1");
        var events0 = await CountAsync("InstallationEvent", "1=1");
        async Task Refused(string code, params object[] lines)
        {
            var (s, b, _) = await w.CompleteAsync(bad, Today, lines);
            Assert.Equal((HttpStatusCode)422, s);
            Assert.Equal(code, HttpApi.Code(b));
        }
        await Refused("duplicate_position", Line(n1.Id, Today), Line(n2.Id, Today), Line(n1.Id, Today));
        await Refused("target_not_in_equipment", Line(n1.Id, Today), Line(other.Id, Today));
        await Refused("lines_required");
        var (late, lb, _) = await w.CompleteAsync(bad, DaysAgo(2), [Line(n1.Id, DaysAgo(2)), Line(n2.Id, Today)]);
        Assert.Equal((HttpStatusCode)422, late);
        Assert.Equal("replacement_after_completion", HttpApi.Code(lb));
        await Refused("quantity_invalid", Line(n1.Id, Today, quantity: 2));
        Assert.Equal(lines0, await CountAsync("ReplacementLine", "1=1"));
        Assert.Equal(events0, await CountAsync("InstallationEvent", "1=1"));
        Assert.Equal("pending", (await w.JobAsync(bad)).GetProperty("workStatus").GetString());

        // A line outside the job's target subtree, and lines on a repair job.
        var subJob = await w.CreateJobAsync(qc1, "replacement", new { level = "sub", subInstanceId = n1.Sub });
        var outside = await db.OtherSubAsync("SYN-QC01", n1.Sub);
        var (os, ob, _) = await w.CompleteAsync(subJob, Today, [Line(outside.Id, Today)]);
        Assert.Equal((HttpStatusCode)422, os);
        Assert.Equal("position_outside_job_target", HttpApi.Code(ob));
        var repair = await w.CreateJobAsync(qc1, "repair");
        var (rs, rb, _) = await w.CompleteAsync(repair, Today, [Line(n2.Id, Today)]);
        Assert.Equal((HttpStatusCode)422, rs);
        Assert.Equal("lines_not_allowed_for_repair", HttpApi.Code(rb));
    }

    [Fact]
    public async Task Double_click_retry_and_parallel_same_key_requests_produce_one_completion()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var pos = await db.Next("SYN-QC01");
        var job = await w.CreateJobAsync(qc1, "replacement");
        var key = Guid.NewGuid();
        var lines = new[] { Line(pos.Id, Today, item: "Retry-safe item (synthetic)") };

        // Parallel same-key submissions (double-click / retry while the first attempt still runs).
        var parallel = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => w.CompleteAsync(job, Today, lines, key)));
        Assert.All(parallel, r => Assert.Equal(HttpStatusCode.OK, r.Status));
        Assert.Single(parallel, r => !r.Raw.Headers.Contains("Idempotent-Replayed"));
        Assert.Equal(3, parallel.Count(r => r.Raw.Headers.Contains("Idempotent-Replayed")));
        Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'"));
        Assert.Equal(1, await CountAsync("JobStatusEvent", $"JobId = '{Id(job)}' AND Kind = 'completed'"));

        // A retry after a (simulated) network timeout: same key, same body -> the stored response.
        var (rs, rb, raw) = await w.CompleteAsync(job, Today, lines, key);
        Assert.Equal(HttpStatusCode.OK, rs);
        Assert.Equal("true", raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(parallel[0].Body.GetProperty("id").GetString(), rb.GetProperty("id").GetString());
        // Same key with a different body is refused; a new key on the completed job is refused by state.
        var (ds, db2, _) = await w.CompleteAsync(job, DaysAgo(1), lines, key);
        Assert.Equal((HttpStatusCode)422, ds);
        Assert.Equal("idempotency_key_reused", HttpApi.Code(db2));
        var (ns, nb, _) = await w.CompleteAsync(job, Today, lines);
        Assert.Equal(HttpStatusCode.Conflict, ns);
        Assert.Equal("job_already_completed", HttpApi.Code(nb));
        Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'"));
    }

    [Fact]
    public async Task A_failure_inside_the_completion_transaction_rolls_back_job_lines_installations_register_and_audit()
    {
        db.RequireDb();
        var faults = new SwitchableFaults();
        var w = await Work.StartAsync(db, faults);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var pos = await db.Next("SYN-QC01");
        // Designate the position as a major spare part (EQ Team "Add spare part", keep nothing recorded yet -> original baseline).
        await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/spare-parts", new { positionId = pos.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = (int?)null, condition = "original", itemDescription = "Original motor (synthetic)" }));
        var history0 = await CountAsync("SparePartConditionHistory", $"PartPositionId = '{pos.Id}'");
        var job = await w.CreateJobAsync(qc1, "replacement");
        var current = await w.CurrentInstallationAsync(qc1, pos.Id);
        var key = Guid.NewGuid();
        var lines = new[] { Line(pos.Id, Today, current, item: "New motor (synthetic)", manufacturer: "SYN-BRAND", remarks: "Fitted after inspection (synthetic)") };

        foreach (var stage in new[] { "afterInstallations", "afterRegister" })
        {
            faults.FailAt = stage;
            var (s, _, _) = await w.CompleteAsync(job, Today, lines, key);
            Assert.Equal(HttpStatusCode.InternalServerError, s);
            Assert.Equal("pending", (await w.JobAsync(job)).GetProperty("workStatus").GetString());
            Assert.Equal(0, await CountAsync("ReplacementLine", $"JobId = '{Id(job)}'"));
            Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'")); // the baseline only
            Assert.Equal(current, await w.CurrentInstallationAsync(qc1, pos.Id));
            Assert.Equal(history0, await CountAsync("SparePartConditionHistory", $"PartPositionId = '{pos.Id}'"));
            Assert.Equal(0, await CountAsync("AuditEntry", $"Action = 'job.complete' AND EntityId = '{Id(job)}'"));
            Assert.Equal(0, await CountAsync("IdempotencyRecord", $"[Key] = '{key}'"));
        }
        faults.FailAt = null;
        var (ok, done, first) = await w.CompleteAsync(job, Today, lines, key); // the client retries with the same key after the failures
        Assert.Equal(HttpStatusCode.OK, ok);
        Assert.False(first.Headers.Contains("Idempotent-Replayed"));
        var spare = done.GetProperty("lines")[0].GetProperty("sparePart");
        Assert.Equal("replaced", spare.GetProperty("condition").GetString());
        Assert.Equal("SYN-BRAND", spare.GetProperty("brand").GetString());
        Assert.Equal(Today, spare.GetProperty("replacedOn").GetString());
        Assert.Equal("Fitted after inspection (synthetic)", spare.GetProperty("remarks").GetString());
        Assert.Equal("jobCompletion", spare.GetProperty("lastSource").GetString());
        Assert.Equal(history0 + 1, await CountAsync("SparePartConditionHistory", $"PartPositionId = '{pos.Id}'"));
        // The same request replayed returns the stored response and creates no second history row or event (SP02, JOB06).
        var (rs, _, raw) = await w.CompleteAsync(job, Today, lines, key);
        Assert.Equal(HttpStatusCode.OK, rs);
        Assert.Equal("true", raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(history0 + 1, await CountAsync("SparePartConditionHistory", $"PartPositionId = '{pos.Id}'"));
        Assert.Equal(2, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'"));
    }

    [Fact]
    public async Task Quantity_lot_and_serialized_positions_keep_consistent_quantities()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var rope = await db.Next("SYN-QC01", PositionKinds.QuantityLot);
        await db.ExecAsync("UPDATE eq.PartPosition SET NominalQuantity = 4 WHERE Id = {0}", rope.Id); // test setup: a known nominal of 4 (illustrative, not a drawing fact)

        var a = await w.CreateJobAsync(qc1, "replacement", title: "Full rope set (synthetic)");
        await w.CompletedAsync(a, DaysAgo(10), Line(rope.Id, DaysAgo(10), quantity: 4, uom: rope.Uom, item: "Rope set lot A (synthetic)"));
        var s1 = await w.InstallationsAsync(qc1, rope.Id);
        Assert.Equal(4m, s1.GetProperty("knownInstalledQuantity").GetDecimal());
        var lotA = s1.GetProperty("newestOpenInstallationId").GetGuid();

        var b = await w.CreateJobAsync(qc1, "replacement", title: "Partial rope change (synthetic)");
        await w.CompletedAsync(b, DaysAgo(5), Line(rope.Id, DaysAgo(5), lotA, quantity: 1, uom: rope.Uom, mode: "partial", removedQuantity: 1, item: "Rope lot B (synthetic)"));
        var s2 = await w.InstallationsAsync(qc1, rope.Id);
        Assert.Equal(4m, s2.GetProperty("knownInstalledQuantity").GetDecimal());
        var lots = s2.GetProperty("current").EnumerateArray().ToList();
        Assert.Equal(2, lots.Count);
        Assert.Contains(lots, l => l.GetProperty("id").GetGuid() == lotA && l.GetProperty("remainingQuantity").GetDecimal() == 3m);

        var c = await w.CreateJobAsync(qc1, "replacement");
        var newest = s2.GetProperty("newestOpenInstallationId").GetGuid();
        async Task Refused(string code, object line)
        {
            var (s, body, _) = await w.CompleteAsync(c, Today, [line]);
            Assert.True(s == (HttpStatusCode)422, $"{(int)s}: {body}");
            Assert.Equal(code, HttpApi.Code(body));
        }
        await Refused("quantity_invalid", Line(rope.Id, Today, lotA, quantity: 2, uom: rope.Uom, mode: "partial", removedQuantity: 1)); // 3 + 1 - 1 + 2 = 5 > 4
        await Refused("quantity_invalid", Line(rope.Id, Today, lotA, quantity: 1, uom: rope.Uom, mode: "partial", removedQuantity: 4)); // more than the lot holds
        await Refused("quantity_invalid", Line(rope.Id, Today, newest, quantity: 4, uom: "ea"));
        var motor = await db.Next("SYN-QC01");
        await Refused("quantity_invalid", Line(motor.Id, Today, quantity: 2));
        await Refused("quantity_invalid", Line(motor.Id, Today, mode: "partial", removedQuantity: 1));
        // R01 N1: a full replacement of a multi-lot position names the newest open lot; a stale view (older lot) is refused.
        var (stale, staleBody, _) = await w.CompleteAsync(c, Today, [Line(rope.Id, Today, lotA, quantity: 4, uom: rope.Uom)]);
        Assert.Equal(HttpStatusCode.Conflict, stale);
        Assert.Equal("installation_changed", HttpApi.Code(staleBody));
        // A full replacement removes both open lots and installs one new lot of 4.
        await w.CompletedAsync(c, Today, Line(rope.Id, Today, newest, quantity: 4, uom: rope.Uom, item: "Rope set lot C (synthetic)"));
        var s3 = await w.InstallationsAsync(qc1, rope.Id);
        Assert.Single(s3.GetProperty("current").EnumerateArray());
        Assert.Equal(4m, s3.GetProperty("knownInstalledQuantity").GetDecimal());
        Assert.Equal(3, s3.GetProperty("events").GetArrayLength());
    }

    [Fact]
    public async Task A_stale_view_of_the_position_or_an_older_date_never_overwrites_the_later_installation()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var pos = await db.Next("SYN-QC01");
        var first = await w.CreateJobAsync(qc1, "replacement");
        var second = await w.CreateJobAsync(qc1, "replacement");
        await w.CompletedAsync(first, DaysAgo(2), Line(pos.Id, DaysAgo(2), item: "Installed first (synthetic)"));
        // The second job was prepared when nothing was installed: its view is stale.
        var (s1, b1, _) = await w.CompleteAsync(second, Today, [Line(pos.Id, Today, null)]);
        Assert.Equal(HttpStatusCode.Conflict, s1);
        Assert.Equal("installation_changed", HttpApi.Code(b1));
        var current = await w.CurrentInstallationAsync(qc1, pos.Id);
        var (s2, b2, _) = await w.CompleteAsync(second, DaysAgo(5), [Line(pos.Id, DaysAgo(5), current)]);
        Assert.Equal(HttpStatusCode.Conflict, s2);
        Assert.Equal("out_of_order_installation", HttpApi.Code(b2));
        Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'"));
        Assert.Equal(current, await w.CurrentInstallationAsync(qc1, pos.Id));
    }
}
