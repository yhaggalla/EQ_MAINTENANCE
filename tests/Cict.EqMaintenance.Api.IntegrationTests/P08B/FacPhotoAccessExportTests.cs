using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

/// <summary>FAC09 (photos), FAC11/ACC03/ACC04 (role and Access-matrix denials) and FAC12 (exports) on a real disposable database.</summary>
public sealed class FacPhotoAccessExportTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    private const string A = Fac.A;

    private static string Code((HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw) r) => P06.Api.Code(r.Body);

    private async Task<Fac> StartAsync()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        return f;
    }

    private static async Task SetAccessAsync(Fac f, string role, string feature, bool on)
    {
        var matrix = await f.Api.Ok(f.Api.Get($"{A}/admin/access"));
        await f.Api.Ok(f.Api.Put($"{A}/admin/access", new { version = matrix.GetProperty("version").GetInt64(), changes = new[] { new { roleCode = role, featureKey = feature, isOn = on } }, reason = "P08B synthetic test" }));
    }

    [Fact]
    public async Task Photos_are_validated_resized_protected_and_removed_with_records()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22, 9);
        var job = await f.CreateJobAsync("monthly", quantity: 2, name: "P08B photo job");

        // A large PNG is re-encoded: long edge 1920 px and a 320 px thumbnail, JPEG without the original bytes.
        var (status, upload, _) = await f.UploadPhotoAsync(Fac.Png(3000, 2000), "IMG_0001.png");
        Assert.True(status == HttpStatusCode.Created, upload.ToString());
        Assert.Equal(1920, upload.GetProperty("width").GetInt32());
        Assert.Equal(1280, upload.GetProperty("height").GetInt32());
        var big = upload.GetProperty("uploadId").GetGuid();
        Assert.Equal(2, db.StoredFiles().Count(p => p.Contains(big.ToString("N"), StringComparison.Ordinal)));
        Assert.DoesNotContain(db.StoredFiles(), p => p.EndsWith(".png", StringComparison.Ordinal));

        // Refused uploads: disguised type, traversal name, oversized file, undecodable image, wrong role. Nothing is stored for them.
        var before = db.StoredFiles().Count;
        var disguised = await f.UploadPhotoAsync(Files("%PDF-1.4 not an image"u8.ToArray()), "photo.jpg", "image/jpeg");
        Assert.Equal((HttpStatusCode.UnsupportedMediaType, "unsupported_media_type"), (disguised.Status, Code(disguised)));
        var traversal = await f.UploadPhotoAsync(Fac.Png(10, 10), "../../evil.png");
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "upload_invalid"), (traversal.Status, Code(traversal)));
        var oversized = new byte[10 * 1024 * 1024 + 10];
        Fac.Png(4, 4).CopyTo(oversized, 0);
        var tooLarge = await f.UploadPhotoAsync(oversized, "huge.png");
        Assert.Equal((HttpStatusCode.RequestEntityTooLarge, "file_too_large"), (tooLarge.Status, Code(tooLarge)));
        var broken = Fac.Png(10, 10)[..40];
        var undecodable = await f.UploadPhotoAsync(broken, "broken.png");
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "validation_failed"), (undecodable.Status, Code(undecodable)));
        var overflow = Fac.Png(10, 10);
        System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(overflow.AsSpan(16, 4), uint.MaxValue);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await f.UploadPhotoAsync(overflow, "overflow.png")).Status);
        foreach (var u in new[] { f.Management, f.EqTeam })
            Assert.Equal(HttpStatusCode.Forbidden, (await f.UploadPhotoAsync(Fac.Png(10, 10), "x.png", asUser: u)).Status);
        Assert.Equal(before, db.StoredFiles().Count);

        // Five completion photos with one update; a sixth is refused.
        var five = new List<Guid> { big };
        for (var i = 0; i < 4; i++) five.Add(await f.PhotoAsync());
        var sixth = await f.PhotoAsync();
        var tooMany = await f.ProgressAsync(job, 1, "2026-11-22", photos: [.. five, sixth]);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "too_many_photos"), (tooMany.Status, Code(tooMany)));
        var foreign = await f.PhotoAsync(f.Team2);
        var notMine = await f.ProgressAsync(job, 1, "2026-11-22", photos: [foreign]);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "upload_invalid"), (notMine.Status, Code(notMine)));
        var ok = await f.ProgressAsync(job, 1, "2026-11-22", photos: [.. five], note: "Five photos");
        Assert.True(ok.Status == HttpStatusCode.Created, ok.Body.ToString());
        var reuse = await f.ProgressAsync(ok.Body.GetProperty("job"), 1, "2026-11-22", confirm: true, photos: [big]);
        Assert.Equal("upload_invalid", Code(reuse));

        // Job picture (one active per job; a new one replaces the old).
        var pic1 = await f.PhotoAsync();
        var withPic = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/job-picture", new { version = Fac.Version(ok.Body.GetProperty("job")), photoUploadId = pic1 }, asUser: f.Team);
        Assert.Equal(pic1, withPic.Body.GetProperty("jobPicture").GetProperty("photoId").GetGuid());
        var pic2 = await f.PhotoAsync();
        var replaced = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/job-picture", new { version = Fac.Version(withPic.Body), photoUploadId = pic2 }, asUser: f.Team);
        Assert.Equal(pic2, replaced.Body.GetProperty("jobPicture").GetProperty("photoId").GetGuid());
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacPhoto WHERE Id = '{pic1}' AND State = 'replaced'"));

        // Protected streaming: no session 401, FAC Team and EQ Team (FAC view on by default) 200, guessed id 404.
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.PhotoContentAsync(null, big)).StatusCode);
        var thumb = await f.PhotoContentAsync(f.Team, big);
        Assert.Equal(HttpStatusCode.OK, thumb.StatusCode);
        Assert.Equal("image/jpeg", thumb.Content.Headers.ContentType!.MediaType);
        Assert.Contains("no-cache", thumb.Headers.CacheControl!.ToString());
        Assert.NotNull(thumb.Headers.ETag);
        var bytes = await thumb.Content.ReadAsByteArrayAsync();
        Assert.Equal(0xFF, bytes[0]); Assert.Equal(0xD8, bytes[1]);
        Assert.Equal(HttpStatusCode.OK, (await f.PhotoContentAsync(f.EqTeam, big, "full")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await f.PhotoContentAsync(f.Team, Guid.NewGuid())).StatusCode);
        // Wrong role: Management with both FAC views switched off is denied by the matrix.
        await SetAccessAsync(f, EqRoles.Management, EqFeatures.FacJobsView, false);
        await SetAccessAsync(f, EqRoles.Management, EqFeatures.FacDashboardView, false);
        var denied = await f.PhotoContentAsync(f.Management, big);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        Assert.Equal("feature_disabled", (await Http.ProblemAsync(denied)).Code);
        await SetAccessAsync(f, EqRoles.Management, EqFeatures.FacDashboardView, true);
        // Dashboard-only reader: photos of shown active jobs only (D-140, D-159).
        Assert.Equal(HttpStatusCode.OK, (await f.PhotoContentAsync(f.Management, big)).StatusCode);
        var hidden = await f.Api.Put($"{A}/fac/jobs/{Fac.Id(job)}/display", new { version = Fac.Version(replaced.Body), showOnDashboard = false, reason = "Test" }, f.Team);
        Assert.Equal(HttpStatusCode.OK, hidden.Status);
        Assert.Equal(HttpStatusCode.NotFound, (await f.PhotoContentAsync(f.Management, big)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await f.Api.Get($"{A}/fac/jobs/{Fac.Id(job)}", f.Management)).Status);
        await SetAccessAsync(f, EqRoles.Management, EqFeatures.FacJobsView, true);

        // Removal: the uploader on the same day (recorded); the next day only Admin with a reason. Removed content: Admin only.
        var own = await f.Api.Post($"{A}/fac/photos/{five[1]}/remove", new { reason = "Duplicate photo" }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Accepted, own.Status);
        Assert.Equal(HttpStatusCode.OK, (await f.PhotoContentAsync(f.Team, five[1])).StatusCode);
        var other = await f.Api.Post($"{A}/fac/photos/{five[2]}/remove", new { reason = (string?)null }, asUser: f.Team2);
        Assert.Equal((HttpStatusCode.Forbidden, "not_update_author"), (other.Status, Code(other)));
        db.SetColombo(2026, 11, 23, 9);
        await f.Api.ApproveAsync(own);
        var nextDay = await f.Api.Post($"{A}/fac/photos/{five[2]}/remove", new { reason = (string?)null }, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Conflict, "undo_window_passed"), (nextDay.Status, Code(nextDay)));
        var adminNoReason = await f.Api.Post($"{A}/fac/photos/{five[2]}/remove", new { reason = (string?)null });
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "reason_required"), (adminNoReason.Status, Code(adminNoReason)));
        var adminRemove = await f.Api.Post($"{A}/fac/photos/{five[2]}/remove", new { reason = "Shows a person's face" });
        Assert.Equal(HttpStatusCode.OK, adminRemove.Status);
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'fac.photo.remove' AND EntityId = '{Fac.Id(job)}'"));
        Assert.Equal(HttpStatusCode.NotFound, (await f.PhotoContentAsync(f.Team, five[2])).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.PhotoContentAsync(f.Admin, five[2])).StatusCode);
        var timeline = (await f.DetailAsync(Fac.Id(job), f.Team)).GetProperty("timeline").EnumerateArray().First(t => t.GetProperty("entry").GetString() == "update");
        Assert.Equal(5, timeline.GetProperty("photos").GetArrayLength());
        Assert.Equal(2, timeline.GetProperty("photos").EnumerateArray().Count(p => p.GetProperty("state").GetString() == "removed" && p.GetProperty("thumbUrl").ValueKind == JsonValueKind.Null));
    }

    private static byte[] Files(byte[] b) => b;

    [Fact]
    public async Task Role_and_access_matrix_denials_for_fac_writes_admin_pages_and_master_list()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22, 9);
        var job = await f.CreateJobAsync("quarterly", quantity: 3, name: "P08B access job");
        var v = Fac.Version(job);
        // FAC11: Management and EQ Team are refused every FAC write on the server.
        foreach (var u in new[] { f.Management, f.EqTeam })
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await f.ProgressAsync(job, 1, "2026-11-22", asUser: u)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/hold", new { version = v, reason = "x" }, asUser: u)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Put($"{A}/fac/jobs/{Fac.Id(job)}/display", new { version = v, showOnDashboard = false, reason = (string?)null }, u)).Status);
            var create = await f.Api.Post($"{A}/fac/jobs", new { disciplineCode = "civil", typeCode = "service", name = "Denied", frequencyCode = "monthly", quantity = 1, kind = "oneTime" }, asUser: u);
            Assert.Equal((HttpStatusCode.Forbidden, "forbidden_role"), (create.Status, Code(create)));
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Get($"{A}/admin/fac/settings", u)).Status);
        }
        // Management reads FAC jobs (read-only detail).
        var mgmt = await f.DetailAsync(Fac.Id(job), f.Management);
        Assert.True(mgmt.GetProperty("readOnly").GetBoolean());

        // FAC Team: Admin pages and the import are refused; EQ writes are refused.
        foreach (var path in new[] { $"{A}/admin/fac/settings", $"{A}/admin/fac/import/batches", $"{A}/admin/fac/disciplines", $"{A}/admin/access" })
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Get(path, f.Team)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/admin/fac/import/preview", new { source = "bundled" }, asUser: f.Team)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/jobs", new { equipmentId = Guid.NewGuid(), target = new { level = "equipment" }, kind = "repair", title = "x", initialStatus = "pending" }, asUser: f.Team)).Status);
        var correction = await f.Api.Post($"{A}/admin/fac/cycles/{job.GetProperty("currentCycle").GetProperty("id").GetString()}/corrections", new { version = "AAAAAAAAAAA=", reason = "x" }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Forbidden, correction.Status);

        // ACC04: master-list writes need the optional right (default off); one-time jobs are on by default.
        var recurring = new { disciplineCode = "mechanical", typeCode = "service", name = "P08B team recurring", frequencyCode = "monthly", quantity = 2, kind = "recurring" };
        var off = await f.Api.Post($"{A}/fac/jobs", recurring, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Forbidden, "feature_disabled"), (off.Status, Code(off)));
        var oneTime = await f.CreateJobAsync("as-required", kind: "oneTime", name: "P08B team one-time", asUser: f.Team);
        // The creator may edit their own one-time job before progress; another FAC Team user may not.
        var edit = new { version = Fac.Version(oneTime), disciplineCode = "civil", typeCode = "inspection", name = "P08B team one-time (edited)", frequencyCode = "as-required", quantity = 2, kind = "oneTime",
            picProfileId = (Guid?)null, picName = (string?)null, mode = (string?)null, lastDoneOn = (string?)null, remarks = (string?)null };
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Put($"{A}/fac/jobs/{Fac.Id(oneTime)}", edit, f.Team2)).Status);
        var edited = await f.Api.Put($"{A}/fac/jobs/{Fac.Id(oneTime)}", edit, f.Team);
        Assert.Equal(HttpStatusCode.OK, edited.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/deactivate", new { version = v, reason = "x" }, asUser: f.Team)).Status);
        await SetAccessAsync(f, EqRoles.FacTeam, EqFeatures.FacMasterListManage, true);
        var granted = await f.Api.Post($"{A}/fac/jobs", recurring, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Created, granted.Status);
        var frequency = await f.Api.SendAsync(HttpMethod.Put, $"{A}/fac/jobs/{Fac.Id(granted.Body)}", new
        {
            version = Fac.Version(granted.Body), recurring.disciplineCode, recurring.typeCode, recurring.name, frequencyCode = "quarterly", recurring.quantity, recurring.kind,
        }, asUser: f.Team, approvalReason: "Revise recurrence");
        Assert.Equal(HttpStatusCode.Accepted, frequency.Status);
        Assert.Equal(Fac.Version(granted.Body), Fac.Version(await f.JobAsync(Fac.Id(granted.Body))));
        await f.Api.ApproveAsync(frequency);
        var frequencyChanged = await f.JobAsync(Fac.Id(granted.Body));
        Assert.NotEqual(Fac.Version(granted.Body), Fac.Version(frequencyChanged));
        var deactivated = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(granted.Body)}/deactivate", new { version = Fac.Version(frequencyChanged), reason = "Duplicate" }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Accepted, deactivated.Status);
        Assert.Equal("active", (await f.JobAsync(Fac.Id(granted.Body))).GetProperty("state").GetString());
        await f.Api.ApproveAsync(deactivated);
        var inactive = await f.JobAsync(Fac.Id(granted.Body));
        Assert.Equal("deactivated", inactive.GetProperty("state").GetString());
        var stillThere = await f.DetailAsync(Fac.Id(granted.Body), f.Team); // never deleted (S23)
        Assert.Equal("deactivated", stillThere.GetProperty("job").GetProperty("state").GetString());
        var inactiveProgress = await f.ProgressAsync(inactive, 1, "2026-11-22");
        Assert.Equal("job_not_active", Code(inactiveProgress));
        var reactivated = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(granted.Body)}/reactivate", new { version = Fac.Version(inactive), reason = (string?)null }, asUser: f.Team);
        Assert.Equal("active", reactivated.Body.GetProperty("state").GetString());
        await SetAccessAsync(f, EqRoles.FacTeam, EqFeatures.FacMasterListManage, false);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/fac/jobs", recurring, asUser: f.Team)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post($"{A}/fac/jobs/{Fac.Id(granted.Body)}/deactivate", new { version = Fac.Version(reactivated.Body), reason = "x" }, asUser: f.Team)).Status);
        // The matrix can never give Management or EQ Team a FAC write (ACC03).
        var matrix = await f.Api.Ok(f.Api.Get($"{A}/admin/access"));
        var refused = await f.Api.Put($"{A}/admin/access", new { version = matrix.GetProperty("version").GetInt64(), changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.FacWork, isOn = true } }, reason = "x" });
        Assert.Equal("access_cell_not_toggleable", Code(refused));
    }

    [Fact]
    public async Task My_work_filters_and_excel_exports_hold_exactly_the_filtered_rows()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22, 9);
        var team = await db.ScalarAsync("SELECT 1"); _ = team;
        var mine = await f.CreateJobAsync("monthly", quantity: 2, lastDoneOn: "2026-10-01", name: "P08B export overdue mine", discipline: "electrical", picProfileId: f.Team.Binding);
        var other = await f.CreateJobAsync("monthly", quantity: 2, lastDoneOn: "2026-10-01", name: "P08B export overdue other", discipline: "electrical", picName: "Mahesh", mode: "inHouse");
        var formula = await f.CreateJobAsync("annually", quantity: 1, name: "=HYPERLINK(\"http://example.invalid\")", discipline: "civil", remarks: "+cmd|' /C calc'!A0");
        var later = await f.CreateJobAsync("annually", quantity: 1, lastDoneOn: "2026-11-01", name: "P08B export later", discipline: "electrical");
        // My work: overdue / due soon / in progress, own PIC first.
        var mywork = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?view=mywork&discipline=electrical&q=P08B%20export", f.Team));
        var ids = mywork.GetProperty("items").EnumerateArray().Select(Fac.Id).ToList();
        Assert.Equal([Fac.Id(mine), Fac.Id(other)], ids);
        Assert.DoesNotContain(Fac.Id(later), ids);
        // Filters as URL parameters (deep-link safe tokens); unknown parameters are refused.
        var byPic = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?pic=name-mahesh&mode=inHouse&q=P08B%20export", f.Team));
        Assert.Equal([Fac.Id(other)], byPic.GetProperty("items").EnumerateArray().Select(Fac.Id).ToList());
        Assert.Equal(HttpStatusCode.BadRequest, (await f.Api.Get($"{A}/fac/jobs?bogus=1", f.Team)).Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await f.Api.Get($"{A}/fac/jobs?discipline=a%20b", f.Team)).Status);

        // FAC12: the export holds exactly the filtered rows with the source columns plus the calculated ones.
        var listed = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?discipline=electrical&q=P08B%20export&limit=200", f.Team));
        var res = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/fac-jobs.xlsx?discipline=electrical&q=P08B%20export", f.Team));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", res.Content.Headers.ContentType!.MediaType);
        Assert.Contains("no-store", res.Headers.CacheControl!.ToString());
        var sheet = Read(await res.Content.ReadAsByteArrayAsync());
        Assert.Equal(Infrastructure.Exports.ExportService.FacHeaders, sheet[0]);
        Assert.Equal(listed.GetProperty("total").GetInt32(), sheet.Count - 1);
        Assert.Equal(3, sheet.Count - 1);
        var row = sheet.Single(r => r[3] == "P08B export overdue other");
        Assert.Equal("Facility", row[0]); Assert.Equal("Electrical", row[1]); Assert.Equal("Monthly", row[4]); Assert.Equal("Mahesh", row[8]); Assert.Equal("In-house", row[9]);
        Assert.Equal("Yes", row[18]); // Overdue
        // Formula-like text stays text (inline strings, never formulas).
        var civil = Read(await (await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/fac-jobs.xlsx?discipline=civil&q=HYPERLINK", f.Team))).Content.ReadAsByteArrayAsync());
        Assert.Equal("=HYPERLINK(\"http://example.invalid\")", civil[1][3]);
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'export.generate' AND EntityId = 'fac-jobs' AND AfterJson LIKE '%\"rows\":3%'"));
        // Nothing from tabs the user cannot view: Management with FAC Jobs switched off cannot export FAC; the dashboard view alone is not enough.
        var matrix = await f.Api.Ok(f.Api.Get($"{A}/admin/access"));
        await f.Api.Ok(f.Api.Put($"{A}/admin/access", new { version = matrix.GetProperty("version").GetInt64(), changes = new[] { new { roleCode = EqRoles.Management, featureKey = EqFeatures.FacJobsView, isOn = false } }, reason = "P08B" }));
        var mgmt = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/fac-jobs.xlsx", f.Management));
        Assert.Equal(HttpStatusCode.Forbidden, mgmt.StatusCode);
        Assert.Equal("feature_disabled", (await Http.ProblemAsync(mgmt)).Code);
        Assert.Equal(HttpStatusCode.BadRequest, (await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/fac-jobs.xlsx?limit=5", f.Team))).StatusCode);
        // EQ lists export for EQ Team (EQ special jobs and the spare-part register; S29).
        await using (var context = db.NewContext())
            await new Infrastructure.Imports.FixtureSeeder(context, db.Clock).SeedAsync("P08B export test", default);
        var equipment = await f.Api.Ok(f.Api.Get($"{A}/equipment", f.EqTeam));
        var qc = equipment.GetProperty("items").EnumerateArray().First(e => e.GetProperty("code").GetString() == "QC01");
        var qc2 = equipment.GetProperty("items").EnumerateArray().First(e => e.GetProperty("code").GetString() == "QC02");
        foreach (var e in new[] { qc, qc2 })
            await f.Api.Ok(f.Api.Post($"{A}/jobs", new { equipmentId = Fac.Id(e), target = new { level = "equipment" }, kind = "repair", title = "P08B exported repair", initialStatus = "pending" }, asUser: f.EqTeam));
        var eq = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/eq-special-jobs.xlsx", f.EqTeam));
        Assert.Equal(HttpStatusCode.OK, eq.StatusCode);
        Assert.Equal(Infrastructure.Exports.ExportService.SpecialHeaders, Read(await eq.Content.ReadAsByteArrayAsync())[0]);
        var eqFiltered = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/eq-special-jobs.xlsx?equipmentId={Fac.Id(qc)}&q=P08B", f.EqTeam));
        var eqRows = Read(await eqFiltered.Content.ReadAsByteArrayAsync());
        Assert.Equal(2, eqRows.Count); Assert.Equal("QC01", eqRows[1][1]); Assert.Equal("P08B exported repair", eqRows[1][5]);
        var spare = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/spare-parts.xlsx", f.EqTeam));
        Assert.Equal(HttpStatusCode.OK, spare.StatusCode);
        Assert.Equal(Infrastructure.Exports.ExportService.SpareHeaders, Read(await spare.Content.ReadAsByteArrayAsync())[0]);
        var statusExport = await f.Client.SendAsync(Http.Req(HttpMethod.Get, $"{A}/exports/eq-status.xlsx?type=QC", f.EqTeam));
        Assert.Equal(HttpStatusCode.OK, statusExport.StatusCode);
        Assert.Equal(Infrastructure.Exports.ExportService.StatusHeaders, Read(await statusExport.Content.ReadAsByteArrayAsync())[0]);
        var statusRows = Read(await statusExport.Content.ReadAsByteArrayAsync());
        Assert.Equal(15, statusRows.Count); // 14 QCs + header, excludes RTG and ES
        Assert.Equal(Enumerable.Range(1, 14).Select(i => $"QC{i:00}"), statusRows.Skip(1).Select(r => r[0]).Order());
        Assert.Contains(statusRows.Skip(1), r => r[0] == "QC02" && r[3] == "Isolated");
        _ = formula;
    }

    /// <summary>Reads the first sheet as text (inline strings, numbers, Yes/No); asserts no formula is present.</summary>
    private static List<string?[]> Read(byte[] xlsx)
    {
        using var ms = new MemoryStream(xlsx);
        using var doc = SpreadsheetDocument.Open(ms, false);
        var ws = doc.WorkbookPart!.WorksheetParts.Single().Worksheet;
        Assert.Empty(ws.Descendants<CellFormula>());
        var rows = new List<string?[]>();
        foreach (var r in ws.Descendants<Row>())
        {
            var cells = r.Elements<Cell>().ToList();
            var max = cells.Count == 0 ? 0 : cells.Max(c => Col(c.CellReference!.Value!)) + 1;
            var values = new string?[Math.Max(max, 1)];
            foreach (var c in cells) values[Col(c.CellReference!.Value!)] = c.InlineString?.InnerText ?? c.CellValue?.Text;
            rows.Add(values);
        }
        return rows;
    }

    private static int Col(string reference)
    {
        var n = 0;
        foreach (var ch in reference.TakeWhile(char.IsLetter)) n = n * 26 + (ch - 'A' + 1);
        return n - 1;
    }
}
