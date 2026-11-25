using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07B;

// Real SQL Server, disposable marker/name/local-target guard and cleanup inherited from P06/P07.
public sealed class ManualStatusTests(P07Database db) : IClassFixture<P07Database>
{
    private sealed class ManualClock(DateTime now) : IClock { public DateTime UtcNow { get; set; } = now; }
    private static readonly DateTime Start = new(2026, 11, 22, 18, 29, 50, DateTimeKind.Utc);
    private static async Task<JsonElement> History(HttpApi api, Guid id) => await api.Ok(api.Get($"{A}/equipment/{id}/status-history"));
    private static object Change(string? status, Guid previous, string? reason = "P07B synthetic isolation") => new { status, reason, expectedCurrentStatusChangeId = previous };

    [Fact]
    public async Task Former_fixture_initialization_reason_is_displayed_without_rewriting_status_history()
    {
        db.RequireDb();
        const string recorded = "Synthetic fixture: isolated for development tests";
        const string display = "Isolated for development testing";
        const string code = "P07B-LEGACY-REASON";
        await using var context = db.NewContext();
        var type = await context.EquipmentTypes.SingleAsync(t => t.Code == "ES");
        var fleet = new FleetAdmin(context, new SystemClock());
        await fleet.CreateEquipmentAsync(Actors.System("previous-fixture"), new CreateEquipment(code, code, type.Id,
            null, null, null, "isolated", recorded), default, DataOrigins.DevelopmentFixture);
        var id = await db.EquipmentIdAsync(code);
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var factory = work.Factory;
        var history = await History(work.Api, id);
        var historyRow = Assert.Single(history.GetProperty("events").EnumerateArray());
        Assert.Equal(display, historyRow.GetProperty("reason").GetString());
        Assert.Equal(display, history.GetProperty("status").GetProperty("reason").GetString());
        var board = await work.Api.Ok(work.Api.Get($"{A}/fleet?q={code}"));
        var card = Assert.Single(board.GetProperty("groups").EnumerateArray().SelectMany(g => g.GetProperty("items").EnumerateArray()));
        Assert.Equal(display, card.GetProperty("status").GetProperty("reason").GetString());
        var row = await context.OperationalStatusChanges.AsNoTracking().SingleAsync(c => c.EquipmentId == id);
        Assert.Equal(historyRow.GetProperty("id").GetGuid(), row.Id);
        Assert.Equal(recorded, row.Reason);
    }

    [Fact]
    public async Task Both_statuses_survive_Colombo_midnight_D142_sync_times_due_flags_work_and_host_restart()
    {
        db.RequireDb();
        var clock = new ManualClock(Start);
        var user = await db.AddUserAsync(EqRoles.Admin);
        Guid first, second;
        JsonElement firstHistory, secondHistory;
        using (var host = db.Factory(services: s => s.AddSingleton<IClock>(clock)))
        {
            var api = new HttpApi(host.CreateClient(), user);
            var w = new Work(db, host, api);
            first = (await api.CreateEquipmentAsync("P07B-ISOLATED", status: "isolated", reason: "Explicit test initialization")).GetProperty("id").GetGuid();
            second = (await api.CreateEquipmentAsync("P07B-READY")).GetProperty("id").GetGuid();
            firstHistory = await History(api, first); secondHistory = await History(api, second);
            Assert.Equal(0, firstHistory.GetProperty("status").GetProperty("durationSeconds").GetInt64());

            // Real persisted spare record changes from due soon to overdue as the injected business clock crosses midnight.
            var qc = await db.EquipmentIdAsync("QC01");
            var pos = await db.Next("QC01");
            var qcBefore = (await History(api, qc)).GetProperty("status").GetProperty("currentChangeId").GetGuid();
            await api.Ok(api.Post($"{A}/equipment/{qc}/spare-parts", new { positionId = pos.Id, sparePartTypeId = db.SpareTypeId,
                expectedLifeMonthsOverride = 1, condition = "replaced", replacedOn = "2026-10-22", itemDescription = "P07B synthetic motor" }));
            async Task<string?> Flag() => (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={qc}"))).GetProperty("rows").EnumerateArray()
                .Single(r => r.GetProperty("position").GetProperty("id").GetGuid() == pos.Id).GetProperty("flag").GetString();
            Assert.Equal("dueSoon", await Flag());
            // D-142 archived fixture schedule: 06:00/14:00 Colombo, plus a 5-minute retry. No current scheduler exists.
            foreach (var instant in new[] { Start.AddSeconds(20), new DateTime(2026, 11, 23, 0, 30, 0, DateTimeKind.Utc),
                new DateTime(2026, 11, 23, 8, 30, 0, DateTimeKind.Utc), new DateTime(2026, 11, 23, 8, 35, 0, DateTimeKind.Utc), Start.AddDays(2) })
            {
                clock.UtcNow = instant;
                foreach (var (id, before) in new[] { (first, firstHistory), (second, secondHistory) })
                {
                    var after = await History(api, id);
                    AssertStable(before, after, (long)(instant - Start).TotalSeconds);
                }
                Assert.Equal("overdue", await Flag());
                Assert.Equal(qcBefore, (await History(api, qc)).GetProperty("status").GetProperty("currentChangeId").GetGuid());
            }
            foreach (var id in new[] { first, second })
            {
                var complete = await w.CompletedAsync(await w.CreateJobAsync(id, "repair"), "2026-11-24");
                var pending = await w.CreateJobAsync(id, "repair");
                await api.Ok(api.Post($"{A}/jobs/{Id(pending)}/cancel", new { version = Version(pending), reason = "Synthetic cancellation" }));
                await api.Ok(api.Post($"{A}/jobs/{Id(complete)}/reopen", new { version = Version(complete), reason = "Synthetic reopen" }));
                AssertStable(id == first ? firstHistory : secondHistory, await History(api, id), 172800);
            }
        }
        // Destroy and recreate the host (new service provider, EF contexts and access cache), same proven disposable database.
        using var restarted = db.Factory(services: s => s.AddSingleton<IClock>(clock));
        var reloaded = new HttpApi(restarted.CreateClient(), user);
        AssertStable(firstHistory, await History(reloaded, first), 172800);
        AssertStable(secondHistory, await History(reloaded, second), 172800);
        var old = firstHistory.GetProperty("status").GetProperty("currentChangeId").GetGuid();
            await reloaded.Ok(reloaded.Post($"{A}/equipment/{first}/status", Change("readyForOps", old, "Synthetic repair confirmed")));
        var history = await History(reloaded, first);
        Assert.Equal(2, history.GetProperty("events").GetArrayLength());
        Assert.Equal(172800, history.GetProperty("events")[1].GetProperty("durationSeconds").GetInt64());
        Assert.Equal(0, history.GetProperty("status").GetProperty("durationSeconds").GetInt64());
        AssertStable(secondHistory, await History(reloaded, second), 172800);
    }

    private static void AssertStable(JsonElement before, JsonElement after, long duration)
    {
        var a = after.GetProperty("status"); var b = before.GetProperty("status");
        foreach (var field in new[] { "current", "currentChangeId", "sinceUtc", "reason", "changedBy" }) Assert.Equal(b.GetProperty(field).GetRawText(), a.GetProperty(field).GetRawText());
        Assert.Equal(duration, a.GetProperty("durationSeconds").GetInt64());
        Assert.Equal(before.GetProperty("events").GetArrayLength(), after.GetProperty("events").GetArrayLength());
    }

    [Fact]
    public async Task Concurrent_same_key_retries_replay_once_different_keys_conflict_and_changed_payload_is_refused()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = w.Factory;
        var id = (await w.Api.CreateEquipmentAsync("P07B-RACE")).GetProperty("id").GetGuid();
        var before = await History(w.Api, id);
        var previous = before.GetProperty("status").GetProperty("currentChangeId").GetGuid();
        var key = Guid.NewGuid(); var body = Change("isolated", previous);
        var race = await Task.WhenAll(w.Api.Post($"{A}/equipment/{id}/status", body, key), w.Api.Post($"{A}/equipment/{id}/status", body, key));
        Assert.All(race, r => Assert.Equal(HttpStatusCode.Created, r.Status));
        Assert.Single(race, r => r.Raw.Headers.Contains("Idempotent-Replayed"));
        Assert.Equal(race[0].Body.GetRawText(), race[1].Body.GetRawText());
        var changed = await w.Api.Post($"{A}/equipment/{id}/status", Change("readyForOps", previous), key);
        Assert.Equal("idempotency_key_reused", HttpApi.Code(changed.Body));
        var stale = await w.Api.Post($"{A}/equipment/{id}/status", body);
        Assert.Equal(HttpStatusCode.Conflict, stale.Status); Assert.Equal("status_changed", HttpApi.Code(stale.Body));
        Assert.Equal(2, (await History(w.Api, id)).GetProperty("events").GetArrayLength());
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE EquipmentId = '{id}' AND Action = 'status.change'"));
    }

    // Failure is injected after the equipment insert, before its first status insert. There is no product fault flag.
    private sealed class FailInitialization : SaveChangesInterceptor
    {
        public bool Enabled { get; set; } = true;
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Enabled && eventData.Context!.ChangeTracker.Entries<OperationalStatusChange>().Any(e => e.State == EntityState.Added && e.Entity.Kind == "initialization"))
                throw new InvalidOperationException("P07B test-only failure before initialization");
            return ValueTask.FromResult(result);
        }
    }

    [Fact]
    public async Task Initialization_failure_rolls_back_equipment_event_audit_and_idempotency_then_same_key_can_succeed()
    {
        db.RequireDb();
        var fault = new FailInitialization(); var user = await db.AddUserAsync(EqRoles.Admin);
        using var host = db.Factory(services: s => s.AddDbContext<EqDbContext>(o => o.AddInterceptors(fault)));
        var api = new HttpApi(host.CreateClient(), user);
        var body = new { code = "P07B-ATOMIC", equipmentTypeId = await api.TypeIdAsync("QC"), initialStatus = "isolated", initialStatusReason = "Synthetic initialization" };
        var key = Guid.NewGuid();
        var counts = await db.ScalarAsync("SELECT COUNT(*) FROM eq.OperationalStatusChange");
        var audit = await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry");
        var refused = await api.Post($"{A}/admin/equipment", body, key);
        Assert.Equal(HttpStatusCode.InternalServerError, refused.Status);
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment WHERE Code = 'P07B-ATOMIC'"));
        Assert.Equal(counts, await db.ScalarAsync("SELECT COUNT(*) FROM eq.OperationalStatusChange"));
        Assert.Equal(audit, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry"));
        fault.Enabled = false;
        var success = await api.Ok(api.Post($"{A}/admin/equipment", body, key));
        var history = await History(api, success.GetProperty("id").GetGuid());
        Assert.Single(history.GetProperty("events").EnumerateArray());
        Assert.Equal(user.Binding, history.GetProperty("events")[0].GetProperty("recordedBy").GetProperty("profileId").GetGuid());
        var replay = await api.Post($"{A}/admin/equipment", body, key);
        Assert.True(replay.Raw.Headers.Contains("Idempotent-Replayed"));
    }

    [Fact]
    public async Task Registration_reactivation_and_changes_reject_legacy_values_without_partial_events()
    {
        db.RequireDb(); var w = await Work.StartAsync(db, role: EqRoles.Admin); using var host = w.Factory;
        var type = await w.Api.TypeIdAsync("QC");
        foreach (var invalid in new string?[] { null, "", "maintenance", "unreported", "breakdown", "automatic", "unknown", "Isolated" })
        {
            var refused = await w.Api.Post($"{A}/admin/equipment", new { code = "P07B-INVALID", equipmentTypeId = type, initialStatus = invalid });
            Assert.Equal((HttpStatusCode)422, refused.Status); Assert.Equal("invalid_status", HttpApi.Code(refused.Body));
        }
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment WHERE Code = 'P07B-INVALID'"));
        var e = await w.Api.CreateEquipmentAsync("P07B-ACTIVATE"); var id = e.GetProperty("id").GetGuid();
        var h = await History(w.Api, id); var previous = h.GetProperty("status").GetProperty("currentChangeId").GetGuid();
        foreach (var invalid in new string?[] { null, "", "maintenance", "unreported", "breakdown", "automatic", "unknown" })
            Assert.Equal("invalid_status", HttpApi.Code((await w.Api.Post($"{A}/equipment/{id}/status", Change(invalid, previous))).Body));
        foreach (var reason in new string?[] { null, "", "   " })
            Assert.Equal("reason_required", HttpApi.Code((await w.Api.Post($"{A}/equipment/{id}/status", Change("isolated", previous, reason))).Body));
        e = await w.Api.Ok(w.Api.Post($"{A}/admin/equipment/{id}/retire", new { version = Version(e), reason = "Synthetic retirement" }));
        foreach (var invalid in new string?[] { null, "maintenance", "unreported", "breakdown", "unknown" })
            Assert.Equal("invalid_status", HttpApi.Code((await w.Api.Post($"{A}/admin/equipment/{id}/reactivate", new { version = Version(e), reason = "Synthetic reactivation", status = invalid })).Body));
        var longReason = await w.Api.Post($"{A}/admin/equipment/{id}/reactivate", new { version = Version(e), reason = "Synthetic reactivation", status = "isolated", statusReason = new string('x', 501) });
        Assert.Equal((HttpStatusCode)422, longReason.Status);
        Assert.Single((await History(w.Api, id)).GetProperty("events").EnumerateArray());
        await w.Api.Ok(w.Api.Post($"{A}/admin/equipment/{id}/reactivate", new { version = Version(e), reason = "Synthetic reactivation", status = "isolated", statusReason = "Manual inspection needed" }));
        Assert.Equal(2, (await History(w.Api, id)).GetProperty("events").GetArrayLength());
    }

    [Fact]
    public async Task Status_history_and_commands_obey_role_and_Access_matrix_and_removed_routes_are_absent()
    {
        db.RequireDb(); var w = await Work.StartAsync(db, role: EqRoles.Admin); using var host = w.Factory;
        var id = (await w.Api.CreateEquipmentAsync("P07B-RIGHTS")).GetProperty("id").GetGuid();
        var previous = (await History(w.Api, id)).GetProperty("status").GetProperty("currentChangeId").GetGuid();
        foreach (var role in new[] { EqRoles.Management, EqRoles.FacTeam })
        {
            var user = await db.AddUserAsync(role);
            Assert.Equal(HttpStatusCode.Forbidden, (await w.Api.Post($"{A}/equipment/{id}/status", Change("isolated", previous), asUser: user)).Status);
        }
        var reader = await db.AddUserAsync(EqRoles.Management);
        using (var restricted = db.Factory(realAccessMatrix: false))
        {
            restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqJobsView, false);
            var api = new HttpApi(restricted.CreateClient(), reader);
            foreach (var path in new[] { $"/equipment/{id}/status-history", "/status-board", "/status-changes" })
                Assert.Equal(HttpStatusCode.Forbidden, (await api.Get(A + path)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.Post($"{A}/equipment/{id}/status", Change("isolated", previous))).Status);
        }
        foreach (var path in new[] { "/cmms/daily-jobs", "/cmms/freshness", "/admin/cmms", "/admin/cmms/sync", "/exports/cmms/daily-jobs", $"/equipment/{id}/status/back-to-automatic" })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await w.Api.Get(A + path)).Status);
            Assert.Equal(HttpStatusCode.NotFound, (await w.Api.Post(A + path, new { })).Status);
        }
        foreach (var path in new[] { "/jobs?source=cmms", "/status-board?source=automatic" })
            Assert.Equal(HttpStatusCode.BadRequest, (await w.Api.Get(A + path)).Status);
        Assert.Equal((HttpStatusCode)422, (await w.Api.Get(A + "/jobs?kind=daily")).Status);
        Assert.Single((await History(w.Api, id)).GetProperty("events").EnumerateArray());
    }
}
