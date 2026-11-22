using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P06;

/// <summary>
/// Admin &gt; Access persisted in SQL Server (S19; ACC02-ACC05): defaults, role ceilings, refusal of non-toggleable cells,
/// audit, version conflicts and propagation to the server-side feature check through the real cached provider.
/// </summary>
public class AccessMatrixTests(P06Database db) : IClassFixture<P06Database>
{
    private const string A = "/eq-maintenance/api/v1";

    [Fact]
    public async Task Defaults_ceilings_audit_and_propagation_follow_the_compiled_table()
    {
        db.RequireDb();
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var management = await db.AddUserAsync(EqRoles.Management);
        var facTeam = await db.AddUserAsync(EqRoles.FacTeam);
        using var factory = db.Factory();
        var api = new Api(factory.CreateClient(), admin);

        var matrix = await api.Ok(api.Get($"{A}/admin/access"));
        Assert.Equal(1, matrix.GetProperty("version").GetInt64());
        var cells = matrix.GetProperty("cells").EnumerateArray().ToList();
        Assert.Equal(EqFeatures.All.Count * 4, cells.Count);
        Assert.Equal(13, cells.Count(c => c.GetProperty("state").GetString() == "toggle"));
        JsonElement Cell(JsonElement m, string role, string feature) =>
            m.GetProperty("cells").EnumerateArray().Single(c => c.GetProperty("roleCode").GetString() == role && c.GetProperty("featureKey").GetString() == feature);
        Assert.Equal("fixedOn", Cell(matrix, EqRoles.Admin, EqFeatures.AdminAccess).GetProperty("state").GetString());
        Assert.Equal("notAllowed", Cell(matrix, EqRoles.Management, EqFeatures.EqWork).GetProperty("state").GetString());
        Assert.False(Cell(matrix, EqRoles.FacTeam, EqFeatures.FacMasterListManage).GetProperty("isOn").GetBoolean()); // default off
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AccessPolicyEntry"));                                   // no seeded rows

        // ACC03: write rights for Management, EQ writes for FAC Team, Admin pages for anyone, switching an Admin right off: all refused.
        foreach (var (role, feature) in new[] { (EqRoles.Management, EqFeatures.EqWork), (EqRoles.FacTeam, EqFeatures.EqWork), (EqRoles.EqTeam, EqFeatures.FacWork), (EqRoles.Management, EqFeatures.AdminAccess), (EqRoles.Admin, EqFeatures.AdminAccess) })
        {
            var (status, body, _) = await api.Put($"{A}/admin/access", new { version = 1, changes = new[] { new { roleCode = role, featureKey = feature, isOn = role != EqRoles.Admin } }, reason = "test" });
            Assert.Equal((HttpStatusCode)422, status);
            Assert.Equal("access_cell_not_toggleable", Api.Code(body));
        }
        // A mixed request is refused as a whole.
        var (mixed, mixedBody, _) = await api.Put($"{A}/admin/access", new
        {
            version = 1,
            changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqJobsView, isOn = false }, new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqWork, isOn = true } },
            reason = "test",
        });
        Assert.Equal((HttpStatusCode)422, mixed);
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AccessPolicyEntry"));
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AccessPolicyChange"));

        // The database refuses a stored non-toggleable cell as well (CHECK constraint).
        await using (var conn = new SqlConnection(db.Connection))
        {
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"INSERT INTO eq.AccessPolicyEntry (RoleCode, FeatureKey, IsOn, UpdatedUtc) VALUES ('{EqRoles.Management}', '{EqFeatures.EqWork}', 1, SYSUTCDATETIME())";
            await Assert.ThrowsAsync<SqlException>(() => cmd.ExecuteNonQueryAsync());
        }

        // Management can read EQ Jobs before the change.
        Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/_probe/jobs", management)).Status);
        var session = await api.Ok(api.Get($"{A}/session", management));
        Assert.Contains("jobs", session.GetProperty("access").GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("code").GetString() == "eq").GetProperty("tabs").EnumerateArray().Select(t => t.GetString()));

        // ACC02: switch EQ Jobs off for Management; the saving process applies it immediately.
        var changed = await api.Ok(api.Put($"{A}/admin/access", new { version = 1, changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqJobsView, isOn = false } }, reason = "Synthetic test" }));
        Assert.Equal(2, changed.GetProperty("version").GetInt64());
        var (denied, deniedBody, _) = await api.Get($"{A}/_probe/jobs", management);
        Assert.Equal(HttpStatusCode.Forbidden, denied);
        Assert.Equal("feature_disabled", Api.Code(deniedBody));
        session = await api.Ok(api.Get($"{A}/session", management));
        Assert.DoesNotContain("jobs", session.GetProperty("access").GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("code").GetString() == "eq").GetProperty("tabs").EnumerateArray().Select(t => t.GetString()));
        Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/_probe/jobs")).Status);              // Admin unaffected

        // Another process sees the change within the 15-second recheck: a fresh host reads it from the database.
        using (var second = db.Factory())
        {
            var other = new Api(second.CreateClient(), admin);
            Assert.Equal(HttpStatusCode.Forbidden, (await other.Get($"{A}/_probe/jobs", management)).Status);
        }

        // Stale version: 409 with the current matrix; nothing applied.
        var (stale, staleBody, _) = await api.Put($"{A}/admin/access", new { version = 1, changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqJobsView, isOn = true } }, reason = "stale" });
        Assert.Equal(HttpStatusCode.Conflict, stale);
        Assert.Equal("version_conflict", Api.Code(staleBody));

        // Audit: actor, time, old -> new.
        var changes = await api.Ok(api.Get($"{A}/admin/access/changes"));
        var change = changes.GetProperty("items").EnumerateArray().Single();
        Assert.True(change.GetProperty("oldIsOn").GetBoolean());
        Assert.False(change.GetProperty("newIsOn").GetBoolean());
        Assert.Equal(admin.Binding.ToString(), change.GetProperty("actor").GetProperty("profileId").GetString());
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'access.change'"));

        // ACC04: FAC master list toggles for FAC Team; ACC05: every view tab off gives noAccess, not an error.
        await api.Ok(api.Put($"{A}/admin/access", new { version = 2, changes = new[] { new { roleCode = EqRoles.FacTeam, featureKey = EqFeatures.FacMasterListManage, isOn = true } }, reason = "grant" }));
        session = await api.Ok(api.Get($"{A}/session", facTeam));
        Assert.Contains(EqFeatures.FacMasterListManage, session.GetProperty("access").GetProperty("features").EnumerateArray().Select(f => f.GetString()));
        await api.Ok(api.Put($"{A}/admin/access", new
        {
            version = 3,
            changes = new[]
            {
                new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqFleetView, isOn = false },
                new { roleCode = EqRoles.Management, featureKey = EqFeatures.FacDashboardView, isOn = false },
                new { roleCode = EqRoles.Management, featureKey = EqFeatures.FacJobsView, isOn = false },
            },
            reason = "no access test",
        }));
        session = await api.Ok(api.Get($"{A}/session", management));
        Assert.True(session.GetProperty("access").GetProperty("noAccess").GetBoolean());
        var (catalog, catalogBody, _) = await api.Get($"{A}/catalog/mechanisms", management);
        Assert.Equal(HttpStatusCode.Forbidden, catalog);
        Assert.Equal("feature_disabled", Api.Code(catalogBody));

        // Unchanged cells write nothing.
        var before = await db.ScalarAsync("SELECT COUNT(*) FROM eq.AccessPolicyChange");
        var same = await api.Ok(api.Put($"{A}/admin/access", new { version = 4, changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.EqFleetView, isOn = false } }, reason = "no-op" }));
        Assert.Equal(4, same.GetProperty("version").GetInt64());
        Assert.Equal(before, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AccessPolicyChange"));
        await using var ctx = db.NewContext();
        Assert.All(await ctx.AccessPolicyEntries.AsNoTracking().ToListAsync(), e => Assert.True(AccessCeiling.IsToggleable(e.RoleCode, e.FeatureKey)));
    }
}
