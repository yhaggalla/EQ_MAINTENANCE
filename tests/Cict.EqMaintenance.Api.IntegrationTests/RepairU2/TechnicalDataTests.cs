using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Parameters;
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
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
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

    /// <summary>
    /// D-369 as narrowed by D-380 (user decisions of 24 November 2026): observations with equal value and unit agree although only one
    /// states a condition (the drawing family's J526A00 sheet vs the component reference); differing values or units are an Admin-only
    /// conflict. The same rule holds in EQ Jobs > Technical data, Admin > Specifications and the crane Technical panel.
    /// </summary>
    [Fact]
    public async Task Equal_value_and_unit_with_one_blank_condition_agree_everywhere_and_differing_values_stay_Admin_conflicts()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.EqTeam);
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
        using var host = w.Factory;
        var data = await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"));
        var model = data.GetProperty("model").GetProperty("id").GetGuid();
        string[] agreeing = ["hoist-speed-65t", "hoist-speed-empty", "boom-hoisting-time"];
        foreach (var code in agreeing)
        {
            var item = Item(data, code);
            var obs = item.GetProperty("observations").EnumerateArray().ToList();
            Assert.True(obs.Count >= 2, code);
            Assert.Contains(obs, o => o.GetProperty("condition").ValueKind == JsonValueKind.Null);   // one source states no condition
            Assert.Contains(obs, o => o.GetProperty("condition").ValueKind == JsonValueKind.String); // the other does
            Assert.Single(obs.Select(o => (o.GetProperty("value").GetDecimal(), o.GetProperty("unit").GetString())).Distinct()); // equal value and unit
            Assert.False(item.GetProperty("conflict").GetBoolean(), code);
            Assert.Equal("singleObservation", item.GetProperty("effective").GetProperty("basis").GetString());
        }
        Assert.Equal(75m, Item(data, "hoist-speed-65t").GetProperty("effective").GetProperty("value").GetDecimal());
        Assert.True(Item(data, "gantry-speed").GetProperty("conflict").GetBoolean());        // 46 vs 45.5 m/min still differ
        Assert.True(Item(data, "trolley-motor-power").GetProperty("conflict").GetBoolean()); // 275 vs 270 kW still differ

        // Admin > Specifications and the crane Technical panel apply the same rule.
        var spec = await w.Api.Ok(w.Api.Get($"{A}/equipment-models/{model}/parameters"));
        var specItems = spec.GetProperty("items").EnumerateArray().ToList();
        foreach (var code in agreeing)
        {
            var row = specItems.Single(i => i.GetProperty("code").GetString() == code);
            Assert.False(row.GetProperty("conflict").GetBoolean(), code);
            Assert.Equal("singleObservation", row.GetProperty("effective").GetProperty("basis").GetString());
            Assert.Equal(JsonValueKind.String, row.GetProperty("effective").GetProperty("condition").ValueKind); // the stated condition is shown
        }
        Assert.True(specItems.Single(i => i.GetProperty("code").GetString() == "gantry-speed").GetProperty("conflict").GetBoolean());
        var qc = await db.EquipmentIdAsync("QC01");
        var panel = await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc}/current-state/technical?scope=equipment"));
        var hoist = panel.GetProperty("parameters").EnumerateArray().Single(p => p.GetProperty("code").GetString() == "hoist-speed-65t");
        Assert.Equal(75m, hoist.GetProperty("value").GetDecimal());
        Assert.NotEqual("conflictingSources", hoist.GetProperty("verification").GetString());
        Assert.Equal("65 t under spreader", hoist.GetProperty("condition").GetString());

        // EQ Team may now record the agreeing parameter in Jobs; a differing one is still refused.
        var recorded = await w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "hoist-speed-65t", value = "75", sourceNote = "J526A0300 p1", reason = "Confirmed on site (synthetic)", expectedCurrentValueId = (Guid?)null });
        Assert.Equal(HttpStatusCode.Created, recorded.Status);
        Assert.Equal("recordedValue", recorded.Body.GetProperty("item").GetProperty("current").GetProperty("basis").GetString());
        Assert.Equal(2, recorded.Body.GetProperty("item").GetProperty("observations").GetArrayLength()); // both source observations kept
        var (s, b, _) = await w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "gantry-speed", value = "46", sourceNote = (string?)null, reason = "Try to decide (synthetic)", expectedCurrentValueId = (Guid?)null });
        Assert.Equal(HttpStatusCode.Conflict, s); Assert.Equal("source_conflict", HttpApi.Code(b));
    }

    /// <summary>
    /// D-380 (user decision of 24 November 2026, narrowing D-369) on the imported reference data: the three known one-blank-condition cases
    /// stay agreeing and the reference conflicts are exactly the differing values (gantry speed, MH service crane, trolley motor power).
    /// </summary>
    [Fact]
    public async Task Reference_data_keeps_the_known_agreeing_cases_and_exactly_the_differing_value_conflicts()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.EqTeam);
        using var host = w.Factory;
        var data = await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"));
        var model = data.GetProperty("model").GetProperty("id").GetGuid();
        static bool Reference(JsonElement i) => !i.GetProperty("code").GetString()!.StartsWith("u2d-", StringComparison.Ordinal);
        var reference = data.GetProperty("items").EnumerateArray().Where(Reference).ToList();
        var multi = reference.Where(i => i.GetProperty("observations").GetArrayLength() >= 2).ToList();
        string[] conflicts = ["gantry-speed", "mh-service-crane-capacity", "trolley-motor-power"];
        Assert.Equal(conflicts, reference.Where(i => i.GetProperty("conflict").GetBoolean()).Select(i => i.GetProperty("code").GetString()!).Order(StringComparer.Ordinal));
        Assert.Equal(12, multi.Count);                                              // parameters with two or more source observations
        Assert.Equal(9, multi.Count(i => !i.GetProperty("conflict").GetBoolean())); // of which agreeing
        string[] oneBlank = ["boom-hoisting-time", "hoist-speed-65t", "hoist-speed-empty"];
        Assert.Equal(oneBlank, multi.Where(i => i.GetProperty("observations").EnumerateArray().Any(o => o.GetProperty("condition").ValueKind == JsonValueKind.String))
            .Select(i => i.GetProperty("code").GetString()!).Order(StringComparer.Ordinal));
        foreach (var code in oneBlank) Assert.False(Item(data, code).GetProperty("conflict").GetBoolean(), code);

        var spec = (await w.Api.Ok(w.Api.Get($"{A}/equipment-models/{model}/parameters"))).GetProperty("items").EnumerateArray().Where(Reference).ToList();
        Assert.Equal(conflicts, spec.Where(i => i.GetProperty("conflict").GetBoolean()).Select(i => i.GetProperty("code").GetString()!).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// D-380 edge cases on synthetic observations in the disposable database: one blank condition, both blank and the same non-blank
    /// condition agree; two different non-blank conditions and a differing value or unit are a conflict. EQ Jobs > Technical data,
    /// Admin > Specifications and the crane Technical panel agree; EQ Jobs refuses a conflict (also for Admin) and the Admin source-conflict
    /// decision records it as a resolved conflict.
    /// </summary>
    [Fact]
    public async Task Condition_edge_cases_follow_the_narrowed_rule_in_Jobs_Admin_and_the_crane_panel()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db, role: EqRoles.EqTeam);
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
        using var host = w.Factory;
        var model = (await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"))).GetProperty("model").GetProperty("id").GetGuid();
        (string Code, bool Conflict, (decimal V, string U, string? C)[] Obs)[] cases =
        [
            ("u2d-one-blank", false, [(75m, "m/min", "65 t under spreader"), (75m, "m/min", null)]),
            ("u2d-both-blank", false, [(45m, "m", null), (45m, "m", null)]),
            ("u2d-same-condition", false, [(180m, "m/min", "Empty spreader"), (180m, "m/min", "Empty spreader")]),
            ("u2d-different-conditions", true, [(5m, "min", "0 to 80 degrees"), (5m, "min", "single, <= 5 min")]),
            ("u2d-different-value", true, [(46m, "m/min", null), (45.5m, "m/min", null)]),
            ("u2d-different-unit", true, [(75m, "m/min", "65 t under spreader"), (75m, "m/s", "65 t under spreader")]),
        ];
        await using (var ctx = db.NewContext()) // test setup only: synthetic source observations of the drawing family
        {
            var sort = 90_000;
            foreach (var (code, _, obs) in cases)
            {
                ctx.ParameterDefinitions.Add(new ParameterDefinition
                {
                    Code = code, Label = "Repair-U2d " + code + " (synthetic)", Unit = obs[0].U, DataType = "number", Stage1Use = "technical", SortOrder = sort += 10,
                    Origin = DataOrigins.Admin, EquipmentModelId = model,
                });
                foreach (var (v, u, c) in obs)
                    ctx.ParameterObservations.Add(new ParameterObservation
                    {
                        Id = Guid.CreateVersion7(), ParameterCode = code, EquipmentModelId = model, NumericValue = v, Unit = u, Condition = c, DrawingNumber = "SYN-U2D", PdfPage = 1,
                        Verification = "visually_read_from_drawing", ObservationKey = "u2d-" + Guid.NewGuid().ToString("N"), ObservedBy = DataOrigins.Admin, RecordedUtc = DateTime.UtcNow,
                    });
            }
            await ctx.SaveChangesAsync();
        }

        var jobs = await w.Api.Ok(w.Api.Get($"{A}/eq/technical-data"));
        var spec = (await w.Api.Ok(w.Api.Get($"{A}/equipment-models/{model}/parameters"))).GetProperty("items").EnumerateArray().ToList();
        var qc = await db.EquipmentIdAsync("QC01");
        var panel = (await w.Api.Ok(w.Api.Get($"{A}/equipment/{qc}/current-state/technical?scope=equipment"))).GetProperty("parameters").EnumerateArray().ToList();
        foreach (var (code, conflict, obs) in cases)
        {
            var basis = conflict ? "unresolvedConflict" : "singleObservation";
            var item = Item(jobs, code);
            Assert.Equal(conflict, item.GetProperty("conflict").GetBoolean());
            Assert.Equal(basis, item.GetProperty("effective").GetProperty("basis").GetString());
            Assert.Equal(obs.Length, item.GetProperty("observations").GetArrayLength()); // every source observation stays listed
            var row = spec.Single(i => i.GetProperty("code").GetString() == code);
            Assert.Equal(conflict, row.GetProperty("conflict").GetBoolean());
            Assert.Equal(basis, row.GetProperty("effective").GetProperty("basis").GetString());
            var p = panel.Single(i => i.GetProperty("code").GetString() == code);
            Assert.Equal(conflict, p.GetProperty("verification").GetString() == "conflictingSources");
            if (conflict) Assert.Equal(JsonValueKind.Null, p.GetProperty("value").ValueKind);
            else Assert.Equal(obs[0].V, p.GetProperty("value").GetDecimal());
        }
        Assert.Equal("65 t under spreader", spec.Single(i => i.GetProperty("code").GetString() == "u2d-one-blank").GetProperty("effective").GetProperty("condition").GetString());

        // EQ Jobs records an agreeing parameter and refuses every conflict, also for Admin.
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var recorded = await w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = "u2d-same-condition", value = "180", sourceNote = (string?)null, reason = "Confirmed (synthetic)", expectedCurrentValueId = (Guid?)null });
        Assert.Equal(HttpStatusCode.Created, recorded.Status);
        foreach (var code in new[] { "u2d-different-conditions", "u2d-different-value", "u2d-different-unit" })
            foreach (var user in new[] { w.Api.User, admin })
            {
                var (s, b, _) = await w.Api.Post($"{A}/eq/technical-data/values", new { modelId = model, parameterCode = code, value = "5", sourceNote = (string?)null, reason = "Try to decide (synthetic)", expectedCurrentValueId = (Guid?)null }, asUser: user);
                Assert.Equal(HttpStatusCode.Conflict, s); Assert.Equal("source_conflict", HttpApi.Code(b));
            }
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'u2d-different-conditions'"));

        // The Admin source-conflict decision records the chosen condition as a resolved conflict; the observations stay.
        var decided = await w.Api.Ok(w.Api.Post($"{A}/admin/parameters/values", new { parameterCode = "u2d-different-conditions", scopeType = "equipmentModel", scopeId = model, numericValue = 5, unit = "min", condition = "0 to 80 degrees", reason = "Boom sheet governs (synthetic test decision)" }, asUser: admin));
        Assert.Equal("resolvedConflict", decided.GetProperty("basis").GetString());
        var after = (await w.Api.Ok(w.Api.Get($"{A}/equipment-models/{model}/parameters"))).GetProperty("items").EnumerateArray().Single(i => i.GetProperty("code").GetString() == "u2d-different-conditions");
        Assert.Equal("modelValue", after.GetProperty("effective").GetProperty("basis").GetString());
        Assert.Equal("0 to 80 degrees", after.GetProperty("effective").GetProperty("condition").GetString());
        Assert.Equal(2, after.GetProperty("observations").GetArrayLength());
    }
}
