using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

/// <summary>
/// A disposable LocalDB database (EqMaintenanceDisposable_P06Test_*, created and dropped by the P06 fixture) with the reference
/// imports plus the synthetic fixture set (SYN-QC01/02 with 388 distinct confirmed positions each, SYN-QC03, SYN-RTG01, SYN-ES01)
/// and one Admin-created spare-part type. Tests in a class share it and use distinct positions through <see cref="Next"/>.
/// </summary>
public sealed class P07Database : P06Database
{
    public Guid SpareTypeId { get; private set; }
    private readonly Dictionary<string, int> _cursor = [];
    private readonly Lock _gate = new();

    protected override async Task AfterImportAsync()
    {
        await using (var db = NewContext()) await new FixtureSeeder(db, new SystemClock()).SeedAsync("p07-test", default);
        await using var ctx = NewContext();
        var type = new SparePartType { Id = Guid.CreateVersion7(), Code = "p07-test-motor", Name = "P07 test motor type", DefaultExpectedLifeMonths = 120, IsActive = true, SortOrder = 1 };
        ctx.SparePartTypes.Add(type);
        await ctx.SaveChangesAsync();
        SpareTypeId = type.Id;
    }

    /// <summary>Test setup only (for example a known nominal quantity of a rope set); never used to assert application behaviour.</summary>
    public async Task ExecAsync(string sql, params object[] args)
    {
        await using var db = NewContext();
        await db.Database.ExecuteSqlRawAsync(sql, args);
    }

    public async Task<Guid> EquipmentIdAsync(string code)
    {
        await using var db = NewContext();
        return await db.Equipment.Where(e => e.Code == code).Select(e => e.Id).SingleAsync();
    }

    public sealed record Pos(Guid Id, Guid Main, Guid Sub, string Key, string Kind, string Uom);

    /// <summary>The next unused position of a kind on one equipment (each test gets its own positions).</summary>
    public async Task<Pos> Next(string equipmentCode, string kind = PositionKinds.Serialized)
    {
        int offset;
        lock (_gate)
        {
            var k = equipmentCode + "/" + kind;
            offset = _cursor.GetValueOrDefault(k);
            _cursor[k] = offset + 1;
        }
        await using var db = NewContext();
        var id = await EquipmentIdAsync(equipmentCode);
        // Quantity positions: the rope/set kind (some lot positions of the manifest count in ea, for example trip wires).
        var p = await db.PartPositions.AsNoTracking().Where(x => x.EquipmentId == id && x.PositionKind == kind && x.State == PositionStates.Active && (kind == PositionKinds.Serialized || x.Uom != "ea"))
            .OrderBy(x => x.SemanticKey).Skip(offset).FirstAsync();
        return new Pos(p.Id, p.MainInstanceId, p.SubInstanceId, p.SemanticKey, p.PositionKind, p.Uom);
    }

    /// <summary>Any active serialized position of the equipment under a different sub mechanism (for refused requests only).</summary>
    public async Task<Pos> OtherSubAsync(string equipmentCode, Guid sub)
    {
        await using var db = NewContext();
        var id = await EquipmentIdAsync(equipmentCode);
        var p = await db.PartPositions.AsNoTracking().Where(x => x.EquipmentId == id && x.SubInstanceId != sub && x.PositionKind == PositionKinds.Serialized && x.State == PositionStates.Active)
            .OrderByDescending(x => x.SemanticKey).FirstAsync();
        return new Pos(p.Id, p.MainInstanceId, p.SubInstanceId, p.SemanticKey, p.PositionKind, p.Uom);
    }

    /// <summary>Same semantic key on another equipment item (P1: a different row with independent history).</summary>
    public async Task<Pos> SameKeyOn(string equipmentCode, string key)
    {
        await using var db = NewContext();
        var id = await EquipmentIdAsync(equipmentCode);
        var p = await db.PartPositions.AsNoTracking().SingleAsync(x => x.EquipmentId == id && x.SemanticKey == key);
        return new Pos(p.Id, p.MainInstanceId, p.SubInstanceId, p.SemanticKey, p.PositionKind, p.Uom);
    }
}

/// <summary>Switchable fault for the completion transaction (registered only in this test host).</summary>
public sealed class SwitchableFaults : ICompletionFaultInjector
{
    public volatile string? FailAt;
    public void Inject(string stage)
    {
        if (stage == FailAt) throw new InvalidOperationException("Injected test fault at " + stage);
    }
}

/// <summary>Scenario helpers over the HTTP API (real host pipeline, real disposable SQL Server).</summary>
public sealed class Work(P07Database db, EqFactory factory, HttpApi api)
{
    public const string A = "/eq-maintenance/api/v1";
    public HttpApi Api { get; } = api;
    public EqFactory Factory { get; } = factory;
    public P07Database Db { get; } = db;

    public static async Task<Work> StartAsync(P07Database db, SwitchableFaults? faults = null, string role = EqRoles.EqTeam)
    {
        var user = await db.AddUserAsync(role);
        var factory = db.Factory(services: faults is null ? null : s => s.AddSingleton<ICompletionFaultInjector>(faults));
        return new Work(db, factory, new HttpApi(factory.CreateClient(), user));
    }

    public static string Today => DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).ToString("yyyy-MM-dd");
    public static string DaysAgo(int n) => DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).AddDays(-n).ToString("yyyy-MM-dd");

    public async Task<JsonElement> CreateJobAsync(Guid equipmentId, string kind = "replacement", object? target = null, string initial = "pending", TestUser? asUser = null, string title = "P07 test job")
    {
        var (status, body, _) = await Api.Post($"{A}/jobs", new { equipmentId, target = target ?? new { level = "equipment" }, kind, title, initialStatus = initial }, asUser: asUser);
        Assert.True(status == HttpStatusCode.Created, $"create: {(int)status} {body}");
        return body;
    }

    public static object Line(Guid position, string date, Guid? expected = null, string item = "Replacement item (synthetic test)", string? serial = null,
        decimal quantity = 1, string uom = "ea", string mode = "full", decimal? removedQuantity = null, bool removedKnown = false, string? removedDescription = null,
        string? remarks = null, string? manufacturer = null) =>
        new
        {
            partPositionId = position, mode, expectedCurrentInstallationId = expected, removedQuantity, removedItemKnown = removedKnown, removedItemDescription = removedDescription,
            removedItemSerial = (string?)null, itemDescription = item, manufacturer, modelOrPartNumber = (string?)null, serialNumber = serial, quantity, uom, replacedOn = date,
            note = (string?)null, conditionRemarks = remarks,
        };

    public Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> CompleteAsync(JsonElement job, string date, object[] lines, Guid? key = null, TestUser? asUser = null, string note = "Work completed (synthetic test)") =>
        Api.Post($"{A}/jobs/{Id(job)}/complete", new { version = Version(job), completedOn = date, completionNote = note, lines }, key, asUser);

    public async Task<JsonElement> CompletedAsync(JsonElement job, string date, params object[] lines)
    {
        var (status, body, _) = await CompleteAsync(job, date, lines);
        Assert.True(status == HttpStatusCode.OK, $"complete: {(int)status} {body}");
        return body;
    }

    public async Task<JsonElement> JobAsync(JsonElement job) => await Api.Ok(Api.Get($"{A}/jobs/{Id(job)}"));

    public async Task<JsonElement> InstallationsAsync(Guid equipmentId, Guid positionId) => await Api.Ok(Api.Get($"{A}/equipment/{equipmentId}/positions/{positionId}/installations"));

    public async Task<Guid?> CurrentInstallationAsync(Guid equipmentId, Guid positionId)
    {
        var s = await InstallationsAsync(equipmentId, positionId);
        return s.GetProperty("newestOpenInstallationId").ValueKind == JsonValueKind.Null ? null : s.GetProperty("newestOpenInstallationId").GetGuid();
    }

    public static string Id(JsonElement job) => job.GetProperty("id").GetString()!;
    public static string Version(JsonElement job) => job.GetProperty("version").GetString()!;
}
