using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

/// <summary>
/// Persistent manual Ready for OPS / Isolated (JOB02, JOB13, AM05, AM06) and the spare-part condition register (SP01-SP04).
/// </summary>
public class StatusAndSparePartTests(P07Database db) : IClassFixture<P07Database>
{
    private async Task<long> CountAsync(string table, string where) => await db.ScalarAsync($"SELECT COUNT(*) FROM eq.{table} WHERE {where}");

    private static async Task<JsonElement> StatusAsync(Work w, Guid equipmentId) =>
        (await w.Api.Ok(w.Api.Get($"{A}/equipment/{equipmentId}/status-history"))).GetProperty("status");

    [Fact]
    public async Task Status_changes_require_explicit_valid_values_reasons_for_Isolated_and_a_related_job_in_scope()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var qc2 = await db.EquipmentIdAsync("QC02");
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
        var status = await StatusAsync(w, qc1);
        Assert.Equal("readyForOps", status.GetProperty("current").GetString());
        var expected = status.GetProperty("currentChangeId").GetGuid();
        var otherJob = await w.CreateJobAsync(qc2, "repair", title: "Job of another equipment (synthetic)");
        var cancelledJob = await w.CreateJobAsync(qc1, "repair");
        await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(cancelledJob)}/cancel", new { version = Version(cancelledJob), reason = "Test (synthetic)" }));
        var events0 = await CountAsync("OperationalStatusChange", $"EquipmentId = '{qc1}'");
        async Task Refused(HttpStatusCode code, string problem, object body)
        {
            var (s, b, _) = await w.Api.Post($"{A}/equipment/{qc1}/status", body);
            Assert.Equal(code, s);
            Assert.Equal(problem, HttpApi.Code(b));
        }
        await Refused((HttpStatusCode)422, "reason_required", new { status = "isolated", reason = (string?)null, relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = expected });
        await Refused((HttpStatusCode)422, "invalid_status", new { status = "maintenance", reason = "legacy", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = expected });
        await Refused((HttpStatusCode)422, "invalid_status", new { status = "unreported", reason = "legacy", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = expected });
        await Refused((HttpStatusCode)422, "invalid_status", new { status = (string?)null, reason = "omitted", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = expected });
        await Refused((HttpStatusCode)422, "validation_failed", new { status = "isolated", reason = "Gearbox fault (synthetic)", relatedJobId = Guid.Parse(Id(otherJob)), expectedCurrentStatusChangeId = expected });
        await Refused((HttpStatusCode)422, "validation_failed", new { status = "isolated", reason = "Gearbox fault (synthetic)", relatedJobId = Guid.Parse(Id(cancelledJob)), expectedCurrentStatusChangeId = expected });
        await Refused(HttpStatusCode.Conflict, "status_changed", new { status = "isolated", reason = "Gearbox fault (synthetic)", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = Guid.NewGuid() });
        await Refused((HttpStatusCode)422, "status_unchanged", new { status = "readyForOps", reason = (string?)null, relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = expected });
        Assert.Equal(events0, await CountAsync("OperationalStatusChange", $"EquipmentId = '{qc1}'"));

        var ownJob = await w.CreateJobAsync(qc1, "repair", title: "Gearbox repair (synthetic)");
        var created = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/status", new { status = "isolated", reason = "Gearbox fault (synthetic)", relatedJobId = Guid.Parse(Id(ownJob)), expectedCurrentStatusChangeId = expected }));
        var ev = created.GetProperty("event");
        Assert.Equal("isolated", ev.GetProperty("status").GetString());
        Assert.Equal("readyForOps", ev.GetProperty("previousStatus").GetString());
        Assert.Equal(w.Api.User.Binding, ev.GetProperty("recordedBy").GetProperty("profileId").GetGuid());
        Assert.Equal(Id(ownJob), ev.GetProperty("relatedJob").GetProperty("id").GetString());
        Assert.True((DateTime.UtcNow - ev.GetProperty("effectiveUtc").GetDateTime()).TotalMinutes < 5);
        var hist = await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc1}/status-history"));
        var events = hist.GetProperty("events").EnumerateArray().ToList();
        Assert.Equal("isolated", events[0].GetProperty("status").GetString());
        Assert.True(events[0].GetProperty("current").GetBoolean());
        Assert.False(events[1].GetProperty("current").GetBoolean()); // the initialization event now has a recorded end and duration
        Assert.Equal("initialization", events[^1].GetProperty("kind").GetString());

        // A type-wide job whose scope includes the equipment is accepted as the related job.
        var (ts, tw, _) = await w.Api.SendAsync(HttpMethod.Post, $"{A}/jobs", new { equipmentId = (Guid?)null, equipmentTypeCode = "QC", target = new { level = "equipment" }, kind = "project", title = "QC campaign (synthetic)", initialStatus = "current" }, approvalReason: "QC campaign scope");
        Assert.Equal(HttpStatusCode.Created, ts);
        var ready = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/status", new { status = "readyForOps", reason = "Synthetic repair confirmed", relatedJobId = Guid.Parse(Id(tw)), expectedCurrentStatusChangeId = created.GetProperty("status").GetProperty("currentChangeId").GetGuid() }));
        Assert.Equal("readyForOps", ready.GetProperty("status").GetProperty("current").GetString());
    }

    [Fact]
    public async Task Status_persists_across_job_complete_cancel_reopen_and_restart_and_is_independent_per_equipment()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc3 = await db.EquipmentIdAsync("QC03");
        var qc1 = await db.EquipmentIdAsync("QC01");
        Guid isolatedChange;
        Guid qc1Change;
        using (w.Factory)
        {
            var s = await StatusAsync(w, qc3);
            qc1Change = (await StatusAsync(w, qc1)).GetProperty("currentChangeId").GetGuid();
            var key = Guid.NewGuid();
            var body = new { status = "isolated", reason = "Long term isolation (synthetic)", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = s.GetProperty("currentChangeId").GetGuid() };
            // Two concurrent commands from the same version with different keys: one commits, the other gets 409 status_changed.
            var race = await Task.WhenAll(w.Api.Post($"{A}/equipment/{qc3}/status", body, key), w.Api.Post($"{A}/equipment/{qc3}/status", body, null, admin));
            Assert.Single(race, r => r.Status == HttpStatusCode.Created);
            Assert.Single(race, r => r.Status == HttpStatusCode.Conflict && HttpApi.Code(r.Body) == "status_changed");
            isolatedChange = (await StatusAsync(w, qc3)).GetProperty("currentChangeId").GetGuid();
            if (race[0].Status == HttpStatusCode.Created)
            {
                var (rs, _, raw) = await w.Api.Post($"{A}/equipment/{qc3}/status", body, key); // retry of the winner: replayed, no new event
                Assert.Equal(HttpStatusCode.Created, rs);
                Assert.True(raw.Headers.Contains("Idempotent-Replayed"));
            }

            // Job events never change the status (J4): complete, cancel, reopen.
            var job = await w.CompletedAsync(await w.CreateJobAsync(qc3, "repair", title: "Repair while isolated (synthetic)"), Today);
            var other = await w.CreateJobAsync(qc3, "repair");
            await w.Api.ApproveAsync(await w.Api.Post($"{A}/jobs/{Id(other)}/cancel", new { version = Version(other), reason = "Not needed (synthetic)" }), admin);
            await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(job)}/reopen", new { version = Version(job), reason = "Check (synthetic)" }, asUser: admin));
            var after = await StatusAsync(w, qc3);
            Assert.Equal("isolated", after.GetProperty("current").GetString());
            Assert.Equal(isolatedChange, after.GetProperty("currentChangeId").GetGuid());
        }
        // Restart: a new host on the same database still shows Isolated with the same event; QC01 is untouched.
        var w2 = await Work.StartAsync(db);
        using (w2.Factory)
        {
            var s = await StatusAsync(w2, qc3);
            Assert.Equal("isolated", s.GetProperty("current").GetString());
            Assert.Equal(isolatedChange, s.GetProperty("currentChangeId").GetGuid());
            Assert.Equal(qc1Change, (await StatusAsync(w2, qc1)).GetProperty("currentChangeId").GetGuid());
            var board = await w2.Api.Ok(w2.Api.Get($"{A}/status-board?type=QC"));
            Assert.Equal("isolated", board.GetProperty("items").EnumerateArray().First(i => i.GetProperty("equipment").GetProperty("id").GetGuid() == qc3).GetProperty("status").GetProperty("current").GetString());
            // Only an explicit authorized manual command returns it to Ready for OPS.
            await w2.Api.ApproveAsync(await w2.Api.Post($"{A}/equipment/{qc3}/status", new { status = "readyForOps", reason = "Repaired (synthetic)", relatedJobId = (Guid?)null, expectedCurrentStatusChangeId = isolatedChange }), admin);
            Assert.Equal("readyForOps", (await StatusAsync(w2, qc3)).GetProperty("current").GetString());
        }
        Assert.Equal(0, await CountAsync("OperationalStatusChange", $"EquipmentId = '{qc3}' AND RecordedByProfileId IS NULL AND Kind = 'change'"));
    }

    [Fact]
    public async Task Register_rows_predictions_flags_and_append_only_history_per_equipment()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc1 = await db.EquipmentIdAsync("QC01");
        var qc2 = await db.EquipmentIdAsync("QC02");
        var a = await db.Next("QC01");
        var b = await db.Next("QC01");
        var twin = await db.SameKeyOn("QC02", a.Key);

        // Not designated -> refused; designated through "Add spare part" by EQ Team with an Original item.
        var (nd, ndb, _) = await w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/record-original", new { version = (string?)null, itemDescription = "x" });
        Assert.Equal((HttpStatusCode)422, nd);
        Assert.Equal("not_major_spare_part", HttpApi.Code(ndb));
        var rowA = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/spare-parts", new { positionId = a.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = (int?)null, condition = "original", itemDescription = "Original motor (synthetic)", brand = "SYN-OEM" }));
        Assert.Equal("original", rowA.GetProperty("condition").GetString());
        Assert.Equal(120, rowA.GetProperty("expectedLifeMonths").GetInt32());
        Assert.Equal("type", rowA.GetProperty("expectedLifeSource").GetString());
        Assert.Equal(JsonValueKind.Null, rowA.GetProperty("nextPredictedReplacement").ValueKind); // commissioning date unknown -> no prediction
        Assert.Equal("commissioningDateUnknown", rowA.GetProperty("predictionUnavailableReason").GetString());
        var scope = $"{A}/spare-parts?equipmentId={qc1}&mainId={a.Main}&subId={a.Sub}&positionId={a.Id}";
        var unknown = await w.Api.Ok(w.Api.Get(scope));
        Assert.Equal(1, unknown.GetProperty("counts").GetProperty("ok").GetInt32());
        var foreign = await w.Api.Ok(w.Api.Get(scope.Replace(a.Sub.ToString(), Guid.NewGuid().ToString())));
        Assert.Equal(0, foreign.GetProperty("counts").GetProperty("total").GetInt32());
        var (dup, dupb, _) = await w.Api.Post($"{A}/equipment/{qc1}/spare-parts", new { positionId = a.Id, sparePartTypeId = db.SpareTypeId, condition = "keep" });
        Assert.Equal(HttpStatusCode.Conflict, dup);
        Assert.Equal("already_major_spare_part", HttpApi.Code(dupb));
        // The other QC from the same template keeps its own register (SP01).
        var qc2Rows = await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={qc2}"));
        Assert.DoesNotContain(qc2Rows.GetProperty("rows").EnumerateArray(), r => r.GetProperty("position").GetProperty("id").GetGuid() == twin.Id);

        // Admin records the commissioning date: the Original prediction uses it.
        var eq = await w.Api.Ok(w.Api.Get($"{A}/admin/equipment/{qc1}", admin));
        var commissioned = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).AddMonths(-121);
        await w.Api.Ok(w.Api.Put($"{A}/admin/equipment/{qc1}", new { version = eq.GetProperty("version").GetString(), code = "QC01", name = eq.GetProperty("name").GetString(), serialNumber = (string?)null, manufacturer = (string?)null, commissionedOn = commissioned.ToString("yyyy-MM-dd") }, admin));
        var list = await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={qc1}"));
        var ra = list.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("position").GetProperty("id").GetGuid() == a.Id);
        Assert.Equal(commissioned.AddMonths(120).ToString("yyyy-MM-dd"), ra.GetProperty("nextPredictedReplacement").GetString());
        Assert.Equal("overdue", ra.GetProperty("flag").GetString());

        // A replacement recorded directly in the register: replaced date + override life; due soon within 90 days.
        var rowB = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/spare-parts", new { positionId = b.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "replaced", replacedOn = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).AddMonths(-11).ToString("yyyy-MM-dd"), itemDescription = "Replacement brake (synthetic)" }));
        Assert.Equal("replaced", rowB.GetProperty("condition").GetString());
        Assert.Equal("position", rowB.GetProperty("expectedLifeSource").GetString());
        Assert.Equal("dueSoon", rowB.GetProperty("flag").GetString());
        var onlyOverdue = await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={qc1}&flag=overdue"));
        Assert.Equal(onlyOverdue.GetProperty("counts").GetProperty("overdue").GetInt32(), onlyOverdue.GetProperty("rows").GetArrayLength());
        Assert.Contains(onlyOverdue.GetProperty("rows").EnumerateArray(), r => r.GetProperty("position").GetProperty("id").GetGuid() == a.Id);
        var replacedOnly = await w.Api.Ok(w.Api.Get($"{scope}&condition=replaced"));
        Assert.Empty(replacedOnly.GetProperty("rows").EnumerateArray());
        Assert.Equal(0, replacedOnly.GetProperty("counts").GetProperty("total").GetInt32());

        // Two edits of the condition keep the previous values in the history (SP04).
        var r1 = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/remarks", new { version = ra.GetProperty("version").GetString(), remarks = "First remark (synthetic)" }));
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
        var r2 = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/amend", new { version = r1.GetProperty("version").GetString(), serialNumber = "SYN-OEM-42", reason = "Nameplate read (synthetic)" }));
        Assert.Equal("SYN-OEM-42", r2.GetProperty("serialNumber").GetString());
        var (stale, staleb, _) = await w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/remarks", new { version = r1.GetProperty("version").GetString(), remarks = "Stale" });
        Assert.Equal(HttpStatusCode.Conflict, stale);
        Assert.Equal("version_conflict", HttpApi.Code(staleb));
        var history = await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/history"));
        var rows = history.GetProperty("history").EnumerateArray().ToList();
        Assert.Equal(new[] { "registerAmend", "registerRemarks", "registerAdd" }, rows.Select(r => r.GetProperty("source").GetString()).ToArray());
        Assert.Equal(JsonValueKind.Null, rows[0].GetProperty("before").GetProperty("serialNumber").ValueKind);
        Assert.Equal("SYN-OEM-42", rows[0].GetProperty("after").GetProperty("serialNumber").GetString());
        Assert.Equal("First remark (synthetic)", rows[0].GetProperty("before").GetProperty("remarks").GetString());

        // Record Original is refused once history exists; Admin voids the latest register entry, EQ Team cannot.
        var (ro, rob, _) = await w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/record-original", new { version = r2.GetProperty("version").GetString(), itemDescription = "again" });
        Assert.Equal(HttpStatusCode.Conflict, ro);
        Assert.Equal("position_has_installation_history", HttpApi.Code(rob));
        var replaced = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/record-replacement", new { version = r2.GetProperty("version").GetString(), expectedCurrentInstallationId = r2.GetProperty("currentInstallationId").GetGuid(), replacedOn = DaysAgo(1), itemDescription = "Register replacement (synthetic)", removedItemKnown = false, quantity = 1, uom = "ea" }));
        Assert.Equal("replaced", replaced.GetProperty("condition").GetString());
        var (ev, _, _) = await w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/void-latest", new { version = replaced.GetProperty("version").GetString(), reason = "x" });
        Assert.Equal(HttpStatusCode.Forbidden, ev);
        var restored = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/positions/{a.Id}/spare-part/void-latest", new { version = replaced.GetProperty("version").GetString(), reason = "Entered on the wrong crane (synthetic)" }, asUser: admin));
        Assert.Equal("original", restored.GetProperty("condition").GetString());
        Assert.Equal("SYN-OEM-42", restored.GetProperty("serialNumber").GetString());
        Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{a.Id}' AND VoidedUtc IS NOT NULL"));
        Assert.Equal(5, await CountAsync("SparePartConditionHistory", $"PartPositionId = '{a.Id}'"));
        // The register (and its flags) never changes the operational status (S03).
        Assert.Equal(0, await CountAsync("AuditEntry", $"Action = 'status.change' AND EquipmentId = '{qc1}' AND ActorProfileId IS NULL"));
    }
}
