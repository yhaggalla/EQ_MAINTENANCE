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
public sealed record QcPartImportEquipment(string Code, int SourceRows, int Existing, int New, int Retired, int Restored = 0);
public sealed record QcPartImportReport(string Source, string SourceSha256, string Outcome, IReadOnlyList<QcPartImportEquipment> Equipment,
    IReadOnlyList<string> MissingEquipment, int DatedRows, int PreservedCurrentRecords, int HistoryEvents, int NewHistoryEvents);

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
        var current = apply ? await db.SparePartConditions.Where(c => equipmentIds.Contains(c.EquipmentId)).ToDictionaryAsync(c => c.PartPositionId, ct) : [];
        var demoProfiles = apply ? await DemoProfileIdsAsync(db, ct) : [];
        var rtg = type == "RTG";
        var maxRevisions = apply ? await db.SparePartConditionHistory.AsNoTracking()
            .Where(h => equipmentIds.Contains(h.EquipmentId) && !db.SparePartConditions.Any(c => c.PartPositionId == h.PartPositionId))
            .GroupBy(h => h.PartPositionId).ToDictionaryAsync(g => g.Key, g => g.Max(h => h.Revision), ct) : [];
        // Repair-U2z2 (D-501): the designation row an import writes when it restores a workbook part carries no condition, so it
        // never turns the part into a preserved (user-owned) record.
        var history = (apply ? await db.SparePartConditionHistory.AsNoTracking()
            .Where(h => equipmentIds.Contains(h.EquipmentId) && h.Source != sourceKind
                && !(h.Source == "designation" && h.Reason != null && h.Reason.StartsWith(RestoreReasonPrefix))).ToListAsync(ct) : [])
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
            .ToDictionary(g => g.Key, g => new Queue<SparePartConditionHistory>(g.OrderBy(h => h.Revision)));
        var newHistoryEvents = 0;
        var sceneEntries = rtg && apply ? (await (from binding in db.EquipmentSceneBindings
            join entry in db.SceneBindingEntries on binding.Id equals entry.BindingId
            where equipmentIds.Contains(binding.EquipmentId) && binding.Status == BindingStatuses.Active
                && entry.PartPositionId != null
            select entry).ToListAsync(ct)).ToDictionary(e => e.PartPositionId!.Value) : [];
        // Repair-U2z2 (D-503): the QC import binds a workbook row with an approved model part to that mesh. Read untracked and
        // changed with single-statement updates, so a swap never trips the one-node / one-position unique indexes midway.
        var qcScene = !rtg && apply ? (await (from binding in db.EquipmentSceneBindings.AsNoTracking()
            join entry in db.SceneBindingEntries.AsNoTracking() on binding.Id equals entry.BindingId
            where equipmentIds.Contains(binding.EquipmentId) && binding.Status == BindingStatuses.Active && entry.NodeKey != null
            select new { entry, binding.SceneModelVersionId }).ToListAsync(ct)).ToLookup(x => x.entry.EquipmentId) : null;
        var events = (apply ? await db.InstallationEvents.Where(e => equipmentIds.Contains(e.EquipmentId) && e.VoidedUtc == null)
            .OrderBy(e => e.Sequence).ToListAsync(ct) : []).ToLookup(e => e.PartPositionId);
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
                    var missingEvents = installations.Count(i => !storedEvents.ContainsKey((importedPosition.Id, i.Original, i.FittedOn)));
                    newHistoryEvents += missingEvents;
                    if (!rtg && Mappings.Value.GetValueOrDefault(row.Path)?.ModelKey is { } linkedModel) modelParts.Add((importedPosition, linkedModel, row.Row));
                    // Repair-U2z (D-496): a workbook row is always an active major spare part with its workbook name, even when an
                    // earlier step retired, undesignated or renamed its position. The ID, history, condition and bindings stay.
                    var name = ComponentHierarchy.Clean(row.Component);
                    if (importedPosition.State != PositionStates.Active || !importedPosition.IsMajorSparePart || importedPosition.DisplayName != name)
                    {
                        restored++;
                        if (apply) Restore(importedPosition, name, asset, row);
                    }
                    if (!apply) continue;
                    LinkRtgPosition(importedPosition, rtgKey, old);
                    var condition = current.GetValueOrDefault(importedPosition.Id);
                    var preserve = (events.Contains(importedPosition.Id) || history.Contains(importedPosition.Id)
                        || condition is { LastSource: not "qcWorkbook" and not "rtgWorkbook" })
                        && await PreserveAsync(importedPosition, condition, asset, row);
                    // Reconcile the earlier single-date QC import without reapplying later hierarchy edits.
                    if (!rtg && (missingEvents > 0 || installations.Any(i => storedEvents[(importedPosition.Id, i.Original, i.FittedOn)].Any(h => h.Reason is null))))
                    {
                        importedPosition.ComponentWorkbookDueOn = row.DueOn;
                        importedPosition.ComponentWorkbookReplacedOn = row.ReplacedOn;
                        ApplyWorkbookCondition(importedPosition, row, installations, preserve);
                    }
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
                if (position is not null) existing++;
                newHistoryEvents += installations.Count();
                if (!apply) continue;
                if (position is null)
                {
                    var code = mapping?.Code ?? sub.LegacySubCode ?? "171";
                    if (!chains.TryGetValue(code, out var chain)) chains[code] = chain = await hierarchy.EnsureLegacyChainAsync(asset, code, now, actor.By(), ct);
                    position = NewPosition(asset.Id, chain, row.Component, row.Quantity, now, actor.By());
                    position.SemanticKey = mapping?.Key is { } approvedKey && !old.ContainsKey(approvedKey) ? approvedKey : position.SemanticKey;
                    db.PartPositions.Add(position);
                    kept.Add(position.Id);
                }
                position.ComponentSubAssemblyId = sub.Id;
                position.ComponentIdentity = identity;
                position.ComponentQuantity = row.Quantity;
                position.ComponentSpecification = row.Specification;
                position.ComponentLifeMonths = row.Life;
                position.ComponentWorkbookDueOn = row.DueOn;
                position.ComponentWorkbookReplacedOn = row.ReplacedOn;
                position.ComponentWorkbookRow = row.Row;
                position.ComponentWorkbookFittedOn = row.FittedOn;
                position.ComponentManualPage = row.ManualPage;
                if (rtg) LinkRtgPosition(position, rtgKey, old);
                else position.ComponentAnchorKey = mapping?.AnchorKey;
                if (mapping?.ModelKey is { } modelNode) modelParts.Add((position, modelNode, row.Row));
                position.DisplayName = ComponentHierarchy.Clean(row.Component);
                position.State = PositionStates.Active;
                position.ConfirmedUtc ??= now;
                position.IsMajorSparePart = true;
                var preserveCurrent = await PreserveAsync(position, current.GetValueOrDefault(position.Id), asset, row);
                ApplyWorkbookCondition(position, row, installations, preserveCurrent);
            }
            // A stale workbook link (a row number no row claimed this run) retires too, so the register never lists a row twice.
            // Repair-U2z2 (D-499): a major component a user added under a sub-assembly (no workbook row) is never retired, on QC
            // or RTG; only legacy catalogue positions (no sub-assembly) and stale workbook links are.
            var retired = old.Values.Where(p => (p.ComponentWorkbookRow.HasValue || p.ComponentSubAssemblyId is null)
                && !kept.Contains(p.Id) && p.State != PositionStates.Deactivated).ToList();
            if (apply && qcScene is not null) await BindModelPartsAsync(asset, modelParts, kept, old.Values.Select(p => p.Id).ToHashSet());
            if (apply)
                foreach (var position in retired)
                {
                    position.State = PositionStates.Deactivated;
                    position.ConfirmedUtc ??= now;
                    if (rtg)
                    {
                        // Clear standalone fixture state even when the superseded position is retired.
                        var condition = current.GetValueOrDefault(position.Id);
                        if (!await PreserveAsync(position, condition, asset, null) && condition is not null)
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
            report.Add(new QcPartImportEquipment(rows.Key, rows.Count(), existing, rows.Count() - existing, retired.Count, restored));
        }
        var changed = apply && (db.ChangeTracker.HasChanges() || voidedDemoEvents > 0);
        var result = new QcPartImportReport(source.FileName, source.Sha256, !apply ? "preview" : changed ? "imported" : "unchanged", report, missing, dated, preserved, source.Installations.Sum(g => g.Count()), newHistoryEvents);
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

        // Repair-U2z2 (D-503): a QC workbook row whose approved mapping names a model part (QC "Short rail - left side" ->
        // trolley.rail.short-rail.left) is bound to that mesh. The row's entry and the mesh's entry swap positions, so the mesh's
        // earlier owner (never another workbook part) takes the row's previous node, keeping IDs, history and every other binding.
        // When the mesh is unbound the row's entry moves onto it. Both nodes share one sub mechanism (B4). A bound row is skipped.
        async Task BindModelPartsAsync(Equipment asset, List<(PartPosition Part, string Node, int Row)> parts, HashSet<Guid> keptIds, HashSet<Guid> storedIds)
        {
            var entries = qcScene![asset.Id].ToList();
            foreach (var (part, node, row) in parts)
            {
                var target = entries.FirstOrDefault(x => x.entry.NodeKey == node);
                var own = entries.FirstOrDefault(x => x.entry.PartPositionId == part.Id);
                if (target?.entry.PartPositionId == part.Id || own is null || !storedIds.Contains(part.Id)) continue;
                var owner = target?.entry.PartPositionId;
                if (target is not null && (owner is null || keptIds.Contains(owner.Value))) continue;
                var ownNode = own.entry.NodeKey!;
                var nodes = await db.SceneNodes.AsNoTracking()
                    .Where(n => n.SceneModelVersionId == own.SceneModelVersionId && (n.NodeKey == node || n.NodeKey == ownNode))
                    .Select(n => new { n.NodeKey, n.Kind, n.SubCode }).ToListAsync(ct);
                var to = nodes.SingleOrDefault(n => n.NodeKey == node);
                var from = nodes.SingleOrDefault(n => n.NodeKey == ownNode);
                if (to is null || from is null || to.Kind != SceneNodeKinds.Position || to.SubCode != from.SubCode) continue;
                var reason = $"{type} workbook row {row} binds to its approved model part {node}";
                var (ownId, partId) = (own.entry.Id, part.Id);
                if (target is not null)
                {
                    // One statement, so the unique (binding, position) index never sees the half-swapped state.
                    var targetId = target.entry.Id;
                    await db.SceneBindingEntries.Where(x => x.Id == targetId || x.Id == ownId).ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.PartPositionId, x => x.Id == targetId ? (Guid?)partId : owner)
                        .SetProperty(x => x.Source, BindingSources.AdminMapping)
                        .SetProperty(x => x.Note, reason), ct);
                    target.entry.PartPositionId = partId;
                    own.entry.PartPositionId = owner;
                }
                else
                {
                    await db.SceneBindingEntries.Where(x => x.Id == ownId).ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.NodeKey, node).SetProperty(x => x.Source, BindingSources.AdminMapping).SetProperty(x => x.Note, reason), ct);
                    own.entry.NodeKey = node;
                }
                AuditLog.Add(db, actor, now, "scene.binding.remap", "PartPosition", partId.ToString(), asset.Id, reason: reason,
                    before: new { node = ownNode, meshOwner = owner }, after: new { node, previousNodeOwner = owner });
            }
        }

        void ApplyWorkbookCondition(PartPosition position, PartWorkbookRow row, IEnumerable<WorkbookInstallation> installations, bool preserve)
        {
            var condition = current.GetValueOrDefault(position.Id);
            if (condition is null)
            {
                condition = NewCondition(position);
                db.SparePartConditions.Add(condition);
            }
            foreach (var installation in installations)
            {
                var snapshot = new SparePartCondition
                {
                    Condition = installation.Original ? "original" : "replaced",
                    ReplacedOn = installation.Original ? null : installation.FittedOn,
                    Brand = installation.Brand, SerialNumber = installation.SerialNumber, Remarks = installation.Remark,
                };
                if (!storedEvents.TryGetValue((position.Id, installation.Original, installation.FittedOn), out var stored) || !stored.TryDequeue(out var entry))
                {
                    entry = new SparePartConditionHistory
                    {
                        Id = Guid.CreateVersion7(), EquipmentId = position.EquipmentId, PartPositionId = position.Id,
                        Revision = ++condition.Revision, Source = sourceKind, ActorProfileId = actor.By(),
                    };
                    db.SparePartConditionHistory.Add(entry);
                }
                // Enrich the old workbook-owned entry in place, keeping its ID, revision and actor.
                entry.OccurredUtc = installation.FittedOn.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
                entry.Reason = installation.Reference;
                entry.AfterJson = Json.Serialize(InstallationEngine.Snapshot(snapshot, row.Life, installation.Original ? installation.FittedOn : null));
            }
            if (preserve) return;
            condition.Condition = row.ReplacedOn.HasValue ? "replaced" : row.FittedOn.HasValue ? "original" : null;
            condition.ReplacedOn = row.ReplacedOn;
            // Repair-U2u review M1: the main sheet's "Current Component Brand" (and Remark) is the current value; the latest
            // event only fills a blank. 206 QC parts have a latest event without a brand.
            var latest = rtg ? null : installations.LastOrDefault();
            condition.Brand = row.Brand ?? latest?.Brand;
            condition.Remarks = row.Remark ?? latest?.Remark;
            condition.UpdatedUtc = now;
            condition.UpdatedByProfileId = actor.By();
            condition.LastSource = sourceKind;
            condition.LastJobId = null;
            condition.LastReplacementLineId = null;
            condition.CurrentInstallationId = null;
            condition.ItemDescription = null;
            condition.ModelOrPartNumber = null;
            condition.SerialNumber = row.SerialNumber;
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

        async Task<bool> PreserveAsync(PartPosition part, SparePartCondition? condition, Equipment asset, PartWorkbookRow? sourceRow)
        {
            var fixture = asset.DataOrigin == DataOrigins.DevelopmentFixture;
            bool DemoActor(Guid? profileId) => fixture && profileId is { } id && demoProfiles.Contains(id);
            var entries = history[part.Id].Where(h => h.JobId is not null || h.ReplacementLineId is not null || !DemoActor(h.ActorProfileId))
                .OrderBy(h => h.Revision).ToList();
            var physical = events[part.Id].ToList();
            var keptPhysical = physical.Any(e => e.ReplacementLineId is not null || !DemoActor(e.RecordedByProfileId));
            if (!keptPhysical && entries.Count == 0)
            {
                // Old fixture seeds recorded standalone demo installations before the workbook existed.
                // Clear only fixture-only chains. A retained job may refer to a demo item it removed.
                foreach (var demoEvent in physical.AsEnumerable().Reverse())
                    await engine.VoidAsync(demoEvent, false, null, actor ?? Actors.System(sourceKind), now, $"Superseded {type} spare fixture", ct);
                voidedDemoEvents += physical.Count;
                if (condition is null || condition.LastSource == sourceKind || DemoActor(condition.UpdatedByProfileId)
                    || (condition.Revision == 0 && condition.Condition is null && condition.Brand is null && condition.Remarks is null))
                    return false;
            }

            preserved++;
            if (!keptPhysical) return true;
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
            return true;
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
