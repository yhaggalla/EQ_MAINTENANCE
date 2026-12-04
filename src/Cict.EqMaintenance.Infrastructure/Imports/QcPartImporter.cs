using System.Data;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record QcPartImportRequest(string? SourceSha256);
/// <summary>
/// One crane of a QC / RTG workbook import report. Repair-U2y step 2: <c>Refreshed</c> counts matched rows whose workbook facts the import
/// changes (D-506), <c>Remapped</c> the QC rows bound to their approved model part (R1, D-508), <c>Held</c> the matched rows left unchanged
/// while a pending approval targets the part (D-506), and <c>CommissionedOn</c> the QC commissioning date the import sets (D-507).
/// Repair-U2y step 3 (D-521..D-525): <c>Held</c> counts every part the import leaves as it is because a pending approval targets it
/// (refresh, restore, relink or retirement); <c>HeldNotes</c> says per crane what waits and why. <c>Commissioning</c> is <c>set</c>,
/// <c>unchanged</c> (the date already matches; only the marker is written) or <c>held</c> (it waits for pending requests), else null;
/// <c>CommissionedOnBefore</c> is the current date and <c>CommissionedOn</c> the rule date whenever <c>Commissioning</c> is not null
/// (QC and RTG). <c>NewlyShown</c> counts parts that get a condition from this import and so newly appear on the right card by default
/// (D-472), <c>UnticksEnded</c> those of them a user had unticked while Not recorded; <c>HeldHistoryEvents</c> the workbook history
/// events of held parts that wait (not in <c>NewHistoryEvents</c>). Repair-U2y step 3b (S2, D-526): <c>UnticksEndedByDate</c> counts
/// recorded parts a user had unticked that show on the right card again because this import changes their predicted replacement date
/// (refreshed workbook facts or Commissioned on; D-472's new-prediction or flag rule).
/// </summary>
public sealed record QcPartImportEquipment(string Code, int SourceRows, int Existing, int New, int Retired, int Restored = 0,
    int Refreshed = 0, int Remapped = 0, int Held = 0, string? CommissionedOn = null, string? CommissionedOnBefore = null,
    string? Commissioning = null, IReadOnlyList<string>? HeldNotes = null, int NewlyShown = 0, int UnticksEnded = 0, int HeldHistoryEvents = 0,
    int UnticksEndedByDate = 0);
public sealed record QcPartImportReport(string Source, string SourceSha256, string Outcome, IReadOnlyList<QcPartImportEquipment> Equipment,
    IReadOnlyList<string> MissingEquipment, int DatedRows, int PreservedCurrentRecords, int HistoryEvents, int NewHistoryEvents, int HeldHistoryEvents = 0);

/// <summary>
/// Repair-U2y step 2 (R2, D-509): what the QC import knows before it binds a workbook row to the mesh its approved mapping names
/// (D-503). <see cref="PartWorkbookImporter.RemapSkipReason"/> turns it into a decision.
/// </summary>
/// <param name="StoredPosition">The row's position existed before this import (a new position has no binding entry).</param>
/// <param name="HasOwnEntry">The row's position has an entry in the crane's active scene binding.</param>
/// <param name="AlreadyBound">The mesh already opens the row's position.</param>
/// <param name="TargetEntry">The mesh has an entry in the active binding (false: the mesh is unbound).</param>
/// <param name="TargetHasPosition">The mesh's entry names a position (false: a sub-mechanism entry).</param>
/// <param name="OwnerClaimedByRow">The mesh's position is claimed by a workbook row in this import.</param>
/// <param name="OwnerKeepsMesh">The mesh's position stays in use after this import: it is not retired and this import does not retire it.</param>
/// <param name="PositionNodes">Both the mesh and the row's current node are position nodes of the binding's model version.</param>
/// <param name="SameSubMechanism">Both nodes belong to the same sub mechanism (B4).</param>
public sealed record RemapFacts(bool StoredPosition, bool HasOwnEntry, bool AlreadyBound, bool TargetEntry, bool TargetHasPosition,
    bool OwnerClaimedByRow, bool OwnerKeepsMesh, bool PositionNodes, bool SameSubMechanism);

public sealed class QcPartImporter(EqDbContext db, IClock clock) : PartWorkbookImporter(db, clock, "QC");
public sealed class RtgPartImporter(EqDbContext db, IClock clock) : PartWorkbookImporter(db, clock, "RTG");

public abstract class PartWorkbookImporter
{
    private readonly EqDbContext db;
    private readonly IClock clock;
    private readonly string type;
    private readonly string sourceKind;

    private protected PartWorkbookImporter(EqDbContext db, IClock clock, string type)
    {
        this.db = db;
        this.clock = clock;
        this.type = type;
        sourceKind = type.ToLowerInvariant() + "Workbook";
    }

    internal static bool Supports(string? type) => type is "QC" or "RTG";
    internal static bool IsWorkbookSource(string? source) => source is "qcWorkbook" or "rtgWorkbook";
    internal static IQueryable<Guid> WorkbookEquipment(EqDbContext db) =>
        from asset in db.Equipment
        join equipmentType in db.EquipmentTypes on asset.EquipmentTypeId equals equipmentType.Id
        where equipmentType.Code == "QC" || equipmentType.Code == "RTG" &&
            db.PartPositions.Any(p => p.EquipmentId == asset.Id && p.ComponentWorkbookRow != null)
        select asset.Id;
    private static readonly Guid[] DemoSubjects =
    [
        new("b8dc49e4-80b2-4a85-a4c5-706ed1c9d54b"), new("5b249283-960f-4d56-8408-91ca5a93bbe1"),
        new("5b249283-960f-4d56-8408-91ca5a93bbe2"), new("5b249283-960f-4d56-8408-91ca5a93bbe3"),
        new("5b249283-960f-4d56-8408-91ca5a93bbe4"), new("5b249283-960f-4d56-8408-91ca5a93bbe5"), new("5b249283-960f-4d56-8408-91ca5a93bbe6"),
    ];
    private static readonly Lazy<Dictionary<string, QcWorkbook.Mapping>> Mappings = new(QcWorkbook.ApprovedMappings);
    public const string RestoreReasonPrefix = "Restored by the workbook import";
    /// <summary>Repair-U2y step 2 (D-507): audit action of the one-time QC commissioning date step (also its per-asset marker).</summary>
    public const string CommissionAction = "equipment.commission";

    /// <summary>
    /// Repair-U2y step 2 (D-506): who owns the current register fields of a workbook part. <c>App</c>: a condition, replacement, item edit,
    /// correction, job or installation was recorded in the app, so every current field stays as the app has it. <c>Workbook</c>: the import
    /// sets condition, last replacement, brand, serial and remark. <c>WorkbookKeepRemark</c>: as Workbook, but a remark entered in the app
    /// stays. A manual next replacement date, a life override and a corrected fitted date are never written by an import in any case.
    /// </summary>
    private enum Owner { Workbook, WorkbookKeepRemark, App }
    private static readonly HashSet<string> NonRecordSources = ["registerSchedule", "registerRemarks", "designation"];
    private sealed record EventMatch(WorkbookInstallation Installation, SparePartConditionHistory? Entry, DateTime Occurred, string Reason, string After)
    {
        public bool Changed => Entry is null || Entry.OccurredUtc != Occurred || Entry.Reason != Reason || Entry.AfterJson != After;
    }
    internal sealed record CurrentValues(string? Condition, DateOnly? ReplacedOn, string? Brand, string? Remarks, string? SerialNumber);

    /// <summary>
    /// Repair-U2ab F1 (D-514): with no non-voided installation event left on the part, a register or job record whose installation was
    /// voided, and the correction rows that voided it, are void history: they do not make the part's current fields app-owned.
    /// </summary>
    private static bool VoidHistory(SparePartConditionHistory entry) =>
        entry.Source == "correction" || entry.InstallationEventId is not null || entry.ReplacementLineId is not null;

    // The current register values a workbook-owned row takes. Repair-U2u review M1: the main sheet's "Current Component Brand" and
    // Remark are the current values; on QC the latest event only fills a blank. Repair-U2y step 2 (D-505): only the latest Replacement
    // event, so a commissioning (or other) Original never becomes the current remark or brand.
    private static CurrentValues WorkbookValues(PartWorkbookRow row, IEnumerable<WorkbookInstallation> installations, bool rtg)
    {
        var latest = rtg ? null : installations.LastOrDefault(i => !i.Original);
        return new CurrentValues(row.ReplacedOn.HasValue ? "replaced" : row.FittedOn.HasValue ? "original" : null, row.ReplacedOn,
            row.Brand ?? latest?.Brand, row.Remark ?? latest?.Remark, row.SerialNumber);
    }

    /// <summary>
    /// Repair-U2ab F1 (D-514): the workbook's current values (condition, last replacement, brand, serial, remark) of a QC / RTG workbook
    /// part in the approved embedded workbook, the values an import gives a workbook-owned row; null when the part's row (equipment, row
    /// number and component) is not in it.
    /// </summary>
    internal static CurrentValues? WorkbookCurrent(string type, string equipmentCode, PartPosition part)
    {
        if (!Supports(type) || part.ComponentWorkbookRow is not { } number) return null;
        var source = PartWorkbook.ForType(type);
        var row = source.Rows.FirstOrDefault(r => r.Equipment == equipmentCode && r.Row == number && ComponentHierarchy.Identity(r.Component) == part.ComponentIdentity);
        return row is null ? null : WorkbookValues(row, source.Installations[(row.Equipment, row.Path)], type == "RTG");
    }

    /// <summary>D-487 as amended (Repair-U2y step 2, D-507): QC01-QC12 were commissioned on 1 Feb 2013, QC13-QC14 on 1 Feb 2019.</summary>
    public static DateOnly? QcCommissionedOn(string code) =>
        code.Length == 4 && code.StartsWith("QC", StringComparison.Ordinal) && int.TryParse(code.AsSpan(2), out var number) && number is >= 1 and <= 14
            ? number <= 12 ? new DateOnly(2013, 2, 1) : new DateOnly(2019, 2, 1) : null;

    /// <summary>Repair-U2y step 3 (D-523): RTG01-RTG40 were commissioned on 1 Feb 2013, RTG41-RTG46 on 1 Feb 2019 (the dates of D-487).</summary>
    public static DateOnly? RtgCommissionedOn(string code) =>
        code.Length == 5 && code.StartsWith("RTG", StringComparison.Ordinal) && int.TryParse(code.AsSpan(3), out var number) && number is >= 1 and <= 46
            ? number <= 40 ? new DateOnly(2013, 2, 1) : new DateOnly(2019, 2, 1) : null;

    /// <summary>The commissioning date rule of a workbook type (QC D-507, RTG D-523), else null.</summary>
    public static DateOnly? CommissionedOnRule(string type, string code) =>
        type == "QC" ? QcCommissionedOn(code) : type == "RTG" ? RtgCommissionedOn(code) : null;

    /// <summary>
    /// Repair-U2z2 (D-503) with Repair-U2y step 2 (R2, D-509): why the QC import leaves a model-part binding as it is, or null to bind.
    /// The mesh's position gives it up only when it is retired or retired by this import and no workbook row claims it.
    /// </summary>
    public static string? RemapSkipReason(RemapFacts facts) =>
        !facts.StoredPosition || !facts.HasOwnEntry ? "notBound"
        : facts.AlreadyBound ? "alreadyBound"
        : facts.TargetEntry && !facts.TargetHasPosition ? "targetWithoutPosition"
        : facts.TargetEntry && facts.OwnerClaimedByRow ? "ownerClaimedByRow"
        : facts.TargetEntry && facts.OwnerKeepsMesh ? "activeOwner"
        : !facts.PositionNodes ? "notPositionNode"
        : !facts.SameSubMechanism ? "subMechanismMismatch"
        : null;

    internal static Task<Guid[]> DemoProfileIdsAsync(EqDbContext db, CancellationToken ct) => db.UserProfiles.AsNoTracking()
        .Where(profile => DemoSubjects.Contains(profile.PortalSubjectId)).Select(profile => profile.ProfileId).ToArrayAsync(ct);

    public async Task<object> PreviewAsync(CancellationToken ct) => await RunCoreAsync(null, false, ct);

    public async Task<CommandOutcome> ConfirmAsync(ActorContext actor, QcPartImportRequest request, CancellationToken ct)
    {
        if (request.SourceSha256 != PartWorkbook.ForType(type).Sha256)
            throw EqProblemException.Conflict($"{type.ToLowerInvariant()}_workbook_changed", "Preview the approved workbook before confirming the import.");
        return new CommandOutcome(200, await RunCoreAsync(actor, true, ct));
    }

    public Task<QcPartImportReport> ImportAsync(CancellationToken ct) => db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var report = await RunCoreAsync(null, true, ct);
        await transaction.CommitAsync(ct);
        return report;
    });

    internal async Task<QcPartImportReport> RunCoreAsync(ActorContext? actor, bool apply, CancellationToken ct)
    {
        if (apply) await FacData.AppLockAsync(db, $"part-workbook-{type}", ct);
        var source = PartWorkbook.ForType(type);
        var equipmentType = await db.EquipmentTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Code == type, ct);
        var codes = source.Rows.Select(r => r.Equipment).Distinct().ToArray();
        var equipment = equipmentType is null ? new Dictionary<string, Equipment>() : await db.Equipment.AsNoTracking()
            .Where(e => e.EquipmentTypeId == equipmentType.Id && codes.Contains(e.NormalizedCode)).ToDictionaryAsync(e => e.NormalizedCode, ct);
        var missing = codes.Where(code => !equipment.ContainsKey(code)).ToArray();
        if (apply && missing.Length > 0) throw EqProblemException.Unprocessable($"{type.ToLowerInvariant()}_workbook_missing_equipment", $"Register the missing {type} assets: {string.Join(", ", missing)}.");
        var now = clock.UtcNow;
        var hierarchy = new ComponentHierarchy(db, clock);
        var groups = equipmentType is null ? new Dictionary<Guid, ComponentGroup>() : await hierarchy.GroupsAsync(equipmentType.Id, true, apply, ct);
        var report = new List<QcPartImportEquipment>();
        var equipmentIds = equipment.Values.Select(e => e.Id).ToArray();
        var positionsQuery = db.PartPositions.Where(p => equipmentIds.Contains(p.EquipmentId));
        var positions = (await (apply ? positionsQuery : positionsQuery.AsNoTracking()).ToListAsync(ct)).ToLookup(p => p.EquipmentId);
        // Repair-U2y step 2 (D-506): the preview reads the register, history and installations too (untracked), so it can count the
        // rows a confirm would refresh with the same rules.
        var conditionsQuery = db.SparePartConditions.Where(c => equipmentIds.Contains(c.EquipmentId));
        var current = await (apply ? conditionsQuery : conditionsQuery.AsNoTracking()).ToDictionaryAsync(c => c.PartPositionId, ct);
        var demoProfiles = await DemoProfileIdsAsync(db, ct);
        var rtg = type == "RTG";
        var maxRevisions = apply ? await db.SparePartConditionHistory.AsNoTracking()
            .Where(h => equipmentIds.Contains(h.EquipmentId) && !db.SparePartConditions.Any(c => c.PartPositionId == h.PartPositionId))
            .GroupBy(h => h.PartPositionId).ToDictionaryAsync(g => g.Key, g => g.Max(h => h.Revision), ct) : [];
        // Repair-U2z2 (D-501): the designation row an import writes when it restores a workbook part carries no condition, so it
        // never turns the part into a preserved (user-owned) record.
        var history = (await db.SparePartConditionHistory.AsNoTracking()
            .Where(h => equipmentIds.Contains(h.EquipmentId) && h.Source != sourceKind
                && !(h.Source == "designation" && h.Reason != null && h.Reason.StartsWith(RestoreReasonPrefix))).ToListAsync(ct))
            .ToLookup(h => h.PartPositionId);
        var workbookQuery = db.SparePartConditionHistory.Where(h => equipmentIds.Contains(h.EquipmentId) && h.Source == sourceKind);
        // Repair-U2u review L2: grouped, so two entries with the same part, kind and date never throw; matched in revision order.
        var storedEvents = (await (apply ? workbookQuery : workbookQuery.AsNoTracking()).ToListAsync(ct))
            .GroupBy(h =>
            {
                // The first QC workbook stored the import timestamp. Its snapshot carries the replacement date.
                using var json = JsonDocument.Parse(h.AfterJson!);
                var original = json.RootElement.GetProperty("condition").GetString() == "original";
                var day = DateOnly.ParseExact(json.RootElement.GetProperty(original ? "fittedOn" : "replacedOn").GetString()!, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
                return (h.PartPositionId, original, day);
            })
            .ToDictionary(g => g.Key, g => g.OrderBy(h => h.Revision).ToList());
        var newHistoryEvents = 0;
        var sceneEntries = rtg && apply ? (await (from binding in db.EquipmentSceneBindings
            join entry in db.SceneBindingEntries on binding.Id equals entry.BindingId
            where equipmentIds.Contains(binding.EquipmentId) && binding.Status == BindingStatuses.Active
                && entry.PartPositionId != null
            select entry).ToListAsync(ct)).ToDictionary(e => e.PartPositionId!.Value) : [];
        // Repair-U2z2 (D-503): the QC import binds a workbook row with an approved model part to that mesh. Read untracked and
        // changed with single-statement updates, so a swap never trips the one-node / one-position unique indexes midway.
        // Repair-U2y step 2 (R1, D-508): read in the preview too, so the preview counts the remaps without writing.
        var qcScene = !rtg ? (await (from binding in db.EquipmentSceneBindings.AsNoTracking()
            join entry in db.SceneBindingEntries.AsNoTracking() on binding.Id equals entry.BindingId
            where equipmentIds.Contains(binding.EquipmentId) && binding.Status == BindingStatuses.Active && entry.NodeKey != null
            select new { entry, binding.SceneModelVersionId }).ToListAsync(ct)).ToLookup(x => x.entry.EquipmentId) : null;
        var eventsQuery = db.InstallationEvents.Where(e => equipmentIds.Contains(e.EquipmentId) && e.VoidedUtc == null);
        var events = (await (apply ? eventsQuery : eventsQuery.AsNoTracking()).OrderBy(e => e.Sequence).ToListAsync(ct)).ToLookup(e => e.PartPositionId);
        // Repair-U2y step 2 (D-506): a part with a pending approval request is not refreshed, so the request stays applicable.
        // Repair-U2y step 3 (L2, D-521): nor restored, relinked or retired; the asset's commissioning step waits for pending requests
        // on parts whose prediction uses Commissioned on and for pending Retire / Reactivate requests of the asset (both versioned on
        // values the step changes).
        const string positionTarget = "position:";
        var pending = await db.ApprovalRequests.AsNoTracking()
            .Where(a => a.State == ApprovalRequest.Pending && a.EquipmentId != null && equipmentIds.Contains(a.EquipmentId.Value))
            .Select(a => new { a.TargetKey, a.Operation, EquipmentId = a.EquipmentId!.Value }).ToListAsync(ct);
        var held = pending.Where(a => a.TargetKey.StartsWith(positionTarget, StringComparison.Ordinal))
            .Select(a => Guid.TryParse(a.TargetKey.AsSpan(positionTarget.Length), out var id) ? id : Guid.Empty).ToHashSet();
        var assetRequests = pending.Where(a => a.Operation is "equipment.retire" or "equipment.reactivate" && a.TargetKey == $"equipment:{a.EquipmentId}")
            .ToLookup(a => a.EquipmentId, a => a.Operation == "equipment.retire" ? "Retire" : "Reactivate");
        // Repair-U2y step 2 (D-507): the QC commissioning date is set once per asset; the audit entry is the marker.
        // Repair-U2y step 3 (D-523): the RTG import does the same with the RTG rule.
        var commissioned = (await db.AuditEntries.AsNoTracking()
            .Where(a => a.Action == CommissionAction && a.EquipmentId != null && equipmentIds.Contains(a.EquipmentId.Value))
            .Select(a => a.EquipmentId!.Value).Distinct().ToListAsync(ct)).ToHashSet();
        // Repair-U2y step 3 (N2, D-525): right-card choices (D-472) and the flag timing, read only, to count the parts that newly appear.
        var choices = await db.SparePartVisibility.AsNoTracking().Where(v => equipmentIds.Contains(v.EquipmentId)).ToDictionaryAsync(v => v.PartPositionId, ct);
        var today = BusinessDate.Today(clock);
        var dueSoonDays = await db.EqSettings.AsNoTracking().Where(s => s.Id == 1).Select(s => (int?)s.SparePartDueSoonDays).SingleOrDefaultAsync(ct)
            ?? EqSettings.DefaultSparePartDueSoonDays;
        // Repair-U2y step 3b (S2, D-526): spare part types for the register's life rule in the before / after right-card count.
        var spareTypes = await db.SparePartTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        var heldHistoryEvents = 0;
        var engine = new InstallationEngine(db);
        var preserved = 0;
        var dated = 0;
        var voidedDemoEvents = 0;
        int order = 0;
        ComponentGroup Group(Guid type, Guid? parent, int level, string name, string sourcePath, string? code = null, string? anchor = null)
        {
            var id = ComponentHierarchy.LegacyId(type, $"{type} workbook/" + sourcePath);
            if (groups.TryGetValue(id, out var found)) return found;
            var normalized = ComponentHierarchy.Normal(name);
            found = groups.Values.SingleOrDefault(g => g.ParentId == parent && g.Level == level && g.NormalizedName == normalized);
            if (found is not null) return found;
            var created = new ComponentGroup { Id = id, ParentId = parent, EquipmentTypeId = type, Name = ComponentHierarchy.Clean(name), NormalizedName = normalized,
                Level = level, SortOrder = order++, LegacySubCode = code, AnchorKey = anchor };
            groups.Add(id, created);
            if (apply) db.ComponentGroups.Add(created);
            return created;
        }
        // Repair-U2z2 (D-500): the same lookup as Group without creating, so a preview never adds groups.
        ComponentGroup? FindGroup(Guid type, Guid? parent, int level, string name, string sourcePath)
        {
            if (groups.TryGetValue(ComponentHierarchy.LegacyId(type, $"{type} workbook/" + sourcePath), out var found)) return found;
            var normalized = ComponentHierarchy.Normal(name);
            return groups.Values.SingleOrDefault(g => g.ParentId == parent && g.Level == level && g.NormalizedName == normalized);
        }
        ComponentGroup? FindSub(Guid type, PartWorkbookRow row)
        {
            var main = FindGroup(type, null, 1, row.Mechanism, ComponentHierarchy.PathKey(row.Mechanism));
            var assembly = main is null ? null : FindGroup(type, main.Id, 2, row.Assembly, ComponentHierarchy.PathKey(row.Mechanism, row.Assembly));
            return assembly is null ? null : FindGroup(type, assembly.Id, 3, row.SubAssembly, ComponentHierarchy.PathKey(row.Mechanism, row.Assembly, row.SubAssembly));
        }
        foreach (var rows in source.Rows.GroupBy(r => r.Equipment))
        {
            if (!equipment.TryGetValue(rows.Key, out var asset)) continue;
            var old = positions[asset.Id].ToDictionary(p => p.SemanticKey, StringComparer.OrdinalIgnoreCase);
            var byComponent = old.Values.Where(p => p.ComponentSubAssemblyId is not null && p.ComponentIdentity is not null)
                .ToDictionary(p => (p.ComponentSubAssemblyId, p.ComponentIdentity));
            // Repair-U2z (D-496): a stored row number is a link only while the position still carries that row's component.
            // Grouped, so a duplicate or stale row link never throws; the active claimant wins and the rest retire below.
            var imported = old.Values.Where(p => p.ComponentWorkbookRow.HasValue).GroupBy(p => p.ComponentWorkbookRow!.Value)
                .ToDictionary(g => g.Key, g => g.OrderBy(p => p.State == PositionStates.Active ? 0 : 1).ThenBy(p => p.Id).ToList());
            var restored = 0;
            var refreshed = 0;
            var heldRows = 0;
            var heldEvents = 0;
            var notes = new List<string>();
            var (newlyShown, unticksEnded, unticksByDate) = (0, 0, 0);
            // Repair-U2y step 3b (S2, D-526): Commissioned on after this import (the rule date unless set before or waiting), for the
            // predictions the right-card count compares; the parts already counted.
            var commissionedAfter = CommissionedOnRule(type, asset.NormalizedCode) is { } ruleDate && !commissioned.Contains(asset.Id)
                && (asset.CommissionedOn == ruleDate || CommissioningHold(asset) is null) ? ruleDate : asset.CommissionedOn;
            var counted = new HashSet<Guid>();
            var legacyByName = old.Values.Where(p => p.ComponentSubAssemblyId is null)
                .ToLookup(p => ComponentHierarchy.Normal(p.DisplayName));
            var kept = new HashSet<Guid>();
            var chains = new Dictionary<string, (Guid Main, Guid Sub)>();
            var existing = 0;
            var modelParts = new List<(PartPosition Part, string Node, int Row)>();
            foreach (var row in rows)
            {
                if (row.ReplacedOn.HasValue) dated++;
                var rtgKey = rtg ? RtgWorkbookMapping.PositionKey(row) : null;
                var installations = source.Installations[(row.Equipment, row.Path)];
                var identity = ComponentHierarchy.Identity(row.Component);
                // Repair-U2z2 (D-500): the row link also needs the row's sub-assembly, since one crane repeats component names.
                var linkSub = imported.ContainsKey(row.Row) ? FindSub(asset.EquipmentTypeId, row) : null;
                var importedPosition = linkSub is null ? null : imported[row.Row]
                    .FirstOrDefault(p => p.ComponentIdentity == identity && p.ComponentSubAssemblyId == linkSub.Id && !kept.Contains(p.Id));
                if (importedPosition is not null)
                {
                    kept.Add(importedPosition.Id);
                    existing++;
                    var matches = MatchEvents(importedPosition.Id, row, installations);
                    var missingEvents = matches.Count(m => m.Entry is null);
                    if (!rtg && Mappings.Value.GetValueOrDefault(row.Path)?.ModelKey is { } linkedModel) modelParts.Add((importedPosition, linkedModel, row.Row));
                    // Repair-U2z (D-496): a workbook row is always an active major spare part with its workbook name, even when an
                    // earlier step retired, undesignated or renamed its position. The ID, history, condition and bindings stay.
                    var name = ComponentHierarchy.Clean(row.Component);
                    var restore = importedPosition.State != PositionStates.Active || !importedPosition.IsMajorSparePart || importedPosition.DisplayName != name;
                    // Repair-U2y step 2 (D-506): a pending approval keeps the part as it is until the request is decided.
                    // Repair-U2y step 3 (L2, L3, D-521, D-522): also no restore and no RTG relink (both change the part the request is
                    // versioned on), and its missing workbook events wait instead of counting as "to add".
                    if (held.Contains(importedPosition.Id))
                    {
                        heldRows++;
                        heldEvents += missingEvents;
                        if (restore) notes.Add($"Restore waits: {importedPosition.DisplayName} (pending approval)");
                        continue;
                    }
                    newHistoryEvents += missingEvents;
                    if (restore)
                    {
                        restored++;
                        if (apply) Restore(importedPosition, name, asset, row);
                    }
                    if (apply) LinkRtgPosition(importedPosition, rtgKey, old);
                    CountRightCard(importedPosition, row, matches, asset, counted, commissionedAfter, ref newlyShown, ref unticksEnded, ref unticksByDate);
                    if (await RefreshAsync(importedPosition, row, matches, asset)) refreshed++;
                    continue;
                }
                var mapping = rtg ? null : Mappings.Value.GetValueOrDefault(row.Path);
                var rtgMapping = rtg ? RtgWorkbookMapping.SubAssembly(row) : default;
                var subPath = ComponentHierarchy.PathKey(row.Mechanism, row.Assembly, row.SubAssembly);
                var subMapping = rtg ? null : Mappings.Value.GetValueOrDefault(subPath);
                var main = Group(asset.EquipmentTypeId, null, 1, row.Mechanism, ComponentHierarchy.PathKey(row.Mechanism));
                var assembly = Group(asset.EquipmentTypeId, main.Id, 2, row.Assembly, ComponentHierarchy.PathKey(row.Mechanism, row.Assembly), anchor: subMapping?.GroupId);
                var sub = Group(asset.EquipmentTypeId, assembly.Id, 3, row.SubAssembly, subPath, subMapping?.Code ?? rtgMapping.Code, subMapping?.SubId ?? rtgMapping.Anchor);
                var position = (rtgKey is not null ? old.GetValueOrDefault(rtgKey) : null) ??
                    byComponent.GetValueOrDefault((sub.Id, identity)) ??
                    (mapping?.Key is { } key ? old.GetValueOrDefault(key) : null) ??
                    (mapping?.ModelKey is { } modelKey ? old.GetValueOrDefault(modelKey) : null);
                if (rtg && position is null)
                {
                    var named = legacyByName[ComponentHierarchy.Normal(row.Component)];
                    if (named.Count() == 1) position = named.Single();
                }
                if (position is not null && !kept.Add(position.Id)) position = null;
                if (position is not null)
                {
                    existing++;
                    // Repair-U2y step 2 (R1): collected before the preview stops here, so the preview counts its remaps.
                    if (mapping?.ModelKey is { } modelNode) modelParts.Add((position, modelNode, row.Row));
                    // Repair-U2y step 3 (N1, L3, D-521, D-522): a stored part matched without its row link is held the same way while a
                    // request is pending (no relink, facts, row number or register change; kept, so never retired), and only events
                    // that the import will really add are counted.
                    var stored = MatchEvents(position.Id, row, installations);
                    var missingEvents = stored.Count(m => m.Entry is null);
                    if (held.Contains(position.Id))
                    {
                        heldRows++;
                        heldEvents += missingEvents;
                        notes.Add($"Relink waits: {position.DisplayName} (pending approval)");
                        continue;
                    }
                    newHistoryEvents += missingEvents;
                    CountRightCard(position, row, stored, asset, counted, commissionedAfter, ref newlyShown, ref unticksEnded, ref unticksByDate);
                }
                else newHistoryEvents += installations.Count();
                if (!apply) continue;
                if (position is null)
                {
                    var code = mapping?.Code ?? sub.LegacySubCode ?? "171";
                    if (!chains.TryGetValue(code, out var chain)) chains[code] = chain = await hierarchy.EnsureLegacyChainAsync(asset, code, now, actor.By(), ct);
                    position = NewPosition(asset.Id, chain, row.Component, row.Quantity, now, actor.By());
                    position.SemanticKey = mapping?.Key is { } approvedKey && !old.ContainsKey(approvedKey) ? approvedKey : position.SemanticKey;
                    db.PartPositions.Add(position);
                    kept.Add(position.Id);
                    if (mapping?.ModelKey is { } newNode) modelParts.Add((position, newNode, row.Row));
                }
                position.ComponentSubAssemblyId = sub.Id;
                position.ComponentIdentity = identity;
                SetWorkbookFacts(position, row);
                position.ComponentWorkbookRow = row.Row;
                if (rtg) LinkRtgPosition(position, rtgKey, old);
                else position.ComponentAnchorKey = mapping?.AnchorKey;
                position.DisplayName = ComponentHierarchy.Clean(row.Component);
                position.State = PositionStates.Active;
                position.ConfirmedUtc ??= now;
                position.IsMajorSparePart = true;
                var owner = await OwnAsync(position, current.GetValueOrDefault(position.Id), asset, row);
                ApplyWorkbookCondition(position, row, MatchEvents(position.Id, row, installations), owner);
            }
            // A stale workbook link (a row number no row claimed this run) retires too, so the register never lists a row twice.
            // Repair-U2z2 (D-499): a major component a user added under a sub-assembly (no workbook row) is never retired, on QC
            // or RTG; only legacy catalogue positions (no sub-assembly) and stale workbook links are.
            // Repair-U2y step 3 (L2, D-521): a part with a pending request is not retired until the request is decided.
            var retired = old.Values.Where(p => (p.ComponentWorkbookRow.HasValue || p.ComponentSubAssemblyId is null)
                && !kept.Contains(p.Id) && p.State != PositionStates.Deactivated).ToList();
            foreach (var waiting in retired.Where(p => held.Contains(p.Id)).ToList())
            {
                retired.Remove(waiting);
                heldRows++;
                notes.Add($"Retirement waits: {waiting.DisplayName} (pending approval)");
            }
            // Repair-U2y step 3b (S2, D-526): the asset's other kept parts (app-owned, user-added, not in this workbook) only see a
            // Commissioned on change; read before any write below, the same in the preview and the confirm.
            if (commissionedAfter != asset.CommissionedOn)
                foreach (var part in old.Values.Where(p => p.State == PositionStates.Active && !counted.Contains(p.Id) && !held.Contains(p.Id) && !retired.Contains(p)))
                    CountRightCard(part, null, null, asset, counted, commissionedAfter, ref newlyShown, ref unticksEnded, ref unticksByDate);
            var remapped = qcScene is null ? 0
                : await BindModelPartsAsync(asset, modelParts, kept, old.Values.Select(p => p.Id).ToHashSet(), old.Values.ToDictionary(p => p.Id),
                    retired.Select(p => p.Id).ToHashSet());
            if (apply)
                foreach (var position in retired)
                {
                    position.State = PositionStates.Deactivated;
                    position.ConfirmedUtc ??= now;
                    if (rtg)
                    {
                        // Clear standalone fixture state even when the superseded position is retired.
                        var condition = current.GetValueOrDefault(position.Id);
                        if (await OwnAsync(position, condition, asset, null, refresh: false) == Owner.Workbook && condition is not null)
                        {
                            condition.Condition = null;
                            condition.ReplacedOn = null;
                            condition.ReplacedPartial = false;
                            condition.Brand = null;
                            condition.ModelOrPartNumber = null;
                            condition.SerialNumber = null;
                            condition.ItemDescription = null;
                            condition.Remarks = null;
                            condition.CurrentInstallationId = null;
                            condition.LastSource = sourceKind;
                            condition.LastJobId = null;
                            condition.LastReplacementLineId = null;
                            condition.UpdatedByProfileId = actor.By();
                            condition.UpdatedUtc = now;
                        }
                    }
                }
            var (commissioning, commissionedBefore, commissionedOn) = await CommissionAsync(asset, notes);
            heldHistoryEvents += heldEvents;
            report.Add(new QcPartImportEquipment(rows.Key, rows.Count(), existing, rows.Count() - existing, retired.Count, restored,
                refreshed, remapped, heldRows, BusinessDate.Text(commissionedOn), BusinessDate.Text(commissionedBefore), commissioning,
                notes.Count > 0 ? notes : null, newlyShown, unticksEnded, heldEvents, unticksByDate));
        }
        var changed = apply && (db.ChangeTracker.HasChanges() || voidedDemoEvents > 0);
        var result = new QcPartImportReport(source.FileName, source.Sha256, !apply ? "preview" : changed ? "imported" : "unchanged", report, missing, dated, preserved,
            source.Installations.Sum(g => g.Count()), newHistoryEvents, heldHistoryEvents);
        if (changed)
        {
            var batch = new ReferenceImportBatch { Id = Guid.CreateVersion7(), Kind = sourceKind, SourceName = source.FileName, SourceSha256 = source.Sha256,
                StartedUtc = now, CompletedUtc = clock.UtcNow, Outcome = "applied", ReportJson = Json.Serialize(result), RunBy = actor?.ProfileId.ToString() ?? "AdminCli" };
            db.ReferenceImportBatches.Add(batch);
            AuditLog.Add(db, actor, now, $"import.{type.ToLowerInvariant()}Parts", nameof(ReferenceImportBatch), batch.Id.ToString(), after: result);
            await db.SaveChangesAsync(ct);
        }
        return result;

        SparePartCondition NewCondition(PartPosition position) => new()
        {
            PartPositionId = position.Id, EquipmentId = position.EquipmentId, Revision = maxRevisions.GetValueOrDefault(position.Id),
        };

        // Workbook-owned position facts (D-506). Only the import writes them for a workbook part; the app's own life override, manual
        // next replacement date and corrected fitted date are separate fields that win at read time.
        static bool WorkbookFactsDiffer(PartPosition part, PartWorkbookRow row) =>
            part.ComponentQuantity != row.Quantity || part.ComponentSpecification != row.Specification || part.ComponentLifeMonths != row.Life
            || part.ComponentWorkbookDueOn != row.DueOn || part.ComponentWorkbookReplacedOn != row.ReplacedOn
            || part.ComponentWorkbookFittedOn != row.FittedOn || part.ComponentManualPage != row.ManualPage;

        static void SetWorkbookFacts(PartPosition part, PartWorkbookRow row)
        {
            part.ComponentQuantity = row.Quantity;
            part.ComponentSpecification = row.Specification;
            part.ComponentLifeMonths = row.Life;
            part.ComponentWorkbookDueOn = row.DueOn;
            part.ComponentWorkbookReplacedOn = row.ReplacedOn;
            part.ComponentWorkbookFittedOn = row.FittedOn;
            part.ComponentManualPage = row.ManualPage;
        }

        // Pairs each workbook History event of a row with its stored workbook history entry (part, Original / Replacement, date), in
        // revision order, so a repeat never adds a second entry. Read-only: the preview and the confirm use the same pairs.
        List<EventMatch> MatchEvents(Guid positionId, PartWorkbookRow row, IEnumerable<WorkbookInstallation> installations)
        {
            var used = new Dictionary<(bool, DateOnly), int>();
            var list = new List<EventMatch>();
            foreach (var installation in installations)
            {
                var key = (installation.Original, installation.FittedOn);
                var index = used.GetValueOrDefault(key);
                used[key] = index + 1;
                var entry = storedEvents.TryGetValue((positionId, installation.Original, installation.FittedOn), out var stored) ? stored.ElementAtOrDefault(index) : null;
                var snapshot = new SparePartCondition
                {
                    Condition = installation.Original ? "original" : "replaced",
                    ReplacedOn = installation.Original ? null : installation.FittedOn,
                    Brand = installation.Brand, SerialNumber = installation.SerialNumber, Remarks = installation.Remark,
                };
                list.Add(new EventMatch(installation, entry, installation.FittedOn.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), installation.Reference,
                    Json.Serialize(InstallationEngine.Snapshot(snapshot, row.Life, installation.Original ? installation.FittedOn : null))));
            }
            return list;
        }

        // The current register values a workbook-owned row takes (WorkbookValues); an app remark stays for WorkbookKeepRemark.
        CurrentValues Target(PartWorkbookRow row, IEnumerable<EventMatch> matches, Owner owner, SparePartCondition? condition)
        {
            var values = WorkbookValues(row, matches.Select(m => m.Installation), rtg);
            return owner == Owner.WorkbookKeepRemark ? values with { Remarks = condition?.Remarks } : values;
        }

        static bool Differs(SparePartCondition? condition, CurrentValues target) => condition is null
            || condition.Condition != target.Condition || condition.ReplacedOn != target.ReplacedOn || condition.Brand != target.Brand
            || condition.Remarks != target.Remarks || condition.SerialNumber != target.SerialNumber || condition.ReplacedPartial
            || condition.CurrentInstallationId is not null || condition.ItemDescription is not null || condition.ModelOrPartNumber is not null
            || condition.LastJobId is not null || condition.LastReplacementLineId is not null;

        // Repair-U2y step 2 (Repair-U2z N1, D-506): a matched workbook row gets the workbook facts again on every import, idempotently:
        // the position facts, the workbook history events (added when missing, enriched in place, never duplicated or deleted) and, for a
        // workbook-owned register row, the current condition, last replacement, brand, serial and remark. True when anything changes.
        async Task<bool> RefreshAsync(PartPosition part, PartWorkbookRow row, List<EventMatch> matches, Equipment asset)
        {
            var facts = WorkbookFactsDiffer(part, row);
            var condition = current.GetValueOrDefault(part.Id);
            var owner = Classify(part, condition, asset, refresh: true);
            var changes = facts || matches.Any(m => m.Changed) || owner != Owner.App && Differs(condition, Target(row, matches, owner, condition))
                || owner == Owner.App && condition is null;
            if (!apply) return changes;
            owner = await OwnAsync(part, condition, asset, row);
            if (facts) SetWorkbookFacts(part, row);
            ApplyWorkbookCondition(part, row, matches, owner);
            return changes;
        }

        // Repair-U2z2 (D-501): a restore is audited per position. When the major spare part flag comes back, the register also
        // gets a designation history row and revision, as an Admin designation would write.
        void Restore(PartPosition part, string name, Equipment asset, PartWorkbookRow row)
        {
            var before = new { part.State, part.IsMajorSparePart, part.DisplayName };
            var designated = !part.IsMajorSparePart;
            part.State = PositionStates.Active;
            part.ConfirmedUtc ??= now;
            part.IsMajorSparePart = true;
            part.DisplayName = name;
            var reason = $"{RestoreReasonPrefix} ({type} row {row.Row})";
            AuditLog.Add(db, actor, now, "position.restore", "PartPosition", part.Id.ToString(), asset.Id, reason: reason,
                before: before, after: new { part.State, part.IsMajorSparePart, part.DisplayName });
            if (!designated || current.GetValueOrDefault(part.Id) is not { } register) return;
            register.Revision++;
            register.UpdatedUtc = now;
            register.UpdatedByProfileId = actor.By();
            db.SparePartConditionHistory.Add(new SparePartConditionHistory
            {
                Id = Guid.CreateVersion7(), PartPositionId = part.Id, EquipmentId = part.EquipmentId, Revision = register.Revision, Source = "designation",
                BeforeJson = Json.Serialize(new { IsMajorSparePart = false, part.SparePartTypeId, part.ExpectedLifeMonthsOverride }),
                AfterJson = Json.Serialize(new { IsMajorSparePart = true, part.SparePartTypeId, part.ExpectedLifeMonthsOverride }),
                Reason = reason, ActorProfileId = actor.By(), OccurredUtc = now,
            });
        }

        // Repair-U2y step 2 (D-507): QC01-QC12 2013-02-01, QC13-QC14 2019-02-01 (D-487 as amended), once per asset. The audit entry
        // `equipment.commission` is the marker: after it, an Admin edit of Commissioned on wins and no import changes it again.
        // Repair-U2y step 3: RTG01-RTG40 2013-02-01, RTG41-RTG46 2019-02-01 the same way (D-523); the result carries the current date
        // and says set / unchanged (L1, D-524); a change waits while pending requests depend on the date (L2, D-521).
        async Task<(string? Status, DateOnly? Before, DateOnly? Date)> CommissionAsync(Equipment asset, List<string> notes)
        {
            if (CommissionedOnRule(type, asset.NormalizedCode) is not { } date || commissioned.Contains(asset.Id)) return (null, null, null);
            var change = asset.CommissionedOn != date;
            if (change && CommissioningHold(asset) is { } reason)
            {
                notes.Add(reason);
                return ("held", asset.CommissionedOn, date);
            }
            if (apply)
            {
                if (change) await db.Equipment.Where(e => e.Id == asset.Id).ExecuteUpdateAsync(s => s.SetProperty(e => e.CommissionedOn, date), ct);
                AuditLog.Add(db, actor, now, CommissionAction, nameof(Equipment), asset.Id.ToString(), asset.Id,
                    reason: $"{type} commissioning date ({(rtg ? "D-487, D-523" : "D-487 as amended")}), set once by the {type} workbook import{(change ? "" : "; already recorded")}",
                    before: new { commissionedOn = BusinessDate.Text(asset.CommissionedOn) }, after: new { commissionedOn = BusinessDate.Text(date) });
            }
            return (change ? "set" : "unchanged", asset.CommissionedOn, date);
        }

        // Repair-U2y step 3 (L2, D-521): why the commissioning step of an asset waits, else null. A pending request on a part whose
        // prediction is Commissioned on + life (a next-replacement request is versioned on that date) or a pending Retire / Reactivate
        // request of the asset (versioned on the asset row) would go stale if the date changed now.
        string? CommissioningHold(Equipment asset)
        {
            if (assetRequests[asset.Id].FirstOrDefault() is { } operation) return $"Commissioned on waits: pending {operation} request for {asset.Code}";
            var parts = positions[asset.Id].Where(p => held.Contains(p.Id) && SparePartRegister.PredictionUsesCommissioning(p, current.GetValueOrDefault(p.Id)))
                .Select(p => p.DisplayName).Order(StringComparer.Ordinal).ToList();
            return parts.Count == 0 ? null
                : $"Commissioned on waits: {parts.Count} pending request{(parts.Count == 1 ? "" : "s")} on {(parts.Count == 1 ? "a part" : "parts")} predicted from it ({string.Join(", ", parts.Take(3))}{(parts.Count > 3 ? ", ..." : "")})";
        }

        // Repair-U2y step 3 (N2, D-525), read-only: a part that this import gives its first condition newly appears on the right card by
        // default (D-472) when it is hidden now: no choice and no date, or an untick made while Not recorded (which ends with the first
        // recorded condition). Counted for matched rows that are not held, with the confirm's owner rule.
        // Repair-U2y step 3b (S2, D-526): a recorded part a user had unticked shows again when the import changes its predicted date
        // (refreshed workbook facts, the workbook condition or Commissioned on): the register's prediction and D-472 rule before and
        // after. Without a workbook row (row null) only Commissioned on changes.
        void CountRightCard(PartPosition part, PartWorkbookRow? row, List<EventMatch>? matches, Equipment asset, HashSet<Guid> counted,
            DateOnly? commissionedAfter, ref int shown, ref int unticked, ref int byDate)
        {
            counted.Add(part.Id);
            var condition = current.GetValueOrDefault(part.Id);
            var choice = choices.GetValueOrDefault(part.Id);
            if (condition?.Condition is not null)
            {
                if (choice is null || choice.Shown) return;
                if (SparePartRegister.RightCardShown(part, condition, asset.CommissionedOn, Life(part), choice, today, dueSoonDays)) return;
                var (afterPart, afterRow) = (part, condition);
                if (row is not null)
                {
                    afterPart = new PartPosition
                    {
                        Id = part.Id, SparePartTypeId = part.SparePartTypeId, ExpectedLifeMonthsOverride = part.ExpectedLifeMonthsOverride,
                        ComponentWorkbookRow = row.Row, ComponentLifeMonths = row.Life, ComponentWorkbookDueOn = row.DueOn,
                        ComponentWorkbookReplacedOn = row.ReplacedOn, ComponentWorkbookFittedOn = row.FittedOn,
                    };
                    var rowOwner = Classify(part, condition, asset, refresh: true);
                    if (rowOwner != Owner.App && Target(row, matches!, rowOwner, condition) is var target && Differs(condition, target))
                        afterRow = new SparePartCondition
                        {
                            Condition = target.Condition, ReplacedOn = target.ReplacedOn, CorrectedItemOn = condition.CorrectedItemOn,
                            ManualNextReplacementOn = condition.ManualNextReplacementOn,
                        };
                }
                if (SparePartRegister.RightCardShown(afterPart, afterRow, commissionedAfter, Life(afterPart), choice, today, dueSoonDays)) byDate++;
                return;
            }
            if (row is null) return;
            var owner = Classify(part, condition, asset, refresh: true);
            if (owner == Owner.App || Target(row, matches!, owner, condition).Condition is null) return;
            var manual = condition?.ManualNextReplacementOn;
            if (SparePartRegister.ShownInRightCard(null, SparePartRegister.Flag(manual, today, dueSoonDays), manual, choice)) return;
            if (choice is not null && !choice.HiddenWhileNotRecorded) return;
            shown++;
            if (choice is not null) unticked++;
        }

        decimal? Life(PartPosition part) => InstallationEngine.EffectiveLife(part, part.SparePartTypeId is { } t ? spareTypes.GetValueOrDefault(t) : null);

        // Repair-U2z2 (D-503): a QC workbook row whose approved mapping names a model part (QC "Short rail - left side" ->
        // trolley.rail.short-rail.left) is bound to that mesh. The row's entry and the mesh's entry swap positions, so the mesh's
        // earlier owner (never another workbook part) takes the row's previous node, keeping IDs, history and every other binding.
        // When the mesh is unbound the row's entry moves onto it. Both nodes share one sub mechanism (B4). A bound row is skipped.
        // Repair-U2y step 2: the preview runs the same decisions without writing and returns the count (R1, D-508); a mesh whose
        // position stays in use after this import (not retired, not retired by this import) is never taken (R2, D-509).
        async Task<int> BindModelPartsAsync(Equipment asset, List<(PartPosition Part, string Node, int Row)> parts, HashSet<Guid> keptIds, HashSet<Guid> storedIds,
            Dictionary<Guid, PartPosition> byId, HashSet<Guid> retiring)
        {
            var entries = qcScene![asset.Id].ToList();
            var count = 0;
            foreach (var (part, node, row) in parts)
            {
                var target = entries.FirstOrDefault(x => x.entry.NodeKey == node);
                var own = entries.FirstOrDefault(x => x.entry.PartPositionId == part.Id);
                var owner = target?.entry.PartPositionId;
                var ownNode = own?.entry.NodeKey;
                var nodes = own is null || target?.entry.PartPositionId == part.Id ? [] : await db.SceneNodes.AsNoTracking()
                    .Where(n => n.SceneModelVersionId == own.SceneModelVersionId && (n.NodeKey == node || n.NodeKey == ownNode))
                    .Select(n => new { n.NodeKey, n.Kind, n.SubCode }).ToListAsync(ct);
                var to = nodes.SingleOrDefault(n => n.NodeKey == node);
                var from = nodes.SingleOrDefault(n => n.NodeKey == ownNode);
                var skip = RemapSkipReason(new RemapFacts(
                    StoredPosition: storedIds.Contains(part.Id), HasOwnEntry: own is not null, AlreadyBound: owner == part.Id,
                    TargetEntry: target is not null, TargetHasPosition: owner is not null,
                    OwnerClaimedByRow: owner is { } claimed && keptIds.Contains(claimed),
                    OwnerKeepsMesh: owner is { } holder && !(byId.TryGetValue(holder, out var previous)
                        && (previous.State == PositionStates.Deactivated || retiring.Contains(holder))),
                    PositionNodes: to is not null && from is not null && to.Kind == SceneNodeKinds.Position && from.Kind == SceneNodeKinds.Position,
                    SameSubMechanism: to is not null && from is not null && to.SubCode == from.SubCode));
                if (skip is not null) continue;
                count++;
                var reason = $"{type} workbook row {row} binds to its approved model part {node}";
                var (ownId, partId) = (own!.entry.Id, part.Id);
                if (apply)
                {
                    if (target is not null)
                    {
                        // One statement, so the unique (binding, position) index never sees the half-swapped state.
                        var targetId = target.entry.Id;
                        await db.SceneBindingEntries.Where(x => x.Id == targetId || x.Id == ownId).ExecuteUpdateAsync(s => s
                            .SetProperty(x => x.PartPositionId, x => x.Id == targetId ? (Guid?)partId : owner)
                            .SetProperty(x => x.Source, BindingSources.AdminMapping)
                            .SetProperty(x => x.Note, reason), ct);
                    }
                    else
                        await db.SceneBindingEntries.Where(x => x.Id == ownId).ExecuteUpdateAsync(s => s
                            .SetProperty(x => x.NodeKey, node).SetProperty(x => x.Source, BindingSources.AdminMapping).SetProperty(x => x.Note, reason), ct);
                    AuditLog.Add(db, actor, now, "scene.binding.remap", "PartPosition", partId.ToString(), asset.Id, reason: reason,
                        before: new { node = ownNode, meshOwner = owner }, after: new { node, previousNodeOwner = owner });
                }
                // The in-memory entries follow the change (the preview's are untracked copies), so later rows see it.
                if (target is not null)
                {
                    target.entry.PartPositionId = partId;
                    own.entry.PartPositionId = owner;
                }
                else own.entry.NodeKey = node;
            }
            return count;
        }

        void ApplyWorkbookCondition(PartPosition position, PartWorkbookRow row, List<EventMatch> matches, Owner owner)
        {
            var condition = current.GetValueOrDefault(position.Id);
            var created = condition is null;
            if (condition is null)
            {
                condition = NewCondition(position);
                db.SparePartConditions.Add(condition);
                current[position.Id] = condition;
            }
            foreach (var match in matches)
            {
                var entry = match.Entry;
                if (entry is null)
                {
                    entry = new SparePartConditionHistory
                    {
                        Id = Guid.CreateVersion7(), EquipmentId = position.EquipmentId, PartPositionId = position.Id,
                        Revision = ++condition.Revision, Source = sourceKind, ActorProfileId = actor.By(),
                    };
                    db.SparePartConditionHistory.Add(entry);
                }
                // Enrich the old workbook-owned entry in place, keeping its ID, revision and actor (an equal value is no change).
                entry.OccurredUtc = match.Occurred;
                entry.Reason = match.Reason;
                entry.AfterJson = match.After;
            }
            if (owner == Owner.App) return;
            var target = Target(row, matches, owner, condition);
            if (!created && !Differs(condition, target)) return;
            condition.Condition = target.Condition;
            condition.ReplacedOn = target.ReplacedOn;
            condition.Brand = target.Brand;
            condition.Remarks = target.Remarks;
            condition.SerialNumber = target.SerialNumber;
            condition.UpdatedUtc = now;
            condition.UpdatedByProfileId = actor.By();
            condition.LastSource = sourceKind;
            condition.LastJobId = null;
            condition.LastReplacementLineId = null;
            condition.CurrentInstallationId = null;
            condition.ItemDescription = null;
            condition.ModelOrPartNumber = null;
            condition.ReplacedPartial = false;
        }

        void LinkRtgPosition(PartPosition position, string? key, Dictionary<string, PartPosition> old)
        {
            if (!rtg) return;
            if (!sceneEntries.TryGetValue(position.Id, out var binding) && key is not null
                && old.TryGetValue(key, out var legacy) && legacy.ComponentWorkbookRow is null
                && sceneEntries.TryGetValue(legacy.Id, out var legacyBinding) && legacyBinding.NodeKey == key)
            {
                // An earlier import assigned a different ID. Keep both records and their
                // history and attach the existing scene entry to the live workbook record.
                sceneEntries.Remove(legacy.Id);
                legacyBinding.PartPositionId = position.Id;
                legacyBinding.Source = BindingSources.AdminMapping;
                sceneEntries.Add(position.Id, legacyBinding);
                binding = legacyBinding;
            }
            if (binding?.NodeKey is { } node) position.ComponentAnchorKey = node;
        }

        bool DemoActor(Equipment asset, Guid? profileId) => asset.DataOrigin == DataOrigins.DevelopmentFixture && profileId is { } id && demoProfiles.Contains(id);

        (List<SparePartConditionHistory> Entries, List<InstallationEvent> Physical, bool KeptPhysical) AppRecords(PartPosition part, Equipment asset)
        {
            var entries = history[part.Id].Where(h => h.JobId is not null || h.ReplacementLineId is not null || !DemoActor(asset, h.ActorProfileId))
                .OrderBy(h => h.Revision).ToList();
            var physical = events[part.Id].ToList();
            return (entries, physical, physical.Any(e => e.ReplacementLineId is not null || !DemoActor(asset, e.RecordedByProfileId)));
        }

        // Repair-U2y step 2 (D-506), read-only: who owns the current register fields. Demo-actor records on development fixtures do not
        // count (as before). With refresh, a part whose only app entries are a schedule change, a remark or a designation stays
        // workbook-owned (an app remark is kept); a retired RTG position keeps the earlier rule (any app entry preserves it).
        Owner Classify(PartPosition part, SparePartCondition? condition, Equipment asset, bool refresh)
        {
            var (entries, physical, keptPhysical) = AppRecords(part, asset);
            if (!keptPhysical && entries.Count == 0)
                return condition is null || condition.LastSource == sourceKind || DemoActor(asset, condition.UpdatedByProfileId)
                    || (condition.Revision == 0 && condition.Condition is null && condition.Brand is null && condition.Remarks is null) ? Owner.Workbook : Owner.App;
            // Repair-U2ab F1 (D-514): a part whose app installations were all voided (only void / correction history left) is
            // workbook-owned again, so the import refreshes it.
            if (refresh && physical.Count == 0 && entries.All(h => NonRecordSources.Contains(h.Source) || VoidHistory(h)))
                return entries.Any(h => h.Source == "registerRemarks") ? Owner.WorkbookKeepRemark : Owner.Workbook;
            return Owner.App;
        }

        // Classify with the import's side effects (apply only): fixture-only demo installations are voided as before, and an app-owned
        // part with a kept installation gets its job history and is rebuilt from its installations when an earlier import overwrote it.
        async Task<Owner> OwnAsync(PartPosition part, SparePartCondition? condition, Equipment asset, PartWorkbookRow? sourceRow, bool refresh = true)
        {
            var owner = Classify(part, condition, asset, refresh);
            var (entries, physical, keptPhysical) = AppRecords(part, asset);
            if (!keptPhysical && entries.Count == 0)
            {
                // Old fixture seeds recorded standalone demo installations before the workbook existed.
                // Clear only fixture-only chains. A retained job may refer to a demo item it removed.
                foreach (var demoEvent in physical.AsEnumerable().Reverse())
                    await engine.VoidAsync(demoEvent, false, null, actor ?? Actors.System(sourceKind), now, $"Superseded {type} spare fixture", ct);
                voidedDemoEvents += physical.Count;
            }
            if (owner == Owner.Workbook) return owner;
            preserved++;
            if (owner != Owner.App || !keptPhysical) return owner;
            var wasWorkbook = condition?.LastSource == sourceKind;
            var rebuild = condition is null || wasWorkbook
                || condition.LastSource == "designation" && condition.CurrentInstallationId is null;
            if (condition is null)
            {
                condition = NewCondition(part);
                db.SparePartConditions.Add(condition);
                current[part.Id] = condition;
            }

            var before = wasWorkbook ? InstallationEngine.Snapshot(condition, sourceRow?.Life) : null;
            var previousRevision = condition.Revision;
            foreach (var evt in physical.Where(e => e.ReplacementLineId is not null && !entries.Any(h => h.InstallationEventId == e.Id || h.ReplacementLineId == e.ReplacementLineId)))
            {
                var line = await db.ReplacementLines.AsNoTracking().SingleAsync(l => l.Id == evt.ReplacementLineId, ct);
                var item = await db.Installations.AsNoTracking().SingleAsync(i => i.Id == evt.InstalledInstallationId, ct);
                var snapshot = new SparePartCondition { Condition = "replaced", ReplacedOn = evt.BusinessDate,
                    ReplacedPartial = line.Mode == InstallationEngine.Partial, CurrentInstallationId = item.Id, Brand = item.Manufacturer,
                    ItemDescription = item.ItemDescription, ModelOrPartNumber = item.ModelOrPartNumber, SerialNumber = item.SerialNumber, Remarks = line.ConditionRemarks };
                var entry = new SparePartConditionHistory { Id = Guid.CreateVersion7(), PartPositionId = part.Id, EquipmentId = part.EquipmentId,
                    Revision = ++condition.Revision, Source = "jobCompletion", JobId = line.JobId, ReplacementLineId = line.Id, InstallationEventId = evt.Id,
                    OccurredUtc = evt.RecordedUtc, ActorProfileId = evt.RecordedByProfileId,
                    AfterJson = Json.Serialize(InstallationEngine.Snapshot(snapshot, sourceRow?.Life)) };
                db.SparePartConditionHistory.Add(entry);
                entries.Add(entry);
            }

            if (rebuild)
            {
                await engine.DeriveAsync(condition, part, ct);
                var latest = entries.LastOrDefault();
                condition.LastSource = latest?.Source ?? "installationImport";
                condition.LastJobId = entries.LastOrDefault(h => h.JobId.HasValue)?.JobId;
                condition.LastReplacementLineId = entries.LastOrDefault(h => h.ReplacementLineId.HasValue)?.ReplacementLineId;
                condition.UpdatedByProfileId = latest?.ActorProfileId ?? physical[^1].RecordedByProfileId;
                condition.UpdatedUtc = latest?.OccurredUtc ?? physical[^1].RecordedUtc;
                using var snapshot = latest?.AfterJson is { } json ? JsonDocument.Parse(json) : null;
                condition.Remarks = snapshot?.RootElement.TryGetProperty("remarks", out var remarks) == true ? remarks.GetString() : null;
                if (wasWorkbook && condition.Revision == previousRevision)
                    await engine.AppendHistoryAsync(condition, part, $"{sourceKind}Repair", before, actor ?? Actors.System(sourceKind), now,
                        latest?.JobId, latest?.ReplacementLineId, latest?.InstallationEventId, null, "Restored the retained installation after workbook import.", ct);
            }
            return Owner.App;
        }
    }

    internal static PartPosition NewPosition(Guid asset, (Guid Main, Guid Sub) chain, string name, decimal? quantity, DateTime now, Guid? actor) => new()
    {
        Id = Guid.CreateVersion7(), EquipmentId = asset, MainInstanceId = chain.Main, SubInstanceId = chain.Sub,
        SemanticKey = $"major-component.{Guid.CreateVersion7():N}", DisplayName = ComponentHierarchy.Clean(name), State = PositionStates.Active,
        ConfirmedUtc = now, ConfirmedByProfileId = actor, CreatedUtc = now, CreatedByProfileId = actor, IsMajorSparePart = true,
        PositionKind = quantity is null or 1 ? PositionKinds.Serialized : PositionKinds.QuantityLot, NominalQuantity = quantity,
    };
}
