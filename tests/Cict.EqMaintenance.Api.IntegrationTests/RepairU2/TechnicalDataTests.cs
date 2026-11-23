using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Domain.Access;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2;

/// <summary>
/// U2-C02 / D-353: EQ Jobs > Technical data. Admin and EQ Team record a model-family specification value with a reason and an optional
/// source; observations stay; earlier values keep actor and time; source conflicts stay an Admin decision; Management and FAC Team read only.
/// Real host pipeline and a disposable LocalDB database (EqMaintenanceDisposable_P06Test_*).
/// </summary>
public class TechnicalDataTests(P07Database db) : IClassFixture<P07Database>
{
    private const string A = Work.A;

    private static JsonElement Item(JsonElement data, string code) => data.GetProperty("items").EnumerateArray().Single(i => i.GetProperty("code").GetString() == code);

    [Fact]
    public async Task Eq_team_records_a_value_with_reason_and_source_and_keeps_observations_and_earlier_values()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.EqTeam);
        using var host = w.Factory;
        var data = await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"));
        var model = data.GetProperty("model").GetProperty("id").GetGuid();
        var lift = Item(data, "total-lift-height");
        Assert.False(lift.GetProperty("conflict").GetBoolean());
        Assert.Equal(JsonValueKind.Null, lift.GetProperty("current").ValueKind);
        var observationsBefore = lift.GetProperty("observations").GetArrayLength();
        var rows0 = await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'total-lift-height'");

        async Task Refused(HttpStatusCode code, string problem, object body)
        {
            var (s, b, _) = await w.Api.Post($"{A}/eq/technical-data/values", body);
            Assert.Equal(code, s);
            Assert.Equal(problem, HttpApi.Code(b));
        }
        await Refused((HttpStatusCode)422, "validation_failed", new { modelId = model, parameterCode = "total-lift-height", value = "63.5", sourceNote = (string?)null, reason = "  ", expectedCurrentValueId = (Guid?)null });
        await Refused((HttpStatusCode)422, "validation_failed", new { modelId = model, parameterCode = "total-lift-height", value = "sixty", sourceNote = (string?)null, reason = "Measured (synthetic)", expectedCurrentValueId = (Guid?)null });
        await Refused((HttpStatusCode)422, "validation_failed", new { modelId = model, parameterCode = "total-lift-height", value = "99999999999999.99999", sourceNote = (string?)null, reason = "Outside storage range after rounding (synthetic)", expectedCurrentValueId = (Guid?)null });
        await Refused(HttpStatusCode.Conflict, "version_conflict", new { modelId = model, parameterCode = "total-lift-height", value = "63.5", sourceNote = (string?)null, reason = "Measured (synthetic)", expectedCurrentValueId = Guid.NewGuid() });
        Assert.Equal(rows0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'total-lift-height'"));

        var first = await w.Api.Ok(w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "total-lift-height", value = "63.5", sourceNote = "Site survey sheet 4 (synthetic)", reason = "Measured after rail works (synthetic)", expectedCurrentValueId = (Guid?)null }));
        var current = first.GetProperty("item").GetProperty("current");
        Assert.Equal(63.5m, current.GetProperty("value").GetDecimal());
        Assert.Equal("recordedValue", current.GetProperty("basis").GetString());
        Assert.Equal("Site survey sheet 4 (synthetic)", current.GetProperty("sourceNote").GetString());
        Assert.Equal(w.Api.User.Binding, current.GetProperty("by").GetProperty("profileId").GetGuid());
        Assert.Equal(observationsBefore, first.GetProperty("item").GetProperty("observations").GetArrayLength()); // source facts unchanged

        // A second user's stale view is refused; the current value is kept.
        await Refused(HttpStatusCode.Conflict, "version_conflict", new { modelId = model, parameterCode = "total-lift-height", value = "64", sourceNote = (string?)null, reason = "Stale (synthetic)", expectedCurrentValueId = (Guid?)null });
        var second = await w.Api.Ok(w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "total-lift-height", value = "63", sourceNote = (string?)null, reason = "Back to the drawing value (synthetic)", expectedCurrentValueId = current.GetProperty("id").GetGuid() }));
        var history = second.GetProperty("item").GetProperty("history").EnumerateArray().ToList();
        Assert.Single(history);
        Assert.Equal(63.5m, history[0].GetProperty("value").GetDecimal());
        Assert.Equal("Measured after rail works (synthetic)", history[0].GetProperty("reason").GetString());
        Assert.NotEqual(JsonValueKind.Null, history[0].GetProperty("supersededUtc").ValueKind);
        Assert.Equal(rows0 + 2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'total-lift-height'"));
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'total-lift-height' AND IsCurrent = 1"));
        Assert.True(await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'parameter.record'") >= 2);
    }

    [Fact]
    public async Task Source_conflicts_stay_an_Admin_decision_and_readers_cannot_record()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.EqTeam);
        using var host = w.Factory;
        var data = await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"));
        var model = data.GetProperty("model").GetProperty("id").GetGuid();
        Assert.True(Item(data, "gantry-speed").GetProperty("conflict").GetBoolean());
        var body = new { modelId = model, parameterCode = "gantry-speed", value = "46", sourceNote = (string?)null, reason = "Try to decide (synthetic)", expectedCurrentValueId = (Guid?)null };
        var (s1, b1, _) = await w.Api.Post($"{A}/eq/technical-data/values", body);
        Assert.Equal(HttpStatusCode.Conflict, s1); Assert.Equal("source_conflict", HttpApi.Code(b1));
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var (s2, b2, _) = await w.Api.Post($"{A}/eq/technical-data/values", body, asUser: admin);
        Assert.Equal(HttpStatusCode.Conflict, s2); Assert.Equal("source_conflict", HttpApi.Code(b2)); // Admin decides conflicts in Admin > Specifications only
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'gantry-speed' AND Basis = 'recordedValue'"));

        var mgmt = await db.AddUserAsync(EqRoles.Management);
        var fac = await db.AddUserAsync(EqRoles.FacTeam);
        var lift = new { modelId = model, parameterCode = "outreach", value = "70", sourceNote = (string?)null, reason = "Reader attempt (synthetic)", expectedCurrentValueId = (Guid?)null };
        Assert.Equal(HttpStatusCode.OK, (await w.Api.Get($"{A}/eq/technical-data", asUser: mgmt)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Api.Post($"{A}/eq/technical-data/values", lift, asUser: mgmt)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Api.Post($"{A}/eq/technical-data/values", lift, asUser: fac)).Status);

        // Admin and EQ Team both record non-conflicting values through EQ Jobs.
        var adminRecord = await w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "outreach", value = "70", sourceNote = "J526A00 p1", reason = "Confirmed (synthetic)", expectedCurrentValueId = (Guid?)null }, asUser: admin);
        Assert.Equal(HttpStatusCode.Created, adminRecord.Status);
        Assert.Equal("recordedValue", adminRecord.Body.GetProperty("item").GetProperty("current").GetProperty("basis").GetString());
    }
}
