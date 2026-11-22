using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08;

/// <summary>
/// P07's disposable database (reference imports + synthetic fixtures) plus a dedicated protected-storage root outside the repository
/// and the web root, shared by the host factories of one test class. Optionally imports a small subset of the supplied drawing set
/// from a temporary copy (the original folder is only read).
/// </summary>
public class P08Database : P07Database, IAsyncLifetime
{
    public string StorageRoot { get; } = Directory.CreateTempSubdirectory("eq-p08-storage-").FullName;
    public string SourceRoot { get; } = Directory.CreateTempSubdirectory("eq-p08-source-").FullName;
    public string ScratchRoot { get; } = Directory.CreateTempSubdirectory("eq-p08-scratch-").FullName;
    /// <summary>Positions already used by a test of the class sharing this database.</summary>
    public HashSet<Guid> Used { get; } = [];

    /// <summary>The supplied set, read only (Drawings and manuals in the repository).</summary>
    public static string SuppliedRoot => Ref("Drawings and manuals");

    public EqFactory Host(bool realAccessMatrix = true, long? maxEvidenceBytes = null)
    {
        var f = new EqFactory { UseTestAuth = true, UseRealProfiles = true, UseRealAccessMatrix = realAccessMatrix, ConnectionString = Connection, StorageRoot = StorageRoot };
        if (maxEvidenceBytes is { } m) f.ExtraSettings["EqStorage:MaxEvidenceBytes"] = m.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return f;
    }

    /// <summary>
    /// Writes a subset import list (same schema and register checksum as assets/reference/document-import.json) for the given
    /// supplied paths, copies those files into <see cref="SourceRoot"/> and returns the list path.
    /// </summary>
    public string SubsetList(IEnumerable<string> paths, bool copy = true)
    {
        var full = JsonDocument.Parse(File.ReadAllText(Ref("assets/reference/document-import.json")));
        var wanted = paths.ToHashSet(StringComparer.Ordinal);
        var docs = full.RootElement.GetProperty("documents").EnumerateArray().Where(d => wanted.Contains(d.GetProperty("path").GetString()!)).ToList();
        Assert.Equal(wanted.Count, docs.Count);
        if (copy)
            foreach (var p in wanted)
            {
                var target = Path.Combine(SourceRoot, p.Replace('/', Path.DirectorySeparatorChar));
                Directory.CreateDirectory(Path.GetDirectoryName(target)!);
                File.Copy(Path.Combine(SuppliedRoot, p.Replace('/', Path.DirectorySeparatorChar)), target, overwrite: true);
            }
        var list = new Dictionary<string, object?>
        {
            ["schemaVersion"] = 1, ["description"] = "P08 test subset",
            ["drawingRegister"] = JsonSerializer.Deserialize<object>(full.RootElement.GetProperty("drawingRegister").GetRawText()),
            ["familyModelCode"] = full.RootElement.GetProperty("familyModelCode").GetString(),
            ["documents"] = docs.Select(d => JsonSerializer.Deserialize<object>(d.GetRawText())).ToList(),
        };
        var path = Path.Combine(ScratchRoot, "document-import-" + Guid.NewGuid().ToString("N")[..6] + ".json");
        File.WriteAllText(path, JsonSerializer.Serialize(list));
        return path;
    }

    public async Task<DrawingImportReport> ImportAsync(string listPath)
    {
        await using var db = NewContext();
        return await new DrawingImporter(db, new FileSystemFileStore(StorageRoot), new SystemClock())
            .ImportAsync(SourceRoot, listPath, Ref("documents/prompt-pack/reference/drawing-register.json"), "p08-test", default);
    }

    public new async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        foreach (var d in new[] { StorageRoot, SourceRoot, ScratchRoot })
            try { Directory.Delete(d, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    /// <summary>Every file currently in the protected store (relative, forward slashes).</summary>
    public IReadOnlyList<string> StoredFiles() =>
        Directory.EnumerateFiles(StorageRoot, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(StorageRoot, f).Replace('\\', '/')).Order(StringComparer.Ordinal).ToList();
}

/// <summary>Raw HTTP helper for multipart uploads and content reads through the real host pipeline.</summary>
public sealed class Files(HttpClient client)
{
    public const string A = "/eq-maintenance/api/v1";

    public static byte[] Pdf(int size = 2048)
    {
        var head = Encoding.ASCII.GetBytes("%PDF-1.4\n% synthetic P08 test evidence\n");
        var tail = Encoding.ASCII.GetBytes("\n%%EOF\n");
        var b = new byte[Math.Max(size, head.Length + tail.Length)];
        head.CopyTo(b, 0);
        for (var i = head.Length; i < b.Length - tail.Length; i++) b[i] = (byte)('a' + i % 26);
        tail.CopyTo(b, b.Length - tail.Length);
        return b;
    }

    public static byte[] Png(int size = 512)
    {
        var b = new byte[size];
        new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }.CopyTo(b, 0);
        return b;
    }

    public async Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> UploadAsync(TestUser user, string jobId, byte[] bytes, string fileName,
        string? contentType = "application/pdf", string? caption = null, string? lineId = null, Guid? key = null, IEnumerable<(string Name, string Value)>? extra = null)
    {
        var req = Http.Req(HttpMethod.Post, $"{A}/jobs/{jobId}/attachments", user);
        req.Headers.Add("Idempotency-Key", (key ?? Guid.NewGuid()).ToString());
        var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        if (contentType is not null) file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(file, "file", fileName);
        if (caption is not null) form.Add(new StringContent(caption), "caption");
        if (lineId is not null) form.Add(new StringContent(lineId), "replacementLineId");
        foreach (var (n, v) in extra ?? []) form.Add(new StringContent(v), n);
        req.Content = form;
        return await SendAsync(req);
    }

    public async Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> SendAsync(HttpRequestMessage req)
    {
        var res = await client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        var isJson = (res.Content.Headers.ContentType?.MediaType ?? "").Contains("json", StringComparison.Ordinal);
        return (res.StatusCode, text.Length > 0 && isJson ? JsonDocument.Parse(text).RootElement.Clone() : default, res);
    }

    public async Task<HttpResponseMessage> ContentAsync(TestUser? user, string documentId, string? range = null, string query = "")
    {
        var req = Http.Req(HttpMethod.Get, $"{A}/documents/{documentId}/content{query}", user);
        if (range is not null) req.Headers.TryAddWithoutValidation("Range", range);
        return await client.SendAsync(req);
    }
}
