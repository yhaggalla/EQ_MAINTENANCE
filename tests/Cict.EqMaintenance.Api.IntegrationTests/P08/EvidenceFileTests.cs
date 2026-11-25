using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08;

/// <summary>
/// Protected work evidence through the real host pipeline and a disposable database (FILE01, FILE02, FILE03, FILE05; API s4.9).
/// </summary>
public class EvidenceFileTests(P08Database db) : IClassFixture<P08Database>
{
    private async Task<(EqFactory Host, HttpApi Api, Files Files, TestUser Team, Guid Qc1)> StartAsync(long? maxEvidence = null)
    {
        db.RequireDb();
        var team = await db.AddUserAsync(EqRoles.EqTeam);
        var host = db.Host(maxEvidenceBytes: maxEvidence);
        var client = host.CreateClient();
        return (host, new HttpApi(client, team), new Files(client), team, await db.EquipmentIdAsync("QC01"));
    }

    private static async Task<JsonElement> JobAsync(HttpApi api, Guid equipmentId, string kind = "repair", object? target = null) =>
        await api.Ok(api.Post($"{A}/jobs", new { equipmentId, target = target ?? new { level = "equipment" }, kind, title = "P08 evidence job (synthetic)", initialStatus = "current" }));

    [Fact]
    public async Task EQ_Team_uploads_evidence_Management_reads_and_downloads_but_cannot_upload_or_remove()
    {
        var (host, api, files, team, qc1) = await StartAsync();
        using var hostScope = host;
        var job = await JobAsync(api, qc1);
        var pdf = Files.Pdf(5000);
        var (status, att, raw) = await files.UploadAsync(team, Id(job), pdf, "inspection report.pdf", caption: "Gearbox inspection (synthetic)");
        Assert.True(status == HttpStatusCode.Created, $"{(int)status} {att}");
        Assert.Equal("inspection report.pdf", att.GetProperty("fileName").GetString());
        Assert.Equal("application/pdf", att.GetProperty("contentType").GetString());
        Assert.Equal(5000, att.GetProperty("byteLength").GetInt64());
        Assert.False(att.TryGetProperty("storageKey", out _));
        Assert.DoesNotContain("evidence/", att.GetRawText(), StringComparison.Ordinal);
        var docId = att.GetProperty("documentId").GetString()!;
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'attachment.add' AND EntityId = '{att.GetProperty("id").GetString()}'"));

        var management = await db.AddUserAsync(EqRoles.Management);
        var list = await api.Ok(api.Get($"{A}/jobs/{Id(job)}/attachments", management));
        Assert.Single(list.GetProperty("items").EnumerateArray());
        var detail = await api.Ok(api.Get($"{A}/jobs/{Id(job)}", management));
        Assert.Equal(1, detail.GetProperty("attachmentCount").GetInt32());
        Assert.Single(detail.GetProperty("attachments").EnumerateArray());
        var download = await files.ContentAsync(management, docId, query: "?disposition=attachment");
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal(pdf, await download.Content.ReadAsByteArrayAsync());
        Assert.Equal("attachment", download.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("inspection report.pdf", download.Content.Headers.ContentDisposition.FileNameStar);
        Assert.True(download.Headers.CacheControl is { Private: true, NoStore: true }, download.Headers.CacheControl?.ToString());
        Assert.Equal("nosniff", download.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("\"" + att.GetProperty("sha256").GetString() + "\"", download.Headers.ETag!.Tag);

        // Management: read only. Upload, remove and every other write are refused by the server (S11, AUTH03).
        var (mUp, mBody, _) = await files.UploadAsync(management, Id(job), Files.Pdf(), "management.pdf");
        Assert.Equal(HttpStatusCode.Forbidden, mUp);
        Assert.Equal("forbidden_role", HttpApi.Code(mBody));
        var (mRm, _, _) = await api.Post($"{A}/jobs/{Id(job)}/attachments/{att.GetProperty("id").GetString()}/remove", new { reason = "Not mine (synthetic)" }, asUser: management);
        Assert.Equal(HttpStatusCode.Forbidden, mRm);
        var fac = await db.AddUserAsync(EqRoles.FacTeam);
        Assert.Equal(HttpStatusCode.Forbidden, (await files.UploadAsync(fac, Id(job), Files.Pdf(), "fac.pdf")).Status);

        // A Management user whose EQ Jobs tab is switched off cannot read evidence even with the document id (404, nothing revealed).
        using (var restricted = db.Host(realAccessMatrix: false))
        {
            restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqJobsView, false);
            var rf = new Files(restricted.CreateClient());
            Assert.Equal(HttpStatusCode.NotFound, (await rf.ContentAsync(management, docId)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await new HttpApi(restricted.CreateClient(), management).Get($"{A}/jobs/{Id(job)}/attachments")).Status);
        }
    }

    [Fact]
    public async Task Unauthenticated_direct_urls_guessed_ids_and_static_paths_never_serve_protected_files()
    {
        var (host, api, files, team, qc1) = await StartAsync();
        using var hostScope = host;
        var job = await JobAsync(api, qc1);
        var (_, att, _) = await files.UploadAsync(team, Id(job), Files.Png(900), "photo.png", "image/png");
        var docId = att.GetProperty("documentId").GetString()!;

        var anonymous = await files.ContentAsync(null, docId);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await files.SendAsync(Http.Req(HttpMethod.Get, $"{A}/documents/{docId}"))).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await files.ContentAsync(team, Guid.NewGuid().ToString())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await api.Get($"{A}/documents/{Guid.NewGuid()}")).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await files.ContentAsync(team, "not-a-guid")).StatusCode);

        // The stored key is not reachable by any public URL: neither the key path nor the sha256 name is served (FILE01).
        var stored = db.StoredFiles().Single(f => f.StartsWith("evidence/", StringComparison.Ordinal) && f.EndsWith(docId.Replace("-", ""), StringComparison.Ordinal));
        foreach (var path in new[] { "/eq-maintenance/" + stored, "/eq-maintenance/" + stored + ".png", "/eq-maintenance/assets/" + Path.GetFileName(stored), "/eq-maintenance/api/v1/" + stored })
        {
            var res = await host.CreateClient().SendAsync(Http.Req(HttpMethod.Get, path, team));
            Assert.NotEqual(HttpStatusCode.OK, res.StatusCode);
            Assert.DoesNotContain("PNG", await res.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }
        Assert.False(db.StorageRoot.StartsWith(host.WebRoot, StringComparison.OrdinalIgnoreCase) || host.WebRoot.StartsWith(db.StorageRoot, StringComparison.OrdinalIgnoreCase));

        // No endpoint fetches a client-supplied path or URL (FILE03).
        foreach (var path in new[] { $"{A}/documents", $"{A}/documents/import", $"{A}/documents/fetch?url=http://example.invalid/a.pdf", $"{A}/documents/{docId}/content?path=../../web.config" })
        {
            var (st, _, _) = await api.Post(path, new { url = "http://example.invalid/a.pdf", path = "C:/Windows/win.ini" });
            Assert.True(st is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed, $"{path}: {(int)st}");
        }
        Assert.Equal(HttpStatusCode.BadRequest, (await files.ContentAsync(team, docId, query: "?path=../../web.config")).StatusCode);
    }

    [Fact]
    public async Task Traversal_names_mislabelled_and_oversized_files_are_refused_without_writing_to_storage()
    {
        var (host, api, files, team, qc1) = await StartAsync(maxEvidence: 1024 * 1024);
        using var hostScope = host;
        var job = await JobAsync(api, qc1);
        var before = db.StoredFiles();

        async Task Refused(int status, string code, byte[] bytes, string name, string? type = "application/pdf")
        {
            var (st, body, _) = await files.UploadAsync(team, Id(job), bytes, name, type);
            Assert.True((int)st == status && HttpApi.Code(body) == code, $"{name}: {(int)st} {body}");
            Assert.DoesNotContain(db.StorageRoot, body.GetRawText(), StringComparison.OrdinalIgnoreCase);
        }
        await Refused(422, "upload_invalid", Files.Pdf(), "../../outside.pdf");
        await Refused(422, "upload_invalid", Files.Pdf(), "..\\..\\outside.pdf");
        await Refused(422, "upload_invalid", Files.Pdf(), "C:/Windows/evil.pdf");
        await Refused(422, "upload_invalid", Files.Pdf(), "CON.pdf");
        await Refused(415, "unsupported_media_type", Files.Pdf(), "tool.exe", "application/octet-stream");
        await Refused(415, "unsupported_media_type", Files.Png(), "renamed.pdf");                 // PNG bytes named .pdf
        await Refused(415, "unsupported_media_type", Files.Pdf(), "report.pdf", "image/png");     // declared type disagrees
        await Refused(415, "unsupported_media_type", "<html><script>alert(1)</script>"u8.ToArray(), "page.png", "image/png");
        await Refused(413, "file_too_large", Files.Pdf(1024 * 1024 + 10), "big.pdf");
        await Refused(422, "upload_invalid", [], "empty.pdf");

        // Unknown multipart fields and a missing file are refused too; nothing above left a file behind.
        var (unk, unkBody, _) = await files.UploadAsync(team, Id(job), Files.Pdf(), "ok.pdf", extra: [("storageKey", "evidence/../../x")]);
        Assert.Equal(HttpStatusCode.BadRequest, unk);
        Assert.Equal("unknown_property", HttpApi.Code(unkBody));
        var noFile = Http.Req(HttpMethod.Post, $"{A}/jobs/{Id(job)}/attachments", team);
        noFile.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        noFile.Content = new MultipartFormDataContent { { new StringContent("caption only"), "caption" } };
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await files.SendAsync(noFile)).Status);
        var json = Http.Req(HttpMethod.Post, $"{A}/jobs/{Id(job)}/attachments", team);
        json.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        json.Content = new StringContent("{\"path\":\"C:/x.pdf\"}", System.Text.Encoding.UTF8, "application/json");
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await files.SendAsync(json)).Status);
        Assert.Equal(before, db.StoredFiles());
        Assert.Empty(Directory.EnumerateFiles(db.StorageRoot, "*.tmp", SearchOption.AllDirectories));
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.JobAttachment WHERE JobId = '{Id(job)}'"));

        // Exactly at the limit is accepted.
        Assert.Equal(HttpStatusCode.Created, (await files.UploadAsync(team, Id(job), Files.Pdf(1024 * 1024), "limit.pdf")).Status);
    }

    [Fact]
    public async Task Upload_is_idempotent_job_scoped_and_refused_for_cancelled_jobs_or_lines_of_another_job()
    {
        var (host, api, files, team, qc1) = await StartAsync();
        using var hostScope = host;
        var job = await JobAsync(api, qc1);
        var before = db.StoredFiles();
        var key = Guid.NewGuid();
        var pdf = Files.Pdf(3000);
        var first = await files.UploadAsync(team, Id(job), pdf, "a.pdf", key: key);
        var replay = await files.UploadAsync(team, Id(job), pdf, "a.pdf", key: key);
        Assert.Equal(HttpStatusCode.Created, replay.Status);
        Assert.Equal("true", replay.Raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(first.Body.GetProperty("id").GetString(), replay.Body.GetProperty("id").GetString());
        var reused = await files.UploadAsync(team, Id(job), Files.Pdf(3001), "a.pdf", key: key);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, reused.Status);
        Assert.Equal("idempotency_key_reused", HttpApi.Code(reused.Body));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.JobAttachment WHERE JobId = '{Id(job)}'"));
        // The replay and the refused reuse wrote nothing that stayed: exactly the first upload's file was added.
        var added = Assert.Single(db.StoredFiles().Except(before));
        Assert.EndsWith(first.Body.GetProperty("documentId").GetString()!.Replace("-", ""), added, StringComparison.Ordinal);

        // A replacement line of another job (another equipment's job included) cannot be named; guessed job ids are 404.
        var motor = await db.Next("QC02");
        var qc2 = await db.EquipmentIdAsync("QC02");
        var other = await api.Ok(api.Post($"{A}/jobs", new { equipmentId = qc2, target = new { level = "part", partPositionId = motor.Id }, kind = "replacement", title = "Other job (synthetic)", initialStatus = "current" }));
        var otherDone = await api.Ok(api.Post($"{A}/jobs/{Id(other)}/complete", new { version = Version(other), completedOn = DaysAgo(1), completionNote = "Done (synthetic)", lines = new[] { Line(motor.Id, DaysAgo(1)) } }));
        var foreignLine = otherDone.GetProperty("lines")[0].GetProperty("id").GetString();
        var (fs, fb, _) = await files.UploadAsync(team, Id(job), Files.Pdf(), "line.pdf", lineId: foreignLine);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, fs);
        Assert.Equal("target_not_in_equipment", HttpApi.Code(fb));
        Assert.Equal(HttpStatusCode.Created, (await files.UploadAsync(team, Id(otherDone), Files.Pdf(), "line.pdf", lineId: foreignLine)).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await files.UploadAsync(team, Guid.NewGuid().ToString(), Files.Pdf(), "ghost.pdf")).Status);

        var cancelled = await JobAsync(api, qc1);
        await api.ApproveAsync(await api.Post($"{A}/jobs/{Id(cancelled)}/cancel", new { version = Version(cancelled), reason = "Raised in error (synthetic)" }), await db.AddUserAsync(EqRoles.Admin));
        var (cs, cb, _) = await files.UploadAsync(team, Id(cancelled), Files.Pdf(), "late.pdf");
        Assert.Equal(HttpStatusCode.Conflict, cs);
        Assert.Equal("job_cancelled", HttpApi.Code(cb));
    }

    [Fact]
    public async Task Removal_rules_range_requests_and_missing_file_recovery()
    {
        var (host, api, files, team, qc1) = await StartAsync();
        using var hostScope = host;
        var job = await JobAsync(api, qc1);
        var pdf = Files.Pdf(4096);
        var (_, att, _) = await files.UploadAsync(team, Id(job), pdf, "range.pdf");
        var docId = att.GetProperty("documentId").GetString()!;

        // Range requests (PDF viewers) are served from protected storage through the same authorization.
        var partial = await files.ContentAsync(team, docId, "bytes=0-9");
        Assert.Equal(HttpStatusCode.PartialContent, partial.StatusCode);
        Assert.Equal(pdf[..10], await partial.Content.ReadAsByteArrayAsync());
        Assert.Equal(4096, partial.Content.Headers.ContentRange!.Length);
        Assert.Equal("inline", partial.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal(HttpStatusCode.Unauthorized, (await files.ContentAsync(null, docId, "bytes=0-9")).StatusCode);

        // Only the uploader (job uncompleted) or Admin removes; content is retained and served to Admin only afterwards.
        var colleague = await db.AddUserAsync(EqRoles.EqTeam);
        var (os, ob, _) = await api.Post($"{A}/jobs/{Id(job)}/attachments/{att.GetProperty("id").GetString()}/remove", new { reason = "Not mine (synthetic)" }, asUser: colleague);
        Assert.Equal(HttpStatusCode.Forbidden, os);
        Assert.Equal("not_attachment_uploader", HttpApi.Code(ob));
        Assert.Equal("reason_required", HttpApi.Code((await api.Post($"{A}/jobs/{Id(job)}/attachments/{att.GetProperty("id").GetString()}/remove", new { reason = " " })).Body));
        var removed = await api.Ok(api.Post($"{A}/jobs/{Id(job)}/attachments/{att.GetProperty("id").GetString()}/remove", new { reason = "Wrong photo (synthetic)" }));
        Assert.Equal("removed", removed.GetProperty("state").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await files.ContentAsync(team, docId)).StatusCode);
        var admin = await db.AddUserAsync(EqRoles.Admin);
        Assert.Equal(HttpStatusCode.OK, (await files.ContentAsync(admin, docId)).StatusCode);
        Assert.Single(db.StoredFiles(), f => f.EndsWith(docId.Replace("-", ""), StringComparison.Ordinal));
        var listed = await api.Ok(api.Get($"{A}/jobs/{Id(job)}/attachments"));
        Assert.Equal("Wrong photo (synthetic)", listed.GetProperty("items")[0].GetProperty("removal").GetProperty("reason").GetString());

        // Missing file (removed from the disposable store): actionable 404 file_unavailable without paths; work and history unaffected.
        var (_, att2, _) = await files.UploadAsync(team, Id(job), Files.Pdf(), "missing.pdf");
        var doc2 = att2.GetProperty("documentId").GetString()!;
        var key2 = db.StoredFiles().Single(f => f.EndsWith(doc2.Replace("-", ""), StringComparison.Ordinal));
        File.Delete(Path.Combine(db.StorageRoot, key2.Replace('/', Path.DirectorySeparatorChar)));
        var missing = await files.ContentAsync(team, doc2);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        var problem = await missing.Content.ReadAsStringAsync();
        Assert.Contains("file_unavailable", problem, StringComparison.Ordinal);
        Assert.DoesNotContain(db.StorageRoot, problem, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("evidence/", problem, StringComparison.Ordinal);
        var meta = await api.Ok(api.Get($"{A}/documents/{doc2}"));
        Assert.False(meta.GetProperty("contentAvailable").GetBoolean());
        Assert.False(meta.TryGetProperty("storageKey", out _));
        Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/jobs/{Id(job)}")).Status);
        Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/equipment/{qc1}/history")).Status);

        // Admin removes evidence of a completed job; the uploader cannot (completed work is Admin-corrected only).
        var done = await api.Ok(api.Post($"{A}/jobs/{Id(job)}/complete", new { version = Version(await api.Ok(api.Get($"{A}/jobs/{Id(job)}"))), completedOn = Today, completionNote = "Done (synthetic)", lines = Array.Empty<object>() }));
        var (cs, cb, _) = await api.Post($"{A}/jobs/{Id(done)}/attachments/{att2.GetProperty("id").GetString()}/remove", new { reason = "After completion (synthetic)" });
        Assert.Equal(HttpStatusCode.Conflict, cs);
        Assert.Equal("job_completed", HttpApi.Code(cb));
        Assert.Equal(HttpStatusCode.OK, (await api.Post($"{A}/jobs/{Id(done)}/attachments/{att2.GetProperty("id").GetString()}/remove", new { reason = "Admin cleanup (synthetic)" }, asUser: admin)).Status);
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'attachment.remove' AND EntityId IN ('{att.GetProperty("id").GetString()}', '{att2.GetProperty("id").GetString()}')"));
    }
}
