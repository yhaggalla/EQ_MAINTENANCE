using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P06;

/// <summary>
/// One dedicated disposable LocalDB database per test class (EqMaintenanceDisposable_P06Test_*): created and migrated through the
/// AdminCli guard, loaded with the explicit reference imports (types, catalogue, parameters, scene version) and dropped afterwards.
/// Nothing else on the shared LocalDB instance is touched. Skips with the reason when LocalDB is unavailable.
/// </summary>
public class P06Database : IAsyncLifetime
{
    public string Name { get; } = "EqMaintenanceDisposable_P06Test_" + Guid.NewGuid().ToString("N")[..10];
    public string Connection => SqlTestServer.ConnectionFor(Name);
    public string? SkipReason { get; private set; }
    public static string RepoRoot { get; } = FindRoot();
    public object? MechanismReport { get; private set; }

    protected virtual bool ImportReference => true;

    private static string FindRoot()
    {
        // Repair-U2: EQ_REPO_ROOT names the repository when the tests run from an isolated --artifacts-path build outside it.
        if (Environment.GetEnvironmentVariable("EQ_REPO_ROOT") is { Length: > 0 } explicitRoot && File.Exists(Path.Combine(explicitRoot, "Cict.EqMaintenance.sln"))) return Path.GetFullPath(explicitRoot);
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Cict.EqMaintenance.sln"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }

    public static string Ref(string relative) => Path.Combine(RepoRoot, relative.Replace('/', Path.DirectorySeparatorChar));

    public async ValueTask InitializeAsync()
    {
        try
        {
            await DisposableDatabase.CreateAsync(Connection, default);
            await DisposableDatabase.MigrateAsync(Connection, default);
        }
        catch (Exception ex) when (ex is SqlException or DisposableGuardException or InvalidOperationException)
        {
            SkipReason = "LocalDB disposable database unavailable: " + ex.GetType().Name;
            return;
        }
        if (!ImportReference) return;
        var clock = new SystemClock();
        await using (var db = NewContext()) await new ReferenceImporter(db, clock).ImportEquipmentTypesAsync("test", default);
        await using (var db = NewContext())
            MechanismReport = await new MechanismImporter(db, clock).ImportAsync(Ref("documents/prompt-pack/reference/mechanisms-approved.json"),
                Ref("documents/prompt-pack/reference/mechanisms-original.txt"), null, "test", default);
        await using (var db = NewContext())
            await new ReferenceImporter(db, clock).ImportParametersAsync(Ref("documents/prompt-pack/reference/major-parameters.json"),
                Ref("assets/reference/qc-component-parameters.json"), Ref("assets/reference/source-map-observations.json"),
                Ref("artifacts/models/cict-j526a-sts-scene/1/manifest.json"), "test", default);
        await using (var db = NewContext())
            await new SceneRegistrar(db, clock).RegisterAsync(Ref("artifacts/models/cict-j526a-sts-scene/1"), "artifacts/models/cict-j526a-sts-scene/1", "test", default);
        await AfterImportAsync();
    }

    /// <summary>P07: extra disposable-database setup after the reference imports (for example the synthetic fixture set).</summary>
    protected virtual Task AfterImportAsync() => Task.CompletedTask;

    public async ValueTask DisposeAsync()
    {
        GC.SuppressFinalize(this);
        if (SkipReason is not null) return;
        await DisposableDatabase.DropAsync(Connection, default);
    }

    public EqDbContext NewContext() =>
        new(new DbContextOptionsBuilder<EqDbContext>().UseSqlServer(Connection, s => s.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema).EnableRetryOnFailure()).Options);

    public void RequireDb() => SqlTestServer.Require(SkipReason);

    /// <summary>A synthetic bound profile stored in the disposable database (actor columns reference it).</summary>
    public async Task<TestUser> AddUserAsync(params string[] roles)
    {
        var user = TestUser.New(roles);
        var n = "p06." + user.Subject.ToString("N")[..10];
        await using var db = NewContext();
        db.UserProfiles.Add(new UserProfile
        {
            ProfileId = user.Binding, PortalSubjectId = user.Subject, UserName = n, NormalizedUserName = UserProfile.Normalize(n), DisplayName = "P06 synthetic " + roles[0].Split(':')[1],
            IsActive = true, PortalProjectionRevision = 1, PortalStateHash = new string('d', 64), CreatedUtc = DateTime.UtcNow, UpdatedUtc = DateTime.UtcNow,
            Roles = roles.Select(r => new UserProfileRole { ProfileId = user.Binding, RoleCode = r, GrantedUtc = DateTime.UtcNow }).ToList(),
        });
        await db.SaveChangesAsync();
        return user;
    }

    public EqFactory Factory(bool realAccessMatrix = true, Action<Microsoft.Extensions.DependencyInjection.IServiceCollection>? services = null) =>
        new() { UseTestAuth = true, UseRealProfiles = true, UseRealAccessMatrix = realAccessMatrix, ConnectionString = Connection, ExtraServices = services };

    public async Task SetFixtureSectionHeadAsync(TestUser user, string section)
    {
        await using var db = NewContext();
        await db.UserProfiles.Where(row => row.EngineeringSection == section && row.EngineeringLevel == EngineeringHierarchy.SectionHead)
            .ExecuteUpdateAsync(change => change.SetProperty(row => row.EngineeringLevel, EngineeringHierarchy.User));
        await db.UserProfiles.Where(row => row.ProfileId == user.Binding).ExecuteUpdateAsync(change => change
            .SetProperty(row => row.EngineeringSection, section).SetProperty(row => row.EngineeringLevel, EngineeringHierarchy.SectionHead));
    }

    public async Task<long> ScalarAsync(string sql)
    {
        await using var conn = new SqlConnection(Connection);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        return Convert.ToInt64(await cmd.ExecuteScalarAsync());
    }
}

/// <summary>A disposable database with the schema only (for import tests that start empty).</summary>
public sealed class P06EmptyDatabase : P06Database
{
    protected override bool ImportReference => false;
}

/// <summary>Small HTTP helper: JSON bodies, an Idempotency-Key per POST, parsed responses.</summary>
public sealed class Api(HttpClient client, TestUser user)
{
    public TestUser User { get; } = user;

    public async Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> SendAsync(HttpMethod method, string path, object? body = null, Guid? key = null, TestUser? asUser = null, string? approvalReason = null)
    {
        var req = Http.Req(method, path, asUser ?? User);
        if (body is not null) req.Content = new StringContent(body as string ?? JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        if (approvalReason is not null) req.Headers.Add("X-Eq-Approval-Reason", Uri.EscapeDataString(approvalReason));
        if (method == HttpMethod.Post || (method == HttpMethod.Put && path.EndsWith("/admin/access", StringComparison.Ordinal)))
            req.Headers.Add("Idempotency-Key", (key ?? Guid.NewGuid()).ToString());
        var res = await client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        var isJson = (res.Content.Headers.ContentType?.MediaType ?? "").Contains("json", StringComparison.Ordinal);
        var json = text.Length > 0 && isJson ? JsonDocument.Parse(text).RootElement.Clone() : default;
        return (res.StatusCode, json, res);
    }

    public Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Get(string path, TestUser? asUser = null) => SendAsync(HttpMethod.Get, path, null, null, asUser);
    public Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Post(string path, object body, Guid? key = null, TestUser? asUser = null) => SendAsync(HttpMethod.Post, path, body, key, asUser);
    public Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Put(string path, object body, TestUser? asUser = null) => SendAsync(HttpMethod.Put, path, body, null, asUser);

    public static string Code(JsonElement problem) => problem.ValueKind == JsonValueKind.Object && problem.TryGetProperty("code", out var c) ? c.GetString() ?? "" : "";

    public async Task ApproveAsync((HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw) response, TestUser? asUser = null)
    {
        Assert.True(response.Status == HttpStatusCode.Accepted, response.Body.ToString());
        var approvalId = response.Body.GetProperty("approvalId").GetGuid();
        var approval = await Ok(Post($"/eq-maintenance/api/v1/approvals/{approvalId}/approve", new { }, asUser: asUser));
        Assert.Equal("approved", approval.GetProperty("state").GetString());
    }

    public async Task<JsonElement> Ok(Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> call)
    {
        var (status, body, _) = await call;
        Assert.True((int)status is >= 200 and < 300, $"Expected success, got {(int)status}: {body}");
        return body;
    }

    // ---- common scenario helpers ----
    public async Task<string> TypeIdAsync(string code)
    {
        var types = await Ok(Get("/eq-maintenance/api/v1/equipment-types"));
        return types.EnumerateArray().Single(t => t.GetProperty("code").GetString() == code).GetProperty("id").GetString()!;
    }

    public async Task<JsonElement> FamilyAsync()
    {
        var models = await Ok(Get("/eq-maintenance/api/v1/equipment-models"));
        return models.EnumerateArray().Single(m => m.GetProperty("code").GetString() == "CICT-J526A-STS");
    }

    public async Task<JsonElement> CreateEquipmentAsync(string code, string type = "QC", string status = "readyForOps", string? reason = null) =>
        await Ok(Post("/eq-maintenance/api/v1/admin/equipment", new { code, name = code + " (synthetic test)", equipmentTypeId = await TypeIdAsync(type), initialStatus = status, initialStatusReason = reason }));

    /// <summary>Generates the J526A template from the registered scene, marks the classified subs applicable, confirms and activates (once).</summary>
    public async Task<JsonElement> EnsureFamilyActiveAsync()
    {
        var family = await FamilyAsync();
        if (family.GetProperty("status").GetString() == "active") return family;
        var id = family.GetProperty("id").GetString();
        var versions = family.GetProperty("sceneVersions");
        if (family.GetProperty("counts").GetProperty("draftTemplates").GetInt32() == 0)
            await Ok(Post($"/eq-maintenance/api/v1/admin/equipment-models/{id}/position-templates/generate-from-scene", new { sceneModelVersionId = versions[0].GetProperty("id").GetString() }));
        var templates = await Ok(Get($"/eq-maintenance/api/v1/admin/equipment-models/{id}/position-templates"));
        var subs = templates.GetProperty("templates").EnumerateArray().Select(t => t.GetProperty("subDefinitionId").GetString()).Distinct().ToList();
        var model = templates.GetProperty("model");
        await Ok(Put($"/eq-maintenance/api/v1/admin/equipment-models/{id}/applicability", new
        {
            version = model.GetProperty("version").GetString(),
            entries = subs.Select(s => new { subDefinitionId = s, state = "applicable", note = "Test: manifest classification", sourceReference = "P03 manifest" }),
        }));
        var drafts = templates.GetProperty("templates").EnumerateArray().Where(t => t.GetProperty("status").GetString() == "draft").Select(t => t.GetProperty("id").GetString()).ToList();
        await Ok(Post($"/eq-maintenance/api/v1/admin/equipment-models/{id}/position-templates/confirm", new { templateIds = drafts }));
        family = await FamilyAsync();
        await Ok(Post($"/eq-maintenance/api/v1/admin/equipment-models/{id}/activate", new { version = family.GetProperty("version").GetString(), reason = "Test: reviewed template" }));
        return await FamilyAsync();
    }

    public async Task<JsonElement> AssociateAndInstantiateAsync(JsonElement equipment, JsonElement family, bool confirm = true)
    {
        var id = equipment.GetProperty("id").GetString();
        var e = await Ok(Post($"/eq-maintenance/api/v1/admin/equipment/{id}/model-association", new { version = equipment.GetProperty("version").GetString(), equipmentModelId = family.GetProperty("id").GetString(), note = "Test association" }));
        family = await FamilyAsync();
        await Ok(Post($"/eq-maintenance/api/v1/admin/equipment/{id}/instantiation", new { templateRevision = family.GetProperty("templateRevision").GetInt32(), includeUnknownSubDefinitionIds = Array.Empty<string>() }));
        if (confirm)
        {
            var structure = await Ok(Get($"/eq-maintenance/api/v1/admin/equipment/{id}/structure"));
            var ids = Positions(structure).Where(p => p.GetProperty("state").GetString() == "draft").Select(p => p.GetProperty("id").GetString()).ToList();
            await Ok(Post($"/eq-maintenance/api/v1/admin/equipment/{id}/positions/confirm", new { positionIds = ids }));
        }
        return await Ok(Get($"/eq-maintenance/api/v1/admin/equipment/{id}/structure"));
    }

    public static IEnumerable<JsonElement> Positions(JsonElement structure) =>
        structure.GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray()).SelectMany(s => s.GetProperty("positions").EnumerateArray());

    public static IEnumerable<JsonElement> Subs(JsonElement structure) =>
        structure.GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray());
}
