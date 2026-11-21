using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.Http;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// Creates one dedicated disposable LocalDB database (EqMaintenanceDisposable_P04Test_*), migrates it through the same guard as the
/// AdminCli, and drops it afterwards. Nothing else on the instance is touched. When LocalDB is unavailable the tests skip with the reason.
/// </summary>
public sealed class DisposableDbFixture : IAsyncLifetime
{
    public string Name { get; } = "EqMaintenanceDisposable_P04Test_" + Guid.NewGuid().ToString("N")[..10];
    public string Connection => $"Server=(localdb)\\MSSQLLocalDB;Database={Name};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30";
    public string? SkipReason { get; private set; }
    public long ProfilesAfterMigrate { get; private set; } = -1;

    public async ValueTask InitializeAsync()
    {
        try
        {
            await DisposableDatabase.CreateAsync(Connection, default);
            await DisposableDatabase.MigrateAsync(Connection, default);
            await using var ctx = NewContext();
            ProfilesAfterMigrate = await ctx.UserProfiles.LongCountAsync();
        }
        catch (Exception ex) when (ex is SqlException or DisposableGuardException or InvalidOperationException)
        {
            SkipReason = "LocalDB disposable database unavailable: " + ex.GetType().Name;
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (SkipReason is not null) return;
        await DisposableDatabase.DropAsync(Connection, default);
    }

    public EqDbContext NewContext() =>
        new(new DbContextOptionsBuilder<EqDbContext>().UseSqlServer(Connection, s => s.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema)).Options);

    public void RequireDb() { if (SkipReason is not null) Assert.Skip(SkipReason); }
}

public class PersistenceTests(DisposableDbFixture db) : IClassFixture<DisposableDbFixture>
{
    private static UserProfile NewProfile(Guid? subject = null, string? name = null, string[]? roles = null, string? hash = null)
    {
        var id = Guid.NewGuid();
        var n = name ?? "user." + id.ToString("N")[..8];
        return new UserProfile
        {
            ProfileId = id, PortalSubjectId = subject ?? Guid.NewGuid(), UserName = n, NormalizedUserName = UserProfile.Normalize(n), DisplayName = "Test",
            IsActive = true, PortalProjectionRevision = 1, PortalStateHash = hash ?? new string('b', 64), CreatedUtc = DateTime.UtcNow, UpdatedUtc = DateTime.UtcNow,
            Roles = (roles ?? [EqRoles.EqTeam]).Select(r => new UserProfileRole { ProfileId = id, RoleCode = r }).ToList(),
        };
    }

    private async Task<long> Scalar(string sql)
    {
        await using var conn = new SqlConnection(db.Connection);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        return Convert.ToInt64(await cmd.ExecuteScalarAsync());
    }

    [Fact]
    public async Task Migration_created_the_schema_tables_marker_and_snapshot_isolation()
    {
        db.RequireDb();
        Assert.Equal(1, await Scalar("SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='eq' AND TABLE_NAME='UserProfile'"));
        Assert.Equal(1, await Scalar("SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='eq' AND TABLE_NAME='UserProfileRole'"));
        Assert.Equal(1, await Scalar("SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='eq' AND TABLE_NAME='__EFMigrationsHistory'"));
        Assert.Equal(1, await Scalar("SELECT COUNT(*) FROM eq.__DisposableMarker"));
        Assert.Equal(1, await Scalar("SELECT CAST(is_read_committed_snapshot_on AS bigint) FROM sys.databases WHERE name = DB_NAME()"));
        Assert.Equal(0, db.ProfilesAfterMigrate); // migration seeds nothing
    }

    [Fact]
    public async Task Guard_accepts_the_marked_database()
    {
        db.RequireDb();
        Assert.Equal(db.Name, await DisposableGuard.EnsureDisposableAsync(db.Connection, default));
    }

    [Fact]
    public async Task Guard_refuses_a_disposable_name_without_a_marker_and_migrate_refuses_too()
    {
        db.RequireDb();
        var name = "EqMaintenanceDisposable_P04NoMarker_" + Guid.NewGuid().ToString("N")[..8];
        var master = "Server=(localdb)\\MSSQLLocalDB;Database=master;Integrated Security=true;TrustServerCertificate=true";
        var conn = $"Server=(localdb)\\MSSQLLocalDB;Database={name};Integrated Security=true;TrustServerCertificate=true";
        await using (var c = new SqlConnection(master))
        {
            await c.OpenAsync();
            await using var cmd = c.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE [{name}]";
            await cmd.ExecuteNonQueryAsync();
        }
        try
        {
            await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableGuard.EnsureDisposableAsync(conn, default));
            await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.MigrateAsync(conn, default));
            await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.DropAsync(conn, default));
            await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.CreateAsync(conn, default)); // already exists
        }
        finally
        {
            SqlConnection.ClearAllPools();
            await using var c = new SqlConnection(master);
            await c.OpenAsync();
            await using var cmd = c.CreateCommand();
            cmd.CommandText = $"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}];";
            await cmd.ExecuteNonQueryAsync();
        }
    }

    [Fact]
    public async Task Profile_is_found_only_by_both_the_binding_and_the_subject_and_loads_its_roles()
    {
        db.RequireDb();
        var p = NewProfile(roles: [EqRoles.EqTeam, EqRoles.FacTeam]);
        await using (var ctx = db.NewContext()) { ctx.UserProfiles.Add(p); await ctx.SaveChangesAsync(); }

        await using var read = db.NewContext();
        var store = new UserProfileStore(read);
        var found = await store.FindBoundAsync(p.ProfileId, p.PortalSubjectId, default);
        Assert.NotNull(found);
        Assert.Equal([EqRoles.EqTeam, EqRoles.FacTeam], found!.Roles.Select(r => r.RoleCode).Order());
        Assert.Null(await store.FindBoundAsync(p.ProfileId, Guid.NewGuid(), default));
        Assert.Null(await store.FindBoundAsync(Guid.NewGuid(), p.PortalSubjectId, default));
    }

    [Fact]
    public async Task One_profile_per_subject_and_per_normalized_user_name()
    {
        db.RequireDb();
        var subject = Guid.NewGuid();
        await using (var ctx = db.NewContext()) { ctx.UserProfiles.Add(NewProfile(subject)); await ctx.SaveChangesAsync(); }
        await using (var ctx = db.NewContext())
        {
            ctx.UserProfiles.Add(NewProfile(subject));
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
        await using (var ctx = db.NewContext()) { ctx.UserProfiles.Add(NewProfile(name: "Dup.Name")); await ctx.SaveChangesAsync(); }
        await using (var ctx = db.NewContext())
        {
            ctx.UserProfiles.Add(NewProfile(name: "dup.name"));
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
    }

    [Fact]
    public async Task Only_the_four_role_codes_and_a_64_character_hash_are_accepted()
    {
        db.RequireDb();
        await using (var ctx = db.NewContext())
        {
            ctx.UserProfiles.Add(NewProfile(roles: ["PortalAdmin"]));
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
        await using (var ctx = db.NewContext())
        {
            ctx.UserProfiles.Add(NewProfile(hash: new string('c', 63)));
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
    }

    [Fact]
    public async Task End_to_end_real_profile_store_with_authorization_and_readiness()
    {
        db.RequireDb();
        var user = TestUser.New(EqRoles.Management);
        var profile = NewProfile(user.Subject, roles: [EqRoles.Management]);
        profile.ProfileId = user.Binding;
        foreach (var r in profile.Roles) r.ProfileId = user.Binding;
        await using (var ctx = db.NewContext()) { ctx.UserProfiles.Add(profile); await ctx.SaveChangesAsync(); }

        using var factory = new EqFactory { UseTestAuth = true, UseRealProfiles = true, ConnectionString = db.Connection };
        using var client = factory.CreateClient();

        var session = await client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", user));
        Assert.Equal(HttpStatusCode.OK, session.StatusCode);
        using (var doc = JsonDocument.Parse(await session.Content.ReadAsStringAsync()))
            Assert.Equal(profile.ProfileId.ToString(), doc.RootElement.GetProperty("profile").GetProperty("profileId").GetString());

        // Same subject but a role the stored profile does not hold: access_not_ready.
        var escalated = user with { Roles = [EqRoles.Admin] };
        var denied = await client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", escalated));
        Assert.Equal((403, "access_not_ready"), ((await ProblemAsync(denied)).Status, (await ProblemAsync(denied)).Code));

        // Management cannot reach a write feature.
        var write = await client.SendAsync(Req(HttpMethod.Post, "/eq-maintenance/api/v1/_probe/work", user));
        Assert.Equal(HttpStatusCode.Forbidden, write.StatusCode);

        var ready = await client.GetAsync("/eq-maintenance/health/ready");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
        using var rd = JsonDocument.Parse(await ready.Content.ReadAsStringAsync());
        Assert.Equal("Healthy", rd.RootElement.GetProperty("status").GetString());
    }
}
