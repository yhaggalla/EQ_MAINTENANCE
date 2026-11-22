using System.Buffers.Binary;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

/// <summary>Settable clock shared by the test host and the test (Colombo midnight, next-day undo).</summary>
public sealed class ManualClock(DateTime utc) : IClock
{
    private DateTime _now = utc;
    private readonly Lock _gate = new();
    public DateTime UtcNow { get { lock (_gate) return _now; } }
    public void Set(DateTime utc) { lock (_gate) _now = DateTime.SpecifyKind(utc, DateTimeKind.Utc); }
}

/// <summary>
/// A disposable LocalDB database (EqMaintenanceDisposable_P06Test_*, created/migrated/dropped by the P06 fixture) with the EQ
/// reference imports, plus a dedicated protected-storage root outside the repository, a manual clock and the FAC host.
/// </summary>
public class P08BDatabase : P06Database, IAsyncLifetime
{
    public string StorageRoot { get; } = Directory.CreateTempSubdirectory("eq-p08b-storage-").FullName;
    public ManualClock Clock { get; } = new(new DateTime(2026, 11, 22, 4, 30, 0, DateTimeKind.Utc)); // 10:00 Colombo, Sunday

    public EqFactory Host() => new()
    {
        UseTestAuth = true, UseRealProfiles = true, UseRealAccessMatrix = true, ConnectionString = Connection, StorageRoot = StorageRoot,
        ExtraServices = s => s.AddSingleton<IClock>(Clock),
    };

    public new async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        try { Directory.Delete(StorageRoot, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    public IReadOnlyList<string> StoredFiles() =>
        Directory.EnumerateFiles(StorageRoot, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(StorageRoot, f).Replace('\\', '/')).Order(StringComparer.Ordinal).ToList();

    public void SetColombo(int y, int m, int d, int hh = 10, int mm = 0) => Clock.Set(new DateTime(y, m, d, hh, mm, 0, DateTimeKind.Utc).AddMinutes(-330));
}

/// <summary>Scenario helpers over the FAC HTTP API (real host pipeline, real disposable SQL Server).</summary>
public sealed class Fac(P08BDatabase db, EqFactory factory, HttpApi api, HttpClient client, Dictionary<string, TestUser> users)
{
    public const string A = "/eq-maintenance/api/v1";
    public HttpApi Api { get; } = api;
    public HttpClient Client { get; } = client;
    public EqFactory Factory { get; } = factory;
    public P08BDatabase Db { get; } = db;
    public TestUser Admin => users["admin"];
    public TestUser Team => users["fac"];
    public TestUser Team2 => users["fac2"];
    public TestUser EqTeam => users["eq"];
    public TestUser Management => users["mgmt"];

    public static async Task<Fac> StartAsync(P08BDatabase db)
    {
        db.RequireDb();
        var users = new Dictionary<string, TestUser>
        {
            ["admin"] = await db.AddUserAsync(EqRoles.Admin),
            ["fac"] = await db.AddUserAsync(EqRoles.FacTeam),
            ["fac2"] = await db.AddUserAsync(EqRoles.FacTeam),
            ["eq"] = await db.AddUserAsync(EqRoles.EqTeam),
            ["mgmt"] = await db.AddUserAsync(EqRoles.Management),
        };
        var factory = db.Host();
        var client = factory.CreateClient();
        return new Fac(db, factory, new HttpApi(client, users["admin"]), client, users);
    }

    /// <summary>Lists created once per database through the bundled import's list seeding (preview + confirm of nothing is not possible, so the test creates them).</summary>
    public async Task EnsureListsAsync()
    {
        var lists = await Api.Ok(Api.Get($"{A}/admin/fac/disciplines"));
        if (lists.GetProperty("frequencies").GetArrayLength() > 0) return;
        foreach (var (code, name) in new[] { ("electrical", "Electrical"), ("mechanical", "Mechanical"), ("civil", "Civil") })
            await Api.Ok(Api.Post($"{A}/admin/fac/disciplines", new { code, name }));
        await Api.Ok(Api.Post($"{A}/admin/fac/types", new { code = "inspection", name = "Inspection", icon = "inspection" }));
        await Api.Ok(Api.Post($"{A}/admin/fac/types", new { code = "service", name = "Service", icon = "service" }));
        var freqs = new (string Code, string Label, string Kind, int? M, int? D, string Basis)[]
        {
            ("daily", "Daily", "interval", null, 1, "period"), ("weekly", "Weekly", "interval", null, 7, "period"), ("monthly", "Monthly", "interval", 1, null, "rolling"),
            ("quarterly", "Quarterly", "interval", 3, null, "rolling"), ("tri-annually", "Tri-annually", "interval", 4, null, "rolling"),
            ("bi-annually", "Bi-annually", "interval", 6, null, "rolling"), ("annually", "Annually", "interval", 12, null, "rolling"),
            ("2-years", "Once in 2 years", "interval", 24, null, "rolling"), ("3-years", "Once in 3 years", "interval", 36, null, "rolling"),
            ("5-years", "Once in 5 years", "interval", 60, null, "rolling"), ("running-hours", "Running hours", "runningHours", null, null, "rolling"),
            ("as-required", "As required", "asRequired", null, null, "rolling"),
        };
        var sort = 0;
        foreach (var f in freqs)
            await Api.Ok(Api.Post($"{A}/admin/fac/frequencies", new { code = f.Code, name = f.Label, kind = f.Kind, intervalMonths = f.M, intervalDays = f.D, cycleBasis = f.Basis, sortOrder = ++sort }));
    }

    public async Task<JsonElement> CreateJobAsync(string frequency, int quantity = 1, string kind = "recurring", string? lastDoneOn = null, string discipline = "civil",
        string name = "P08B synthetic job", TestUser? asUser = null, Guid? picProfileId = null, string? picName = null, string? mode = null, string? remarks = null)
    {
        var (status, body, _) = await Api.Post($"{A}/fac/jobs", new
        {
            disciplineCode = discipline, typeCode = "inspection", name, frequencyCode = frequency, quantity, kind, picProfileId, picName, mode, lastDoneOn, remarks,
            jobPictureUploadId = (Guid?)null,
        }, asUser: asUser);
        Assert.True(status == HttpStatusCode.Created, $"create: {(int)status} {body}");
        return body;
    }

    public async Task<JsonElement> JobAsync(string id, TestUser? asUser = null) => (await Api.Ok(Api.Get($"{A}/fac/jobs/{id}", asUser))).GetProperty("job");

    public async Task<JsonElement> DetailAsync(string id, TestUser? asUser = null) => await Api.Ok(Api.Get($"{A}/fac/jobs/{id}", asUser));

    public Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> ProgressAsync(JsonElement job, int? quantity, string workDate, bool allDone = false,
        bool confirm = false, string? nextDueOn = null, Guid? key = null, TestUser? asUser = null, Guid[]? photos = null, string? note = null)
    {
        var c = job.GetProperty("currentCycle");
        return Api.Post($"{A}/fac/jobs/{Id(job)}/progress", new
        {
            cycleId = c.GetProperty("id").ValueKind == JsonValueKind.Null ? (Guid?)null : c.GetProperty("id").GetGuid(),
            cycleVersion = c.GetProperty("version").ValueKind == JsonValueKind.Null ? null : c.GetProperty("version").GetString(),
            periodStart = c.GetProperty("periodStart").ValueKind == JsonValueKind.Null ? null : c.GetProperty("periodStart").GetString(),
            quantity, allDone, workDate, note, photoUploadIds = photos ?? [], confirmCompletion = confirm, nextDueOn,
        }, key, asUser ?? Team);
    }

    public async Task<JsonElement> DoneAsync(JsonElement job, string workDate, string? nextDueOn = null, TestUser? asUser = null)
    {
        var (status, body, _) = await ProgressAsync(job, null, workDate, allDone: true, confirm: true, nextDueOn: nextDueOn, asUser: asUser);
        Assert.True(status == HttpStatusCode.Created, $"progress: {(int)status} {body}");
        return body.GetProperty("job");
    }

    public static string Id(JsonElement job) => job.GetProperty("id").GetString()!;
    public static string Version(JsonElement job) => job.GetProperty("version").GetString()!;
    public static string? Due(JsonElement job) => job.GetProperty("currentCycle").GetProperty("dueOn").ValueKind == JsonValueKind.Null ? null : job.GetProperty("currentCycle").GetProperty("dueOn").GetString();

    public async Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> UploadPhotoAsync(byte[] bytes, string fileName, string? contentType = "image/png", TestUser? asUser = null, Guid? key = null)
    {
        var req = Http.Req(HttpMethod.Post, $"{A}/fac/photo-uploads", asUser ?? Team);
        req.Headers.Add("Idempotency-Key", (key ?? Guid.NewGuid()).ToString());
        var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        if (contentType is not null) file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(file, "file", fileName);
        req.Content = form;
        var res = await Client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        var isJson = (res.Content.Headers.ContentType?.MediaType ?? "").Contains("json", StringComparison.Ordinal);
        return (res.StatusCode, text.Length > 0 && isJson ? JsonDocument.Parse(text).RootElement.Clone() : default, res);
    }

    public async Task<Guid> PhotoAsync(TestUser? asUser = null, int width = 64, int height = 48)
    {
        var (status, body, _) = await UploadPhotoAsync(Png(width, height), "site-photo.png", "image/png", asUser);
        Assert.True(status == HttpStatusCode.Created, $"upload: {(int)status} {body}");
        return body.GetProperty("uploadId").GetGuid();
    }

    public async Task<HttpResponseMessage> PhotoContentAsync(TestUser? user, Guid photoId, string size = "thumb") =>
        await Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/fac/photos/{photoId}/content?size={size}", user));

    /// <summary>A valid RGB PNG (solid colour, filter 0 rows), large enough to exercise the 1920 px resize when asked.</summary>
    public static byte[] Png(int width, int height)
    {
        using var raw = new MemoryStream();
        var row = new byte[1 + width * 3];
        for (var x = 0; x < width; x++) { row[1 + x * 3] = 200; row[2 + x * 3] = (byte)(x % 256); row[3 + x * 3] = 40; }
        using (var z = new ZLibStream(raw, CompressionLevel.Fastest, leaveOpen: true))
            for (var y = 0; y < height; y++) z.Write(row);
        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var ihdr = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(ihdr, width);
        BinaryPrimitives.WriteInt32BigEndian(ihdr.AsSpan(4), height);
        ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
        Chunk(png, "IHDR", ihdr);
        Chunk(png, "IDAT", raw.ToArray());
        Chunk(png, "IEND", []);
        return png.ToArray();
    }

    private static void Chunk(Stream s, string type, byte[] data)
    {
        var len = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(len, data.Length);
        s.Write(len);
        var typed = System.Text.Encoding.ASCII.GetBytes(type).Concat(data).ToArray();
        s.Write(typed);
        var crc = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(crc, Crc32(typed));
        s.Write(crc);
    }

    private static uint Crc32(byte[] data)
    {
        var c = 0xFFFFFFFFu;
        foreach (var b in data)
        {
            c ^= b;
            for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        }
        return c ^ 0xFFFFFFFFu;
    }

    public static async Task<(int Status, string Code)> Problem((HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw) r)
    {
        await Task.CompletedTask;
        return ((int)r.Status, HttpApi.Code(r.Body));
    }
}
