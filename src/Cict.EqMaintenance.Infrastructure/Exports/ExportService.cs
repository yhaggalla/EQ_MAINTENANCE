using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Exports;

public sealed record ExportFile(string FileName, byte[] Content, int Rows);

/// <summary>
/// Server-generated Excel exports (DATA_CONTRACT s19, API_CONTRACT s4.27, S29, FAC12). Each export takes exactly the filtered rows of
/// its list endpoint (same query code), at most 10 000 rows (the spare-part register 25 000, D-517; 422 export_too_large), is never
/// stored, and writes one AuditEntry
/// `export.generate` with the feature, filter and row count (no file content). The endpoints require export.excel plus the list's
/// view feature, so an export never contains rows of a tab the caller cannot view.
/// </summary>
public sealed class ExportService(EqDbContext db, IClock clock, FacQuery fac, JobWork jobs, SparePartRegister register, StatusWork status)
{
    public const int MaxRows = 10_000;
    /// <summary>
    /// Repair-U2ab F4 (D-517): the spare-part register exports whole in one file (12,318 QC / RTG workbook parts today). The bound is about
    /// twice that, checked from the SQL count before any row is built, so an oversized request never materialises the rows.
    /// </summary>
    public const int SpareMaxRows = 25_000;

    private static EqProblemException TooLarge(int n, int max = MaxRows) => EqProblemException.Unprocessable("export_too_large", $"The filtered list has {n} rows; narrow the filters to at most {max}.");

    private string Stamp() => clock.UtcNow.AddMinutes(BusinessDate.ColomboOffsetMinutes).ToString("yyyyMMdd-HHmm", System.Globalization.CultureInfo.InvariantCulture);

    private static XlsxDate? Date(DateOnly? d) => d is { } v ? new XlsxDate(v) : null;

    private static XlsxDate? Date(string? text) => text is { Length: 10 } t && DateOnly.TryParseExact(t, "yyyy-MM-dd", out var d) ? new XlsxDate(d) : null;

    private static XlsxLocalTime? Local(DateTime? utc) => utc is { } u ? new XlsxLocalTime(DateTime.SpecifyKind(u, DateTimeKind.Utc).AddMinutes(BusinessDate.ColomboOffsetMinutes)) : null;

    private async Task AuditAsync(ActorContext actor, string feature, string list, object filter, int rows, CancellationToken ct)
    {
        AuditLog.Add(db, actor, clock.UtcNow, "export.generate", "Export", list, null, null, null, new { feature, list, filter, rows });
        await db.SaveChangesAsync(ct);
    }

    // ================================================================ FAC jobs (source sheet columns + calculated columns)
    public static readonly string[] FacHeaders =
    [
        "Section", "Internal Section", "Inspection/ Service", "Description", "Frequency", "Quantity", "Last Date", "Next Date", "PIC", "In-house/ Outsource",
        "Completion Progress (Recurring/ One time/ Continous)", "Status (Completed, Pending)", "Completed qty", "Pending qty", "Completed percentage", "Remarks",
        "Job number", "Due soon", "Overdue", "Days overdue", "On hold reason", "State", "Source row", "Shown on dashboard",
    ];

    private static string StatusLabel(string s) => s switch { "inProgress" => "In progress", "onHold" => "On hold", "completed" => "Completed", _ => "Pending" };

    public async Task<ExportFile> FacJobsAsync(ActorContext actor, FacJobFilter filter, CancellationToken ct)
    {
        var (rows, _) = await fac.FilteredAsync(filter, actor.ProfileId, ct);
        if (rows.Count > MaxRows) throw TooLarge(rows.Count);
        var frequencies = await db.FacFrequencies.AsNoTracking().ToDictionaryAsync(f => f.Id, ct);
        var disciplines = await db.FacDisciplines.AsNoTracking().ToDictionaryAsync(f => f.Id, ct);
        var types = await db.FacJobTypes.AsNoTracking().ToDictionaryAsync(f => f.Id, ct);
        var data = rows.Select(r =>
        {
            var j = r.Job;
            return new object?[]
            {
                "Facility", disciplines[j.DisciplineId].Name, types[j.TypeId].Name, j.Name, j.FrequencyId is { } f ? frequencies[f].Label : "Frequency not set", j.Quantity,
                Date(j.LastDoneOn), Date(j.State == FacJobStates.Active ? r.DueOn : null), r.PicDisplay, FacData.ModeLabel(j.Mode), FacData.KindLabel(j.Kind),
                StatusLabel(r.Status), r.CompletedQuantity, r.TargetQuantity - r.CompletedQuantity, FacRules.Percent(r.CompletedQuantity, r.TargetQuantity), j.Remarks,
                j.Number, r.Due.DueSoon, r.Due.Overdue, r.Due.DaysOverdue, j.IsOnHold ? j.HoldReason : null, j.State, j.SourceRow, j.ShowOnDashboard,
            };
        }).ToList();
        await AuditAsync(actor, "fac.jobs.view", "fac-jobs", filter, data.Count, ct);
        return new ExportFile($"fac-jobs-{Stamp()}.xlsx", XlsxWriter.Write("FAC jobs", FacHeaders, data), data.Count);
    }

    // ================================================================ EQ special jobs
    public static readonly string[] SpecialHeaders =
    [
        "Number", "Equipment", "Type", "Target path", "Kind", "Title", "Work status", "Cancelled", "Priority", "Planned date", "Responsible", "Created by",
        "Created (Colombo)", "Completed date", "Completion note", "Replacement line count", "Positions replaced", "Shown on dashboard / 3D",
    ];

    public async Task<ExportFile> SpecialJobsAsync(ActorContext actor, JobFilter filter, CancellationToken ct)
    {
        var items = new List<JsonElement>();
        string? cursor = null;
        do
        {
            var page = JsonSerializer.SerializeToElement(await jobs.ListAsync(filter, actor.ProfileId, 200, cursor, ct), Json.Web);
            var total = page.GetProperty("total").GetInt32();
            if (total > MaxRows) throw TooLarge(total);
            items.AddRange(page.GetProperty("items").EnumerateArray());
            cursor = page.GetProperty("nextCursor").ValueKind == JsonValueKind.String ? page.GetProperty("nextCursor").GetString() : null;
        } while (cursor is not null);
        var ids = items.Select(i => i.GetProperty("id").GetGuid()).ToList();
        var notes = await db.Jobs.AsNoTracking().Where(j => ids.Contains(j.Id)).ToDictionaryAsync(j => j.Id, j => j.CompletionNote, ct);
        var lines = await (from l in db.ReplacementLines.AsNoTracking()
                           join p in db.PartPositions.AsNoTracking() on l.PartPositionId equals p.Id
                           join e in db.Equipment.AsNoTracking() on l.EquipmentId equals e.Id
                           where ids.Contains(l.JobId) && l.State == LineStates.Committed
                           select new { l.JobId, e.Code, p.DisplayName }).ToListAsync(ct);
        static string? S(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        var data = items.Select(i =>
        {
            var id = i.GetProperty("id").GetGuid();
            var eq = i.GetProperty("equipment");
            var path = string.Join(" > ", i.GetProperty("target").GetProperty("breadcrumb").EnumerateArray().Select(b => (S(b, "code") is { } c ? c + " " : "") + S(b, "name")));
            var created = i.GetProperty("createdUtc").GetDateTime();
            return new object?[]
            {
                S(i, "number"), eq.ValueKind == JsonValueKind.Object ? S(eq, "code") : "All active " + S(i, "equipmentTypeCode"),
                eq.ValueKind == JsonValueKind.Object ? S(eq, "type") : S(i, "equipmentTypeCode"), path, S(i, "kind"), S(i, "title"), S(i, "workStatus"),
                i.GetProperty("isCancelled").GetBoolean(), S(i, "priority"), Date(S(i, "plannedOn")), S(i, "responsiblePerson"),
                S(i.GetProperty("createdBy"), "displayName"), Local(created), Date(S(i, "completedOn")), notes.GetValueOrDefault(id),
                i.GetProperty("lineCount").GetInt32(), string.Join("; ", lines.Where(l => l.JobId == id).Select(l => l.Code + " " + l.DisplayName)),
                i.GetProperty("showOnDashboard").GetBoolean(),
            };
        }).ToList();
        await AuditAsync(actor, "eq.jobs.view", "eq-special-jobs", filter, data.Count, ct);
        return new ExportFile($"eq-special-jobs-{Stamp()}.xlsx", XlsxWriter.Write("EQ special jobs", SpecialHeaders, data), data.Count);
    }

    // ================================================================ spare-part register
    public static readonly string[] StatusHeaders = ["Equipment", "Name", "Type", "Status", "Since (Colombo)", "Recorded duration (seconds)", "Reason", "Changed by", "Related job"];

    public async Task<ExportFile> StatusAsync(ActorContext actor, string? type, string? search, CancellationToken ct)
    {
        var board = JsonSerializer.SerializeToElement(await status.BoardAsync(type, search, ct), Json.Web);
        var items = board.GetProperty("items").EnumerateArray().ToList();
        if (items.Count > MaxRows) throw TooLarge(items.Count);
        static string? S(JsonElement e, string key) => e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        var data = items.Select(i =>
        {
            var e = i.GetProperty("equipment"); var s = i.GetProperty("status");
            var who = s.GetProperty("changedBy"); var job = s.GetProperty("relatedJob");
            return new object?[] { S(e, "code"), S(e, "name"), S(e, "type"), S(s, "current") == "isolated" ? "Isolated" : "Ready for OPS",
                S(s, "sinceUtc") is { } since ? Local(DateTime.Parse(since, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind)) : null,
                s.GetProperty("durationSeconds").GetDouble(), S(s, "reason"), who.ValueKind == JsonValueKind.Object ? S(who, "displayName") : null,
                job.ValueKind == JsonValueKind.Object ? S(job, "number") : null };
        }).ToList();
        await AuditAsync(actor, "eq.jobs.view", "eq-status", new { type, q = search }, data.Count, ct);
        return new ExportFile($"eq-status-{Stamp()}.xlsx", XlsxWriter.Write("EQ status", StatusHeaders, data), data.Count);
    }

    // ================================================================ spare-part register
    public static readonly string[] SpareHeaders =
    [
        "Equipment", "Type", "Main", "Sub", "Position", "Spare-part type", "Condition", "Brand", "Model/part no.", "Serial", "Replaced date",
        "Expected life (months)", "Next predicted replacement", "Flag", "Remarks", "Last change (Colombo)",
        "Mechanism", "Major Assembly", "Sub Assembly", "Qty", "Type / Spec",
    ];

    public async Task<ExportFile> SparePartsAsync(ActorContext actor, Guid? equipmentId, string? type, string? flag, string? condition, string? q, bool includeRetired, CancellationToken ct, Guid? groupId = null, DueFilter? due = null)
    {
        var page = JsonSerializer.SerializeToElement(await register.ListAsync(equipmentId, type, flag, condition, q, includeRetired, ct, groupId, limitUnfiltered: false,
            checkRows: n => { if (n > SpareMaxRows) throw TooLarge(n, SpareMaxRows); }, due: due), Json.Web);
        var rows = page.GetProperty("rows").EnumerateArray().ToList();
        if (rows.Count > SpareMaxRows) throw TooLarge(rows.Count, SpareMaxRows);
        static string? S(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        var data = rows.Select(r =>
        {
            var e = r.GetProperty("equipment");
            var p = r.GetProperty("position");
            var st = r.GetProperty("sparePartType");
            var life = r.GetProperty("expectedLifeMonths");
            var updated = r.GetProperty("updatedUtc");
            return new object?[]
            {
                S(e, "code"), S(e, "type"), S(p, "mainCode"), S(p, "subCode"), S(p, "displayName"), st.ValueKind == JsonValueKind.Object ? S(st, "name") : null,
                S(r, "condition") switch { "original" => "Original", "replaced" => "Replaced", _ => "Not recorded" }, S(r, "brand"), S(r, "modelOrPartNumber"),
                S(r, "serialNumber"), Date(S(r, "replacedOn")), life.ValueKind == JsonValueKind.Number ? life.GetDecimal() : null, Date(S(r, "nextPredictedReplacement")),
                S(r, "flag") switch { "overdue" => "Overdue", "dueSoon" => "Due soon", _ => null }, S(r, "remarks"),
                updated.ValueKind == JsonValueKind.String ? Local(updated.GetDateTime()) : null,
                S(p, "mechanism"), S(p, "majorAssembly"), S(p, "subAssembly"), p.GetProperty("quantity") is { ValueKind: JsonValueKind.Number } qty ? qty.GetDecimal() : null, S(p, "specification"),
            };
        }).ToList();
        await AuditAsync(actor, "eq.jobs.view", "spare-parts", new { equipmentId, type, flag, condition, q, includeRetired, groupId, due }, data.Count, ct);
        return new ExportFile($"spare-parts-{Stamp()}.xlsx", XlsxWriter.Write("Spare parts", SpareHeaders, data), data.Count);
    }
}
