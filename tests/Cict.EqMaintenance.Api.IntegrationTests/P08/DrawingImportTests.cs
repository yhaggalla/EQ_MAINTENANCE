using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Microsoft.EntityFrameworkCore;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08;

/// <summary>
/// Controlled import of the supplied drawing set and protected preview (FILE01, FILE04, S14; DATA s12 import-drawings). Uses a
/// temporary copy of a subset of the supplied files; the supplied folder is only read.
/// </summary>
public class DrawingImportTests(P08Database db) : IClassFixture<P08Database>
{
    private const string A = Files.A;

    private void Copy(string rel, Action<string>? alter = null)
    {
        var target = Path.Combine(db.SourceRoot, rel.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        File.Copy(Path.Combine(P08Database.SuppliedRoot, rel.Replace('/', Path.DirectorySeparatorChar)), target, overwrite: true);
        alter?.Invoke(target);
    }

    private static string Sha(string path) => Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(path)));

    [Fact]
    public async Task Import_verifies_checksums_skips_non_source_files_deduplicates_links_sources_and_serves_previews_only_to_authorized_users()
    {
        db.RequireDb();
        string[] listed = ["As-bulit drawing/cover.pdf", "As-bulit drawing/J526A0300.pdf", "As-bulit drawing/J526A1200.pdf", "As-bulit drawing/J526A00_002.png",
            "As-bulit drawing/J526A1300.pdf", "As-bulit drawing/J526A1400.pdf"];
        var list = db.SubsetList(listed, copy: false);
        foreach (var p in listed[..4]) Copy(p);
        // J526A1300 is listed but absent (missing); J526A1400 is present with altered content (checksum mismatch).
        Copy("As-bulit drawing/J526A1400.pdf", f => File.AppendAllText(f, "tampered"));
        Copy("As-bulit drawing/Thumbs.db");
        File.WriteAllText(Path.Combine(db.SourceRoot, "As-bulit drawing", "~$lock.docx"), "office lock");
        File.Copy(Path.Combine(db.SourceRoot, "As-bulit drawing", "cover.pdf"), Path.Combine(db.SourceRoot, "As-bulit drawing", "unlisted copy.pdf"));
        var sourceHashes = Directory.EnumerateFiles(db.SourceRoot, "*", SearchOption.AllDirectories).ToDictionary(f => f, Sha);

        var first = await db.ImportAsync(list);
        Assert.Equal("applied", first.Outcome);
        Assert.Equal(4, first.Counts["created"]);
        Assert.Equal(2, first.Counts["skippedExcluded"]);
        Assert.Equal(1, first.Counts["skippedUnlisted"]);
        Assert.Equal(1, first.Counts["missing"]);
        Assert.Equal(1, first.Counts["checksumMismatch"]);
        Assert.Contains(first.Items, i => i.Code.EndsWith("Thumbs.db", StringComparison.Ordinal) && i.Action == "skippedExcluded");
        Assert.Contains(first.Items, i => i.Code.EndsWith("~$lock.docx", StringComparison.Ordinal) && i.Action == "skippedExcluded");
        Assert.Equal(4, first.Links["equipmentModel"]);
        Assert.True(first.Links["sceneNode"] > 0, "scene nodes cite J526A0300/J526A1200");
        Assert.True(first.Links["parameterObservation"] > 0, "parameter observations cite J526A0300");
        Assert.Contains(first.UnresolvedReferences, u => JsonSerializer.Serialize(u).Contains("\"J526A0600\"", StringComparison.Ordinal));
        Assert.Equal(4, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Document WHERE Kind IN ('sourceDrawing','referencePhoto','sourceManual')"));
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Document WHERE OriginalFileName LIKE '%Thumbs%' OR OriginalFileName LIKE '~$%' OR SourceRelativePath LIKE '%:%'"));
        var stored = db.StoredFiles().Where(f => f.StartsWith("sources/", StringComparison.Ordinal)).ToList();
        Assert.Equal(4, stored.Count);
        Assert.Contains(stored, f => f.EndsWith(Sha(Path.Combine(db.SourceRoot, "As-bulit drawing", "J526A0300.pdf")), StringComparison.Ordinal));
        // The originals were only read.
        Assert.All(sourceHashes, kv => Assert.Equal(kv.Value, Sha(kv.Key)));

        // FILE04: a second import changes nothing (checksums de-duplicate documents and links).
        var links = await db.ScalarAsync("SELECT COUNT(*) FROM eq.DocumentLink");
        var second = await db.ImportAsync(list);
        Assert.Equal("noChange", second.Outcome);
        Assert.Equal(4, second.Counts["unchanged"]);
        Assert.False(second.Counts.ContainsKey("created"));
        Assert.Equal(4, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Document"));
        Assert.Equal(links, await db.ScalarAsync("SELECT COUNT(*) FROM eq.DocumentLink"));
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ReferenceImportBatch WHERE Kind = 'drawings'"));

        // Preview: authorized readers get the protected PDF (with range requests); others get nothing.
        using var host = db.Host();
        var client = host.CreateClient();
        var files = new Files(client);
        var management = await db.AddUserAsync(EqRoles.Management);
        var api = new HttpApi(client, management);
        var familyId = (await api.FamilyAsync()).GetProperty("id").GetString();
        var modelDocs = await api.Ok(api.Get($"{A}/equipment-models/{familyId}/documents"));
        var hoist = modelDocs.GetProperty("items").EnumerateArray().Single(d => d.GetProperty("drawingNumber").GetString() == "J526A0300");
        Assert.NotEmpty(hoist.GetProperty("referencedPages").EnumerateArray());
        Assert.Equal(4, modelDocs.GetProperty("items").GetArrayLength());
        var docId = hoist.GetProperty("id").GetString()!;
        var meta = await api.Ok(api.Get($"{A}/documents/{docId}"));
        Assert.Equal("sourceDrawing", meta.GetProperty("kind").GetString());
        Assert.Equal(4, meta.GetProperty("pageCount").GetInt32());
        Assert.True(meta.GetProperty("contentAvailable").GetBoolean());
        Assert.False(meta.TryGetProperty("storageKey", out _));
        Assert.False(meta.TryGetProperty("sourceRelativePath", out _));
        var original = File.ReadAllBytes(Path.Combine(db.SourceRoot, "As-bulit drawing", "J526A0300.pdf"));
        var full = await files.ContentAsync(management, docId);
        Assert.Equal(HttpStatusCode.OK, full.StatusCode);
        Assert.Equal("application/pdf", full.Content.Headers.ContentType!.MediaType);
        Assert.Equal(original, await full.Content.ReadAsByteArrayAsync());
        var range = await files.ContentAsync(management, docId, "bytes=100-199");
        Assert.Equal(HttpStatusCode.PartialContent, range.StatusCode);
        Assert.Equal(original[100..200], await range.Content.ReadAsByteArrayAsync());
        var fac = await db.AddUserAsync(EqRoles.FacTeam);
        Assert.Equal(HttpStatusCode.PartialContent, (await files.ContentAsync(fac, docId, "bytes=0-0")).StatusCode); // FAC Team reads EQ
        Assert.Equal(HttpStatusCode.Unauthorized, (await files.ContentAsync(null, docId)).StatusCode);
        using (var restricted = db.Host(realAccessMatrix: false))
        {
            restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqFleetView, false);
            var rc = restricted.CreateClient();
            Assert.Equal(HttpStatusCode.NotFound, (await new Files(rc).ContentAsync(management, docId)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await new HttpApi(rc, management).Get($"{A}/equipment-models/{familyId}/documents")).Status);
        }
    }

    [Fact]
    public void The_supplied_import_list_matches_the_register_and_excludes_non_source_files()
    {
        var list = JsonDocument.Parse(File.ReadAllText(P08Database.Ref("assets/reference/document-import.json"))).RootElement;
        var register = File.ReadAllBytes(P08Database.Ref("documents/prompt-pack/reference/drawing-register.json"));
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(register)), list.GetProperty("drawingRegister").GetProperty("sha256").GetString());
        var docs = list.GetProperty("documents").EnumerateArray().ToList();
        Assert.Equal(38, docs.Count(d => d.GetProperty("kind").GetString() == "sourceDrawing"));
        Assert.DoesNotContain(docs, d => Cict.EqMaintenance.Infrastructure.Imports.DrawingImporter.IsExcluded(Path.GetFileName(d.GetProperty("path").GetString()!)));
        Assert.DoesNotContain(docs, d => d.GetProperty("path").GetString()!.Contains(':') || d.GetProperty("path").GetString()!.Contains(".."));
        foreach (var d in docs)
        {
            var file = Path.Combine(P08Database.SuppliedRoot, d.GetProperty("path").GetString()!.Replace('/', Path.DirectorySeparatorChar));
            Assert.True(File.Exists(file), file);
            Assert.Equal(d.GetProperty("sha256").GetString(), Sha(file));
        }
    }
}

/// <summary>Drawing links reach installed positions only through their own verified model (S14, SRC06; separate database).</summary>
public class DrawingLinkTests(P08Database db) : IClassFixture<P08Database>
{
    private const string A = Files.A;

    [Fact]
    public async Task Drawings_reach_a_verified_equipment_position_through_its_template_and_scene_node_but_not_unverified_or_foreign_positions()
    {
        db.RequireDb();
        var list = db.SubsetList(["As-bulit drawing/J526A0300.pdf", "As-bulit drawing/J526A0200.pdf"]);
        // The fixture already generated the family's templates, so template links are created with the scene-node links.
        var first = await db.ImportAsync(list);
        Assert.True(first.Links["positionTemplate"] > 0);
        Assert.Equal("noChange", (await db.ImportAsync(list)).Outcome);
        using var host = db.Host();
        var client = host.CreateClient();
        var reader = await db.AddUserAsync(EqRoles.Management);
        var api = new HttpApi(client, reader);

        // Equipment without a verified model shows no family documents (SRC06).
        var noModel = await db.EquipmentIdAsync("SYN-QC03");
        var none = await api.Ok(api.Get($"{A}/equipment/{noModel}/documents"));
        Assert.False(none.GetProperty("available").GetBoolean());
        Assert.Equal("noVerifiedModel", none.GetProperty("reason").GetString());
        Assert.Empty(none.GetProperty("family").EnumerateArray());

        var id = await db.EquipmentIdAsync("SYN-QC01");
        await using var ctx = db.NewContext();
        // An installed position of SYN-QC01 whose template cites J526A0300 (scene nodes can also be hotspots or areas).
        var position = await (from p in ctx.PartPositions join l in ctx.DocumentLinks on p.PositionTemplateId equals l.TargetId join d in ctx.Documents on l.DocumentId equals d.Id
                              where p.EquipmentId == id && l.TargetType == "positionTemplate" && d.DrawingNumber == "J526A0300" select p.Id).FirstAsync();
        var docs = await api.Ok(api.Get($"{A}/equipment/{id}/documents?positionId={position}"));
        Assert.True(docs.GetProperty("available").GetBoolean());
        Assert.Contains(docs.GetProperty("family").EnumerateArray(), d => d.GetProperty("drawingNumber").GetString() == "J526A0200");
        var cite = Assert.Single(docs.GetProperty("position").EnumerateArray(), d => d.GetProperty("drawingNumber").GetString() == "J526A0300");
        Assert.NotEmpty(cite.GetProperty("pages").EnumerateArray());

        // A position of another equipment item is refused for this equipment (target mismatch).
        var foreign = await db.Next("SYN-QC02");
        var (st, body, _) = await api.Get($"{A}/equipment/{id}/documents?positionId={foreign.Id}");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, st);
        Assert.Equal("target_not_in_equipment", HttpApi.Code(body));
    }
}
