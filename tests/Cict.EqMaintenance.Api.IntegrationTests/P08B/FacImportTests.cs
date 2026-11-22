using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

/// <summary>FAC01/FAC02 (S23): the one-time reviewable import of the supplied facility job list against a real disposable database.</summary>
public sealed class FacImportTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    private const string A = Fac.A;

    private static JsonElement Row(JsonElement preview, int sourceRow, int? split = null) =>
        preview.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("sourceRow").GetInt32() == sourceRow
            && (split is null ? r.GetProperty("splitIndex").ValueKind == JsonValueKind.Null : r.GetProperty("splitIndex").GetInt32() == split));

    [Fact]
    public async Task Preview_confirm_rerun_and_lock_after_first_progress()
    {
        var f = await Fac.StartAsync(db);
        var api = f.Api;

        // ---- Only Admin previews or confirms (FAC Team, EQ Team, Management: 403 on the server).
        foreach (var u in new[] { f.Team, f.EqTeam, f.Management })
            Assert.Equal(HttpStatusCode.Forbidden, (await api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }, asUser: u)).Status);

        // ---- Preview: 114 jobs from 111 sheet rows with every row's saved form, opening state and issues; nothing saved.
        var preview = await api.Ok(api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }));
        Assert.Equal(114, preview.GetProperty("rows").GetArrayLength());
        Assert.Equal(111, preview.GetProperty("counts").GetProperty("sheetRows").GetInt32());
        Assert.Equal(114, preview.GetProperty("counts").GetProperty("create").GetInt32());
        Assert.False(preview.GetProperty("locked").GetBoolean());
        Assert.Equal("a7ee8c710cd4ed379d594b659b096f0aefe07c8e6fafcafed63c3b06bea5e6d0", preview.GetProperty("sheetSha256").GetString());
        Assert.Equal(7, preview.GetProperty("knownSourceIssues").GetArrayLength());
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob"));
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacFrequency"));

        // FAC02 field mapping: blank quantity -> 1, blank PIC/mode/dates stay blank, two-frequency rows are two jobs.
        var r37 = Row(preview, 37); // blank quantity, PIC, mode and dates in the sheet
        Assert.Equal(1, r37.GetProperty("savedForm").GetProperty("quantity").GetInt32());
        Assert.Equal(JsonValueKind.Null, r37.GetProperty("savedForm").GetProperty("sheetQuantity").ValueKind);
        Assert.Contains("quantity-blank-import-as-1", r37.GetProperty("issues").EnumerateArray().Select(i => i.GetString()));
        Assert.Equal(JsonValueKind.Null, r37.GetProperty("savedForm").GetProperty("picName").ValueKind);
        Assert.Equal(JsonValueKind.Null, r37.GetProperty("savedForm").GetProperty("mode").ValueKind);
        Assert.Equal(JsonValueKind.Null, r37.GetProperty("savedForm").GetProperty("lastDoneOn").ValueKind);
        Assert.Equal("inHouse", Row(preview, 29).GetProperty("savedForm").GetProperty("mode").GetString());
        foreach (var split in new[] { 54, 56, 69 })
        {
            Assert.Equal("daily", Row(preview, split, 0).GetProperty("savedForm").GetProperty("frequencyCode").GetString());
            Assert.NotEqual("daily", Row(preview, split, 1).GetProperty("savedForm").GetProperty("frequencyCode").GetString());
        }
        // Row 14 opens On hold with its remark (4 of 4 awaiting confirmation; continuous, no due date).
        var r14 = Row(preview, 14).GetProperty("openingState");
        Assert.True(r14.GetProperty("onHold").GetBoolean());
        Assert.Equal("Not released required areas for maintenances and services from OPS", r14.GetProperty("holdReason").GetString());
        Assert.Equal(4, r14.GetProperty("completedQuantity").GetInt32());
        Assert.Contains("completed-quantity-at-target-on-pending-row", Row(preview, 14).GetProperty("issues").EnumerateArray().Select(i => i.GetString()));
        // Row 2: Pending with 345 done opens In progress 345/414; sheet percentages are not stored as typed values.
        Assert.Equal("inProgress", Row(preview, 2).GetProperty("openingState").GetProperty("status").GetString());
        Assert.Equal(345, Row(preview, 2).GetProperty("openingState").GetProperty("completedQuantity").GetInt32());
        // Row 12: last done 2025-08-12 + 12 months; the sheet's typed next date is ignored and flagged.
        Assert.Equal("2026-08-12", Row(preview, 12).GetProperty("openingState").GetProperty("dueOn").GetString());
        Assert.Contains("sheet-next-date-ignored", Row(preview, 12).GetProperty("issues").EnumerateArray().Select(i => i.GetString()));
        Assert.Contains(Row(preview, 55).GetProperty("issues").EnumerateArray().Select(i => i.GetString()), i => i == "frequency-missing-or-unparsed");

        // ---- Confirm with a stale hash is refused; the correct hash creates everything in one transaction.
        var stale = await api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = new string('0', 64), resolutions = Array.Empty<object>() });
        Assert.Equal(HttpStatusCode.Conflict, stale.Status);
        Assert.Equal("import_preview_stale", P06.Api.Code(stale.Body));
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob"));
        var hash = preview.GetProperty("previewHash").GetString();
        var key = Guid.NewGuid();
        var doubleConfirm = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = hash, resolutions = Array.Empty<object>() }, key)));
        Assert.All(doubleConfirm, r => Assert.True(r.Status == HttpStatusCode.OK, r.Body.ToString()));
        Assert.Single(doubleConfirm, r => r.Raw.Headers.Contains("Idempotent-Replayed"));
        var report = doubleConfirm[0].Body;
        Assert.Equal(114, report.GetProperty("counts").GetProperty("created").GetInt32());
        Assert.Equal(114, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob WHERE DataOrigin = 'facImport'"));
        Assert.Equal(3, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacDiscipline"));
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJobType"));
        Assert.Equal(12, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacFrequency"));
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacImportBatch WHERE SheetSha256 = 'a7ee8c710cd4ed379d594b659b096f0aefe07c8e6fafcafed63c3b06bea5e6d0' AND LEN(SourceFileSha256) = 64"));
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob WHERE SourceRow = 14 AND IsOnHold = 1"));
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacProgressUpdate WHERE Kind = 'importOpening' AND Quantity = 345"));
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'fac.import.confirm'"));
        // Same key replays the stored report without a second batch.
        var replay = await api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = hash, resolutions = Array.Empty<object>() }, key);
        Assert.Equal("true", replay.Raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacImportBatch"));

        // The imported jobs read correctly: row 12 overdue, row 2 in progress, row 14 on hold, no due date without a last date.
        var list = await api.Ok(api.Get($"{A}/fac/jobs?limit=200&state=all"));
        Assert.Equal(114, list.GetProperty("total").GetInt32());
        var items = list.GetProperty("items").EnumerateArray().ToList();
        JsonElement Job(int row, int? split = null) => items.Single(j => j.GetProperty("sourceRow").GetInt32() == row && (split is null ? j.GetProperty("sourceSplitIndex").ValueKind == JsonValueKind.Null : j.GetProperty("sourceSplitIndex").GetInt32() == split));
        Assert.Contains("overdue", Job(12).GetProperty("flags").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal("inProgress", Job(2).GetProperty("status").GetString());
        Assert.Equal(345, Job(2).GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        Assert.Equal("onHold", Job(14).GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, Job(29).GetProperty("currentCycle").GetProperty("dueOn").ValueKind);
        Assert.Equal("Running hours: the next due date is entered at completion.", Job(29).GetProperty("currentCycle").GetProperty("noDueReason").GetString());
        Assert.Equal("doneToday", Job(54, 0).GetProperty("doneAction").GetString());
        Assert.Equal("oneTime", Job(85).GetProperty("kind").GetString());

        // ---- Re-run before progress: every row unchanged, no duplicates, opening states left as they were.
        var again = await api.Ok(api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }));
        Assert.Equal(114, again.GetProperty("counts").GetProperty("unchanged").GetInt32());
        var cyclesBefore = await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacCycle");
        var rerun = await api.Ok(api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = again.GetProperty("previewHash").GetString(), resolutions = Array.Empty<object>() }));
        Assert.Equal(0, rerun.GetProperty("counts").GetProperty("created").GetInt32());
        Assert.Equal(0, rerun.GetProperty("counts").GetProperty("openingReset").GetInt32());
        Assert.Equal(114, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob"));
        Assert.Equal(cyclesBefore, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacCycle"));

        // ---- An Admin edit of an imported job is kept on a re-run with the same source (unchanged, not a conflict).
        var weighbridge = Job(3);
        var lists = await api.Ok(api.Get($"{A}/fac/lists"));
        Assert.Equal(12, lists.GetProperty("frequencies").GetArrayLength());
        await api.Ok(api.Put($"{A}/fac/jobs/{Fac.Id(weighbridge)}", new
        {
            version = Fac.Version(weighbridge), disciplineCode = "electrical", typeCode = "inspection", name = "Weighbridge maintenance (Admin edited)", frequencyCode = "monthly",
            quantity = 3, kind = "recurring", picProfileId = (Guid?)null, picName = "Mahesh", mode = "outsource", lastDoneOn = "2026-10-14", remarks = (string?)null,
        }));
        var afterEdit = await api.Ok(api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }));
        Assert.Equal("unchanged", Row(afterEdit, 3).GetProperty("action").GetString());
        Assert.NotEqual(again.GetProperty("previewHash").GetString(), afterEdit.GetProperty("previewHash").GetString());
        var obsolete = await api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = again.GetProperty("previewHash").GetString(), resolutions = Array.Empty<object>() });
        Assert.Equal("import_preview_stale", P06.Api.Code(obsolete.Body));
        await api.Ok(api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = afterEdit.GetProperty("previewHash").GetString(), resolutions = Array.Empty<object>() }));
        var kept = await f.JobAsync(Fac.Id(weighbridge));
        Assert.Equal("2026-11-14", Fac.Due(kept));
        Assert.Equal(3, kept.GetProperty("currentCycle").GetProperty("targetQuantity").GetInt32());

        // A revised source and an Admin edit conflict. No resolution/keepAdmin preserve the entire cycle; takeSource is explicit.
        var revised = JsonNode.Parse(FacImport.BundledBytes())!;
        revised["jobs"]!.AsArray().Single(j => j!["sourceRow"]!.GetValue<int>() == 3)!["name"] = "Revised source weighbridge";
        using var req = Http.Req(HttpMethod.Post, $"{A}/admin/fac/import/uploads", f.Admin);
        req.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(Encoding.UTF8.GetBytes(revised.ToJsonString())), "file", "revised.json"); req.Content = form;
        using var uploaded = await f.Client.SendAsync(req);
        Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
        var uploadId = JsonDocument.Parse(await uploaded.Content.ReadAsStringAsync()).RootElement.GetProperty("uploadId").GetGuid();
        var source = new { uploadId };
        var conflict = await api.Ok(api.Post($"{A}/admin/fac/import/preview", new { source }));
        Assert.Equal("conflict", Row(conflict, 3).GetProperty("action").GetString());
        var skipped = await api.Ok(api.Post($"{A}/admin/fac/import/confirm", new { source, previewHash = conflict.GetProperty("previewHash").GetString(), resolutions = Array.Empty<object>() }));
        Assert.Equal(1, skipped.GetProperty("counts").GetProperty("skipped").GetInt32());
        await api.Ok(api.Post($"{A}/admin/fac/import/confirm", new { source, previewHash = conflict.GetProperty("previewHash").GetString(), resolutions = new[] { new { sourceRow = 3, splitIndex = (int?)null, resolution = "keepAdmin" } } }));
        Assert.Equal("2026-11-14", Fac.Due(await f.JobAsync(Fac.Id(weighbridge))));
        await api.Ok(api.Post($"{A}/admin/fac/import/confirm", new { source, previewHash = conflict.GetProperty("previewHash").GetString(), resolutions = new[] { new { sourceRow = 3, splitIndex = (int?)null, resolution = "takeSource" } } }));
        Assert.Equal("Revised source weighbridge", (await f.JobAsync(Fac.Id(weighbridge))).GetProperty("name").GetString());
        Assert.Equal(114, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob"));

        // ---- First progress on an imported job: preview still works, confirm is refused.
        var dredging = Job(85);
        var (s, b, _) = await f.ProgressAsync(dredging, 1, "2026-11-22", confirm: true);
        Assert.True(s == HttpStatusCode.Created, b.ToString());
        var locked = await api.Ok(api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }));
        Assert.True(locked.GetProperty("locked").GetBoolean());
        var refused = await api.Post($"{A}/admin/fac/import/confirm", new { source = "bundled", previewHash = locked.GetProperty("previewHash").GetString(), resolutions = Array.Empty<object>() });
        Assert.Equal(HttpStatusCode.Conflict, refused.Status);
        Assert.Equal("import_locked_by_progress", P06.Api.Code(refused.Body));
        Assert.Equal(114, await db.ScalarAsync("SELECT COUNT(*) FROM eq.FacJob"));
        var batches = await api.Ok(api.Get($"{A}/admin/fac/import/batches"));
        Assert.True(batches.GetProperty("locked").GetBoolean());
        Assert.Equal(6, batches.GetProperty("items").GetArrayLength());
    }
}
