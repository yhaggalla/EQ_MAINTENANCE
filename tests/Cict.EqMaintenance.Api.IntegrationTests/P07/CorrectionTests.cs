using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

/// <summary>Admin correction and reopen without losing prior or later installation history (JOB09, HIS03, DATA s5.3, s5.5).</summary>
public class CorrectionTests(P07Database db) : IClassFixture<P07Database>
{
    private async Task<long> CountAsync(string table, string where) => await db.ScalarAsync($"SELECT COUNT(*) FROM eq.{table} WHERE {where}");

    [Fact]
    public async Task Correction_and_reopen_after_a_later_replacement_keep_both_installations_and_never_reverse_the_later_one()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var motor = await db.Next("SYN-QC01");
        var jobA = await w.CompletedAsync(await w.CreateJobAsync(qc1, "replacement", title: "Older replacement A (synthetic)"), DaysAgo(10), Line(motor.Id, DaysAgo(10), item: "Motor A (synthetic)", serial: "SYN-A"));
        var installedA = await w.CurrentInstallationAsync(qc1, motor.Id);
        var jobB = await w.CompletedAsync(await w.CreateJobAsync(qc1, "replacement", title: "Later replacement B (synthetic)"), DaysAgo(5), Line(motor.Id, DaysAgo(5), installedA, item: "Motor B (synthetic)", serial: "SYN-B"));
        var installedB = await w.CurrentInstallationAsync(qc1, motor.Id);
        var lineA = jobA.GetProperty("lines")[0];

        // Undoing the older installation while the later one exists is refused (no overwrite of the later replacement).
        var (vs, vb, _) = await w.Api.Post($"{A}/jobs/{Id(jobA)}/corrections", new { version = Version(jobA), reason = "Try to void A (synthetic)", voidLines = new[] { new { lineId = lineA.GetProperty("id").GetString(), lineVersion = lineA.GetProperty("version").GetString() } } }, asUser: admin);
        Assert.Equal(HttpStatusCode.Conflict, vs);
        Assert.Equal("later_installation_exists", HttpApi.Code(vb));
        Assert.Equal(installedB, await w.CurrentInstallationAsync(qc1, motor.Id));

        // An attribute correction keeps before/after values; the event order is unaffected.
        var corrected = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(jobA)}/corrections", new
        {
            version = Version(jobA), reason = "Serial misread on site (synthetic)",
            lineAmendments = new[] { new { lineId = lineA.GetProperty("id").GetString(), lineVersion = lineA.GetProperty("version").GetString(), serialNumber = "SYN-A-CORRECTED" } },
        }, asUser: admin));
        var item = corrected.GetProperty("correction").GetProperty("items")[0];
        Assert.Equal("SYN-A", item.GetProperty("before").GetProperty("serialNumber").GetString());
        Assert.Equal("SYN-A-CORRECTED", item.GetProperty("after").GetProperty("serialNumber").GetString());
        jobA = corrected.GetProperty("job");
        Assert.Single(jobA.GetProperty("corrections").EnumerateArray());

        // Reopening alone does not reverse the installation; the later item stays current.
        var reopened = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(jobA)}/reopen", new { version = Version(jobA), reason = "Completion note incomplete (synthetic)" }, asUser: admin));
        Assert.Equal("current", reopened.GetProperty("workStatus").GetString());
        Assert.True(reopened.GetProperty("completion").GetProperty("previouslyCompleted").GetBoolean());
        Assert.Equal(installedB, await w.CurrentInstallationAsync(qc1, motor.Id));
        Assert.Equal(2, await CountAsync("InstallationEvent", $"PartPositionId = '{motor.Id}' AND VoidedUtc IS NULL"));

        // Reopened job protections (J6): EQ Team creator cannot cancel it; Admin cannot while committed lines remain.
        var (c1, cb1, _) = await w.Api.Post($"{A}/jobs/{Id(reopened)}/cancel", new { version = Version(reopened), reason = "x" });
        Assert.Equal(HttpStatusCode.Conflict, c1);
        Assert.Equal("job_previously_completed", HttpApi.Code(cb1));
        var (c2, cb2, _) = await w.Api.Post($"{A}/jobs/{Id(reopened)}/cancel", new { version = Version(reopened), reason = "x" }, asUser: admin);
        Assert.Equal(HttpStatusCode.Conflict, c2);
        Assert.Equal("job_has_committed_replacements", HttpApi.Code(cb2));
        var edit = new { version = Version(reopened), target = new { level = "equipment" }, kind = "repair", title = "x", description = (string?)null, priority = (string?)null, plannedOn = (string?)null, responsiblePerson = (string?)null };
        var (e1, eb1, _) = await w.Api.Put($"{A}/jobs/{Id(reopened)}", edit);
        Assert.Equal(HttpStatusCode.Conflict, e1);
        Assert.Equal("job_has_committed_replacements", HttpApi.Code(eb1));
        var other = await db.OtherSubAsync("SYN-QC01", motor.Sub);
        var (e2, eb2, _) = await w.Api.Put($"{A}/jobs/{Id(reopened)}", new { version = Version(reopened), target = new { level = "sub", subInstanceId = other.Sub }, kind = "replacement", title = "x", description = (string?)null, priority = (string?)null, plannedOn = (string?)null, responsiblePerson = (string?)null });
        Assert.Equal(HttpStatusCode.Conflict, e2);
        Assert.Equal("committed_lines_outside_target", HttpApi.Code(eb2));

        // Re-completion: a date before the committed line is refused, a duplicate line at the committed position is refused,
        // and zero new lines re-complete the job without a new installation event.
        var (r1, rb1, _) = await w.CompleteAsync(reopened, DaysAgo(11), []);
        Assert.Equal((HttpStatusCode)422, r1);
        Assert.Equal("replacement_after_completion", HttpApi.Code(rb1));
        var (r2, rb2, _) = await w.CompleteAsync(reopened, Today, [Line(motor.Id, Today, installedB)]);
        Assert.Equal((HttpStatusCode)422, r2);
        Assert.Equal("duplicate_position", HttpApi.Code(rb2));
        var recompleted = await w.CompletedAsync(reopened, DaysAgo(9));
        Assert.Equal("completed", recompleted.GetProperty("workStatus").GetString());
        Assert.Equal(2, await CountAsync("InstallationEvent", $"PartPositionId = '{motor.Id}'"));
        Assert.Equal(1, await CountAsync("AuditEntry", $"Action = 'job.reopen' AND EntityId = '{Id(jobA)}'"));

        // Voiding the LATER line (it is the latest event) is allowed and restores A's installation; voided rows stay readable.
        var lineB = jobB.GetProperty("lines")[0];
        var voided = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(jobB)}/corrections", new
        {
            version = Version(jobB), reason = "Wrong position recorded (synthetic)", job = new { kind = "repair" },
            voidLines = new[] { new { lineId = lineB.GetProperty("id").GetString(), lineVersion = lineB.GetProperty("version").GetString() } },
        }, asUser: admin));
        Assert.Equal("repair", voided.GetProperty("job").GetProperty("kind").GetString());
        Assert.Equal("voided", voided.GetProperty("job").GetProperty("lines")[0].GetProperty("state").GetString());
        Assert.Equal(installedA, await w.CurrentInstallationAsync(qc1, motor.Id));
        var state = await w.InstallationsAsync(qc1, motor.Id);
        Assert.Equal(2, state.GetProperty("events").GetArrayLength());
        Assert.True(state.GetProperty("events")[0].GetProperty("voided").GetBoolean());
        Assert.Contains(state.GetProperty("installations").EnumerateArray(), i => i.GetProperty("state").GetString() == "voided" && i.GetProperty("serialNumber").GetString() == "SYN-B");
        Assert.Equal("SYN-A-CORRECTED", Assert.Single(state.GetProperty("current").EnumerateArray()).GetProperty("serialNumber").GetString());
        Assert.Equal(1, await CountAsync("AuditEntry", $"Action = 'replacement.void' AND EntityId = '{lineB.GetProperty("id").GetString()}'"));
    }

    [Fact]
    public async Task Admin_voids_the_committed_lines_of_a_reopened_job_and_can_then_cancel_it()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc1 = await db.EquipmentIdAsync("SYN-QC01");
        var pos = await db.Next("SYN-QC01");
        var job = await w.CompletedAsync(await w.CreateJobAsync(qc1, "replacement"), Today, Line(pos.Id, Today));
        var reopened = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(job)}/reopen", new { version = Version(job), reason = "Entered on the wrong job (synthetic)" }, asUser: admin));
        var line = reopened.GetProperty("lines")[0];
        var corrected = (await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(reopened)}/corrections", new { version = Version(reopened), reason = "Void before cancelling (synthetic)", voidLines = new[] { new { lineId = line.GetProperty("id").GetString(), lineVersion = line.GetProperty("version").GetString() } } }, asUser: admin))).GetProperty("job");
        var cancelled = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(corrected)}/cancel", new { version = Version(corrected), reason = "Duplicate (synthetic)" }, asUser: admin));
        Assert.True(cancelled.GetProperty("isCancelled").GetBoolean());
        Assert.Equal("voided", cancelled.GetProperty("lines")[0].GetProperty("state").GetString()); // the voided rows stay in history
        Assert.Null(await w.CurrentInstallationAsync(qc1, pos.Id));
        Assert.Equal(1, await CountAsync("InstallationEvent", $"PartPositionId = '{pos.Id}'"));
    }
}
