using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>
/// Major spare-part condition register (APPROVED_REQUIREMENTS s5B, DATA_CONTRACT s16, API_CONTRACT s4.17-s4.18). Each equipment
/// has its own register over its own positions. Direct updates by EQ Team/Admin append history; predictions are computed at read
/// (D-108): replaced date or commissioning date plus expected life, none when the base date or the life is unknown.
/// </summary>
public sealed class SparePartRegister(EqDbContext db, IClock clock, InstallationEngine engine)
{
    public sealed record RowView(Guid PositionId, Guid EquipmentId, string? Flag, string? Condition, object View, bool Available, bool Shown = true, DateOnly? Predicted = null);
    private const int UnfilteredLimit = 1000;
    private const decimal DaysPerMonth = 365.25m / 12;

    public DateOnly Today => BusinessDate.Today(clock);

    private async Task<int> DueSoonDaysAsync(CancellationToken ct) =>
        await db.EqSettings.AsNoTracking().Where(s => s.Id == 1).Select(s => (int?)s.SparePartDueSoonDays).SingleOrDefaultAsync(ct) ?? EqSettings.DefaultSparePartDueSoonDays;

    public static (DateOnly? Predicted, string? Why) Predict(string? condition, DateOnly? replacedOn, DateOnly? commissionedOn, decimal? life)
    {
        if (condition is null) return (null, "conditionNotRecorded");
        var baseDate = condition == "replaced" ? replacedOn : commissionedOn;
        if (baseDate is null) return (null, condition == "original" ? "commissioningDateUnknown" : "conditionNotRecorded");
        if (life is null) return (null, "expectedLifeNotSet");
        return (life == decimal.Truncate(life.Value) ? baseDate.Value.AddMonths((int)life.Value)
            : baseDate.Value.AddDays((int)decimal.Round(life.Value * DaysPerMonth, MidpointRounding.AwayFromZero)), null);
    }

    public static string? Flag(DateOnly? predicted, DateOnly today, int dueSoonDays)
    {
        if (predicted is not { } p) return null;
        if (today > p) return "overdue";
        return p.DayNumber - today.DayNumber <= dueSoonDays ? "dueSoon" : null;
    }

    private static DateOnly? WorkbookFittedOn(PartPosition part, SparePartCondition? row) =>
        row is { Condition: "original", CurrentInstallationId: null } && part.ComponentWorkbookReplacedOn is null ? part.ComponentWorkbookFittedOn : null;

    /// <summary>
    /// Repair-U2y step 3 (L2, D-521): whether the part's predicted replacement is Commissioned on + life, i.e. <see cref="Schedule"/> takes
    /// neither a manual date nor the workbook due and the part is an original without a corrected or workbook fitted date. A pending
    /// next-replacement request on such a part is versioned on a date that changes with Commissioned on.
    /// </summary>
    internal static bool PredictionUsesCommissioning(PartPosition part, SparePartCondition? row) =>
        row is { ManualNextReplacementOn: null, Condition: "original", CorrectedItemOn: null } && WorkbookFittedOn(part, row) is null;

    /// <summary>
    /// Repair-U2y step 3b (S2, D-526): whether the part is listed on the right card, with the register's own prediction
    /// (<see cref="Schedule"/>), flag and D-472 rule, for the workbook import's read-only before / after counts.
    /// </summary>
    internal static bool RightCardShown(PartPosition part, SparePartCondition? row, DateOnly? commissionedOn, decimal? life,
        SparePartVisibility? choice, DateOnly today, int dueSoonDays)
    {
        var (predicted, _, _) = Schedule(part, row, commissionedOn, life);
        return ShownInRightCard(row?.Condition, Flag(predicted, today, dueSoonDays), predicted, choice);
    }

    private static (DateOnly? Predicted, string? Why, string? Source) Schedule(PartPosition part, SparePartCondition? row, DateOnly? commissionedOn, decimal? life, bool useWorkbookDue = true)
    {
        if (row?.ManualNextReplacementOn is { } fixedDate) return (fixedDate, null, "manual");
        var workbookFittedOn = WorkbookFittedOn(part, row);
        if (useWorkbookDue && part.ExpectedLifeMonthsOverride is null && row is { CurrentInstallationId: null, CorrectedItemOn: null }
            && (workbookFittedOn.HasValue || row.Condition == "replaced" && row.ReplacedOn == part.ComponentWorkbookReplacedOn)
            && part.ComponentWorkbookDueOn is { } workbookDue) return (workbookDue, null, "workbook");
        var (predicted, why) = Predict(row?.Condition, row?.CorrectedItemOn ?? row?.ReplacedOn,
            row?.CorrectedItemOn ?? workbookFittedOn ?? commissionedOn, life);
        return (predicted, why, predicted is null ? null : "life");
    }

    /// <summary>
    /// U2-C50 (D-472, review M1): whether a part is listed in the right card's Spare part status tab, evaluated at read time.
    /// No explicit choice: the default (Not recorded hidden, all others shown). A tick: shown. An untick hides the part only while it
    /// is still in force; it ends for good (the part is "ticked again") when
    /// <list type="number">
    /// <item>it was made while the condition was Not recorded and a condition is now recorded (first record, any path);</item>
    /// <item>the part is Overdue or Due soon and the untick was not made by an Admin during that flag (a flagged part shows again);</item>
    /// <item>the predicted replacement date differs from the one stored with the untick (a replacement, life or workbook change: a new
    /// cycle, so an untick made before a flag never returns after the part was replaced).</item>
    /// </list>
    /// The Jobs SQL in <see cref="ListAsync"/> evaluates the same expression.
    /// </summary>
    public static bool ShownInRightCard(string? condition, string? flag, DateOnly? predicted, SparePartVisibility? choice) =>
        choice is null ? condition is not null || predicted is not null : choice.Shown || UntickEnded(condition, flag, predicted, choice) is not null;

    /// <summary>Why an untick no longer applies (firstRecord, flagged, newPrediction), or null while it holds.</summary>
    private static string? UntickEnded(string? condition, string? flag, DateOnly? predicted, SparePartVisibility choice) =>
        choice.HiddenWhileNotRecorded && condition is not null ? "firstRecord"
        : flag is "overdue" or "dueSoon" && !choice.HiddenWhileFlagged ? "flagged"
        : choice.HiddenDueOn != predicted ? "newPrediction" : null;

    /// <summary>Why the effective value is what it is: default, choice, or an automatic re-show (firstRecord, flagged, newPrediction).</summary>
    public static string RightCardBasis(string? condition, string? flag, DateOnly? predicted, SparePartVisibility? choice) =>
        choice is null ? "default" : choice.Shown ? "choice" : UntickEnded(condition, flag, predicted, choice) ?? "choice";

    // ================================================================ reads
    private async Task<List<RowView>> BuildAsync(List<PartPosition> positions, CancellationToken ct,
        Dictionary<(Guid TypeId, bool Workbook), Dictionary<Guid, ComponentGroup>>? byType = null,
        (DateOnly Today, int DueSoonDays)? timing = null, HashSet<Guid>? workbookAssets = null)
    {
        if (positions.Count == 0) return [];
        var ids = positions.Select(p => p.Id).ToList();
        var eqIds = positions.Select(p => p.EquipmentId).Distinct().ToList();
        var rows = await db.SparePartConditions.AsNoTracking().Where(r => ids.Contains(r.PartPositionId)).ToDictionaryAsync(r => r.PartPositionId, ct);
        var equipment = await db.Equipment.AsNoTracking().Where(e => eqIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Code, ct);
        workbookAssets ??= (await PartWorkbookImporter.WorkbookEquipment(db).Where(id => eqIds.Contains(id)).ToListAsync(ct)).ToHashSet();
        if (byType is null)
        {
            var hierarchy = new ComponentHierarchy(db, clock);
            byType = [];
            foreach (var mode in equipment.Values.Select(e => (e.EquipmentTypeId, Workbook: workbookAssets.Contains(e.Id))).Distinct())
                byType[mode] = await hierarchy.GroupsAsync(mode.EquipmentTypeId, mode.Workbook, false, ct);
        }
        var spareTypes = await db.SparePartTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        var subIds = positions.Select(p => p.SubInstanceId).ToList();
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => subIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().Include(d => d.Main).ToDictionaryAsync(d => d.Id, ct);
        var choices = await db.SparePartVisibility.AsNoTracking().Where(v => ids.Contains(v.PartPositionId)).ToDictionaryAsync(v => v.PartPositionId, ct);
        var actorIds = rows.Values.Select(r => r.UpdatedByProfileId).Concat(choices.Values.Select(v => v.ChangedByProfileId)).OfType<Guid>().Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(u => actorIds.Contains(u.ProfileId)).ToDictionaryAsync(u => u.ProfileId, u => u.DisplayName, ct);
        var (today, dueSoon) = timing ?? (Today, await DueSoonDaysAsync(ct));
        return positions.Select(p =>
        {
            var e = equipment[p.EquipmentId];
            var r = rows.GetValueOrDefault(p.Id);
            var st = p.SparePartTypeId is { } t ? spareTypes.GetValueOrDefault(t) : null;
            var life = InstallationEngine.EffectiveLife(p, st);
            var fittedOn = r?.CorrectedItemOn ?? r?.ReplacedOn ?? WorkbookFittedOn(p, r);
            var (predicted, why, predictionSource) = Schedule(p, r, e.CommissionedOn, life);
            var flag = Flag(predicted, today, dueSoon);
            var choice = choices.GetValueOrDefault(p.Id);
            var shown = ShownInRightCard(r?.Condition, flag, predicted, choice);
            var def = subDefs[subs[p.SubInstanceId].SubDefinitionId];
            var workbook = workbookAssets.Contains(e.Id);
            var groups = byType[(e.EquipmentTypeId, workbook)];
            var group = ComponentHierarchy.ForPosition(p, workbook ? null : def.Code, groups);
            var path = ComponentHierarchy.Names(group, groups);
            var available = p.State == PositionStates.Active && (group is null ? !workbook || groups.Count == 0 : ComponentHierarchy.Active(group, groups));
            var view = new
            {
                equipment = new { id = e.Id, code = e.Code, type = types[e.EquipmentTypeId], lifecycle = e.Lifecycle, commissionedOn = BusinessDate.Text(e.CommissionedOn) },
                position = new { id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, mainCode = def.Main!.Code, subCode = def.Code, kind = p.PositionKind, uom = p.Uom, state = p.State,
                    mechanism = path.ElementAtOrDefault(0), majorAssembly = path.ElementAtOrDefault(1), subAssembly = path.ElementAtOrDefault(2), subAssemblyId = group?.Id,
                    quantity = p.ComponentSubAssemblyId is not null ? p.ComponentQuantity : p.NominalQuantity, specification = p.ComponentSpecification },
                sparePartType = st is null ? null : new { id = st.Id, code = st.Code, name = st.Name },
                condition = r?.Condition, brand = r?.Brand, modelOrPartNumber = r?.ModelOrPartNumber, serialNumber = r?.SerialNumber, itemDescription = r?.ItemDescription,
                replacedOn = BusinessDate.Text(r?.Condition == "replaced" ? fittedOn : null), fittedOn = BusinessDate.Text(fittedOn), replacedPartial = r?.ReplacedPartial ?? false,
                expectedLifeMonths = life, expectedLifeSource = life is null ? null : p.ExpectedLifeMonthsOverride is not null && p.ComponentWorkbookRow is not null ? "override"
                    : p.ComponentWorkbookRow is not null ? "workbook" : p.ComponentLifeMonths is not null || p.ExpectedLifeMonthsOverride is not null ? "position" : "type",
                nextPredictedReplacement = BusinessDate.Text(predicted), predictionUnavailableReason = why, predictionSource, flag,
                predictionNote = predictionSource == "manual" ? "Next replacement set manually" : predictionSource == "workbook" ? "Next replacement from workbook" : "Calendar estimate from expected life, not a condition assessment.",
                remarks = r?.Remarks, currentInstallationId = r?.CurrentInstallationId, revision = r?.Revision ?? 0, lastSource = r?.LastSource,
                updatedUtc = r?.UpdatedUtc, updatedBy = r?.UpdatedByProfileId is { } by ? new { profileId = by, displayName = names.GetValueOrDefault(by, "Unknown profile") } : null,
                version = r is null ? null : Versions.Token(r.RowVersion),
                shownInRightCard = shown,
                rightCard = new
                {
                    shown, choice = choice is null ? null : choice.Shown ? "shown" : "hidden", basis = RightCardBasis(r?.Condition, flag, predicted, choice),
                    changedUtc = choice?.ChangedUtc,
                    changedBy = choice?.ChangedByProfileId is { } changer ? new { profileId = changer, displayName = names.GetValueOrDefault(changer, "Unknown profile") } : null,
                },
            };
            return new RowView(p.Id, e.Id, flag, r?.Condition, view, available, shown, predicted);
        }).ToList();
    }

    /// <summary>Spare-part types for the Add spare part form (active types first; retired ones are refused for new additions).</summary>
    public async Task<object> TypesAsync(CancellationToken ct) =>
        (await db.SparePartTypes.AsNoTracking().OrderByDescending(t => t.IsActive).ThenBy(t => t.SortOrder).ThenBy(t => t.Code).ToListAsync(ct))
        .Select(t => new { id = t.Id, code = t.Code, name = t.Name, defaultExpectedLifeMonths = t.DefaultExpectedLifeMonths, active = t.IsActive });

    public async Task<object> ComponentGroupsAsync(Guid equipmentId, CancellationToken ct)
    {
        var asset = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(e => e.Id == equipmentId, ct) ?? throw EqProblemException.NotFound();
        var workbook = await PartWorkbookImporter.WorkbookEquipment(db).ContainsAsync(equipmentId, ct);
        return await new ComponentHierarchy(db, clock).ForTypeAsync(asset.EquipmentTypeId, false, ct, workbook);
    }

    public async Task<List<RowView>> RowsForPositionsAsync(IReadOnlyCollection<Guid> positionIds, CancellationToken ct)
    {
        if (positionIds.Count == 0) return [];
        var positions = await db.PartPositions.AsNoTracking().Where(p => positionIds.Contains(p.Id) && p.IsMajorSparePart).ToListAsync(ct);
        return await BuildAsync(positions, ct);
    }

    /// <summary>One classified register row of the Jobs list query (Repair-U2ab F3: shared by the list, its tiles and the Fleet count).</summary>
    private sealed class Classified
    {
        public PartPosition P { get; init; } = null!;
        public Guid EquipmentId { get; init; }
        public string NormalizedCode { get; init; } = "";
        public string Category { get; init; } = "";
        public bool Shown { get; init; }
    }

    private sealed record ClassifiedScope(IQueryable<Classified> Query, DateOnly Today, int DueSoonDays,
        Dictionary<(Guid, bool), Dictionary<Guid, ComponentGroup>> Groups, HashSet<Guid> WorkbookAssets);

    /// <summary>
    /// Repair-U2ab F3 (D-516): active major spare parts flagged Overdue per equipment, counted in SQL with the Jobs list's own query (same
    /// availability, prediction and flag rules as <see cref="BuildAsync"/>), so <c>GET /fleet</c> no longer builds every register row.
    /// Retired equipment is included (the caller filters).
    /// </summary>
    public async Task<Dictionary<Guid, int>> OverdueCountsAsync(IReadOnlyCollection<Guid> equipmentIds, CancellationToken ct)
    {
        if (equipmentIds.Count == 0) return [];
        var scope = await ClassifyAsync(null, null, null, null, true, null, null, null, null, equipmentIds, ct);
        return await scope.Query.Where(x => x.Category == "overdue").GroupBy(x => x.EquipmentId)
            .Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
    }

    /// <param name="checkRows">Called with the number of rows the list returns before they are built (the export bound, D-517).</param>
    public async Task<object> ListAsync(Guid? equipmentId, string? type, string? flag, string? condition, string? q, bool includeRetired, CancellationToken ct,
        Guid? groupId = null, bool limitUnfiltered = true, Guid? mainId = null, Guid? subId = null, Guid? positionId = null, string? visibility = null,
        Action<int>? checkRows = null, DueFilter? due = null)
    {
        if (flag is not (null or "" or "overdue" or "dueSoon" or "notRecorded")) throw EqProblemException.Validation("flag", "overdue, dueSoon or notRecorded.");
        if (visibility is not (null or "" or "all" or "shown" or "hidden")) throw EqProblemException.Validation("visibility", "all, shown or hidden.");
        if (visibility == "all") visibility = null;
        if (condition is not (null or "" or "original" or "replaced")) throw EqProblemException.Validation("condition", "original or replaced.");
        if (groupId is not null && equipmentId is null) throw EqProblemException.Validation("equipmentId", "Choose equipment for the component group.");
        if (equipmentId is null && (mainId is not null || subId is not null || positionId is not null))
            throw EqProblemException.Validation("equipmentId", "Choose equipment for the position scope.");
        var needle = q?.Trim();
        var (classified, today, dueSoonDays, groupsByType, workbookAssets) = await ClassifyAsync(equipmentId, type, condition, needle, includeRetired, groupId, mainId, subId, positionId, null, ct, due);

        // One grouped read gives the tiles (after the Shown / Hidden filter) and the Shown / Hidden option counts (U2-C50).
        var grouped = await classified.GroupBy(x => new { x.Category, x.Shown })
            .Select(g => new { g.Key.Category, g.Key.Shown, Count = g.Count() }).ToListAsync(ct);
        var inView = grouped.Where(g => visibility is null || g.Shown == (visibility == "shown")).ToList();
        int Count(string category) => inView.Where(g => g.Category == category).Sum(g => g.Count);
        var counts = new
        {
            total = inView.Sum(g => g.Count), overdue = Count("overdue"), dueSoon = Count("dueSoon"), notRecorded = Count("notRecorded"), ok = Count("ok"),
        };
        var visibilityCounts = new { all = grouped.Sum(g => g.Count), shown = grouped.Where(g => g.Shown).Sum(g => g.Count), hidden = grouped.Where(g => !g.Shown).Sum(g => g.Count) };
        var visible = string.IsNullOrEmpty(flag) ? classified : classified.Where(x => x.Category == flag);
        if (visibility is not null) visible = visible.Where(x => x.Shown == (visibility == "shown"));
        var ordered = visible.OrderBy(x => x.NormalizedCode).ThenBy(x => x.P.ComponentWorkbookRow).ThenBy(x => x.P.SemanticKey).Select(x => x.P);
        var capped = limitUnfiltered && equipmentId is null && string.IsNullOrWhiteSpace(type) && string.IsNullOrEmpty(needle)
            && string.IsNullOrEmpty(flag) && string.IsNullOrEmpty(condition);
        checkRows?.Invoke(string.IsNullOrEmpty(flag) ? counts.total : Count(flag));
        var truncated = false;
        List<PartPosition> positions;
        if (capped)
        {
            // Sort and cap IDs before fetching full position records to keep the SQL sort narrow.
            var ids = await ordered.Select(p => p.Id).Take(UnfilteredLimit + 1).ToListAsync(ct);
            truncated = ids.Count > UnfilteredLimit;
            if (truncated) ids.RemoveAt(UnfilteredLimit);
            var byId = await db.PartPositions.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
            positions = ids.Where(byId.ContainsKey).Select(id => byId[id]).ToList();
        }
        else positions = await ordered.ToListAsync(ct);
        var rows = await BuildAsync(positions, ct, groupsByType, (today, dueSoonDays), workbookAssets);
        return new { rows = rows.Select(r => r.View), counts, visibilityCounts, truncated, businessDate = BusinessDate.Text(today), dueSoonDays };
    }

    /// <summary>
    /// The Jobs list query: active major spare parts in scope (available component groups or legacy submechanisms), each classified in
    /// SQL as overdue / dueSoon / notRecorded / ok and shown / hidden in the right card. Keep it in step with BuildAsync.
    /// </summary>
    private async Task<ClassifiedScope> ClassifyAsync(Guid? equipmentId, string? type, string? condition, string? needle, bool includeRetired, Guid? groupId,
        Guid? mainId, Guid? subId, Guid? positionId, IReadOnlyCollection<Guid>? equipmentIds, CancellationToken ct, DueFilter? due = null)
    {
        var query = from p in db.PartPositions.AsNoTracking()
                    join e in db.Equipment on p.EquipmentId equals e.Id
                    join s in db.SubMechanismInstances on p.SubInstanceId equals s.Id
                    join d in db.SubMechanismDefinitions on s.SubDefinitionId equals d.Id
                    where p.IsMajorSparePart && p.State == PositionStates.Active
                    select new { p, e, s, d };
        if (!includeRetired) query = query.Where(x => x.e.Lifecycle == Lifecycles.Active);
        if (equipmentId is { } eid) query = query.Where(x => x.e.Id == eid);
        if (equipmentIds is not null) query = query.Where(x => equipmentIds.Contains(x.e.Id));
        if (positionId is { } pid) query = query.Where(x => x.p.Id == pid);
        if (mainId is not null || subId is not null)
        {
            // Match the selectable catalogue used by the Jobs mechanism links.
            query = from x in query
                    join m in db.MainMechanismInstances on x.s.MainInstanceId equals m.Id
                    join d in db.MainMechanismDefinitions on m.MainDefinitionId equals d.Id
                    where x.s.State == InstanceStates.Active && x.d.IsActive && !x.d.IsReserved
                       && m.State == InstanceStates.Active && d.IsActive
                       && (mainId == null || m.Id == mainId) && (subId == null || x.s.Id == subId)
                    select x;
        }
        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(x => db.EquipmentTypes.Any(t => t.Id == x.e.EquipmentTypeId && t.Code == type));
        var workbookEquipment = PartWorkbookImporter.WorkbookEquipment(db);
        var assets = await (from asset in db.Equipment.AsNoTracking()
                            join assetType in db.EquipmentTypes on asset.EquipmentTypeId equals assetType.Id
                            where (equipmentId == null || asset.Id == equipmentId) && (type == null || type == "" || assetType.Code == type)
                                && (equipmentIds == null || equipmentIds.Contains(asset.Id))
                            select new { asset.Id, asset.EquipmentTypeId, Workbook = workbookEquipment.Contains(asset.Id) }).ToListAsync(ct);
        var hierarchy = new ComponentHierarchy(db, clock);
        var groupsByType = new Dictionary<(Guid, bool), Dictionary<Guid, ComponentGroup>>();
        var matches = query.Where(_ => false).Select(x => new { x.p, x.e.NormalizedCode, x.e.CommissionedOn });
        foreach (var assetsInMode in assets.GroupBy(a => (a.EquipmentTypeId, a.Workbook)))
        {
            var mode = assetsInMode.Key;
            var assetIds = assetsInMode.Select(a => a.Id).ToArray();
            var groups = await hierarchy.GroupsAsync(mode.EquipmentTypeId, mode.Workbook, false, ct);
            groupsByType.Add((mode.EquipmentTypeId, mode.Workbook), groups);
            var subs = groups.Values.Where(g => g.Level == 3).ToArray();
            var legacy = mode.Workbook ? [] : subs.Select(g => g.LegacySubCode).OfType<string>().Distinct()
                .Select(code => (Code: code, Group: ComponentHierarchy.LegacyGroup(code, groups))).Where(pair => pair.Group != null).ToArray();
            var available = subs.Where(g => ComponentHierarchy.Active(g, groups)).Where(g => groupId is null ||
                groupId == g.Id || groupId == g.ParentId || groupId == groups[g.ParentId!.Value].ParentId).Select(g => g.Id).ToArray();
            var unavailableLegacy = legacy.Where(pair => !available.Contains(pair.Group!.Id)).Select(pair => pair.Code).ToArray();
            var availableLegacy = legacy.Where(pair => available.Contains(pair.Group!.Id)).Select(pair => pair.Code).ToArray();
            var allowUngrouped = groupId is null && (!mode.Workbook || groups.Count == 0);
            var forType = query.Where(x => assetIds.Contains(x.e.Id) &&
                (x.p.ComponentSubAssemblyId != null && available.Contains(x.p.ComponentSubAssemblyId.Value)
                 || x.p.ComponentSubAssemblyId == null && (allowUngrouped && !unavailableLegacy.Contains(x.d.Code) || availableLegacy.Contains(x.d.Code))));
            if (!string.IsNullOrEmpty(needle))
            {
                var paths = subs.Where(g => string.Join(' ', ComponentHierarchy.Names(g, groups)).Contains(needle, StringComparison.OrdinalIgnoreCase)).Select(g => g.Id).ToArray();
                var legacyPaths = legacy.Where(pair => paths.Contains(pair.Group!.Id)).Select(pair => pair.Code).ToArray();
                forType = forType.Where(x => x.e.Code.Contains(needle) || x.p.DisplayName.Contains(needle) || x.p.SemanticKey.Contains(needle)
                    || x.p.ComponentSpecification != null && x.p.ComponentSpecification.Contains(needle)
                    || x.p.ComponentSubAssemblyId != null && paths.Contains(x.p.ComponentSubAssemblyId.Value)
                    || x.p.ComponentSubAssemblyId == null && legacyPaths.Contains(x.d.Code)
                    || db.SparePartTypes.Any(t => t.Id == x.p.SparePartTypeId && t.Name.Contains(needle))
                    || db.SparePartConditions.Any(c => c.PartPositionId == x.p.Id && c.Brand != null && c.Brand.Contains(needle)));
            }
            matches = matches.Concat(forType.Select(x => new { x.p, x.e.NormalizedCode, x.e.CommissionedOn }));
        }
        var today = Today;
        var dueSoonDays = await DueSoonDaysAsync(ct);
        var dueSoonThrough = today.AddDays(dueSoonDays);
        // Repair-U2ag (D-572): the Due filter on the next predicted replacement (DueFilter.Matches in SQL; no prediction never matches).
        var dueActive = due is not null;
        var (dueLower, dueUpper) = due?.Window(today) ?? (today, today);
        var dueOverdue = due?.IncludeOverdue ?? false;
        // Keep this SQL prediction in step with Predict and BuildAsync, including the workbook due date.
        var classified = from x in matches
                         join c in db.SparePartConditions on x.p.Id equals c.PartPositionId into conditions
                         from c in conditions.DefaultIfEmpty()
                         join t in db.SparePartTypes on x.p.SparePartTypeId equals t.Id into spareTypes
                         from t in spareTypes.DefaultIfEmpty()
                         join v in db.SparePartVisibility on x.p.Id equals v.PartPositionId into choices
                         from v in choices.DefaultIfEmpty()
                         where string.IsNullOrEmpty(condition) || c!.Condition == condition
                         let life = (decimal?)x.p.ExpectedLifeMonthsOverride ?? x.p.ComponentLifeMonths ?? (x.p.ComponentWorkbookRow != null ? null : t!.DefaultExpectedLifeMonths)
                         let originalFittedOn = c!.Condition == "original" && c.CurrentInstallationId == null && x.p.ComponentWorkbookReplacedOn == null
                             ? x.p.ComponentWorkbookFittedOn : null
                         let baseDate = c.CorrectedItemOn ?? (c.Condition == "replaced" ? c.ReplacedOn : originalFittedOn ?? x.CommissionedOn)
                         let predicted = c.ManualNextReplacementOn ?? (x.p.ExpectedLifeMonthsOverride == null && c.CurrentInstallationId == null && c.CorrectedItemOn == null
                             && (originalFittedOn != null || c.Condition == "replaced" && c.ReplacedOn == x.p.ComponentWorkbookReplacedOn)
                             && x.p.ComponentWorkbookDueOn != null
                             ? x.p.ComponentWorkbookDueOn
                             : c.Condition == null || baseDate == null || life == null ? null
                             : life % 1 == 0 ? baseDate.Value.AddMonths((int)life.Value)
                             : baseDate.Value.AddDays((int)Math.Round(life.Value * DaysPerMonth)))
                         where !dueActive || predicted != null && (predicted >= dueLower && predicted <= dueUpper || dueOverdue && predicted < today)
                         let category = predicted < today ? "overdue" : predicted <= dueSoonThrough ? "dueSoon" : c.Condition == null ? "notRecorded" : "ok"
                         // Keep this in step with ShownInRightCard (U2-C50, D-472, review M1).
                         let flagged = predicted <= dueSoonThrough
                         let shown = v == null ? c.Condition != null || predicted != null
                             : v.Shown || v.HiddenWhileNotRecorded && c.Condition != null || flagged && !v.HiddenWhileFlagged
                               || !(v.HiddenDueOn == predicted || v.HiddenDueOn == null && predicted == null)
                         select new Classified { P = x.p, EquipmentId = x.p.EquipmentId, NormalizedCode = x.NormalizedCode, Category = category, Shown = shown };
        return new ClassifiedScope(classified, today, dueSoonDays, groupsByType, assets.Where(a => a.Workbook).Select(a => a.Id).ToHashSet());
    }

    /// <summary>Append-only register history of one position plus its installation periods (SP04; Jobs tab only).</summary>
    public async Task<object> HistoryAsync(Guid equipmentId, Guid positionId, CancellationToken ct)
    {
        var p = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound("Unknown position.");
        if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        var history = await db.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == positionId).ToListAsync(ct);
        if (p.ComponentWorkbookRow.HasValue && history.Count > 0 && await db.Equipment.AsNoTracking()
            .AnyAsync(e => e.Id == equipmentId && e.DataOrigin == DataOrigins.DevelopmentFixture, ct))
        {
            var demoProfiles = await Imports.QcPartImporter.DemoProfileIdsAsync(db, ct);
            history.RemoveAll(entry => !PartWorkbookImporter.IsWorkbookSource(entry.Source) && entry.JobId is null && entry.ReplacementLineId is null
                && entry.ActorProfileId is { } by && demoProfiles.Contains(by));
        }
        var jobIds = history.Where(h => h.JobId != null).Select(h => h.JobId!.Value).ToList();
        var jobs = await db.Jobs.AsNoTracking().Where(j => jobIds.Contains(j.Id)).ToDictionaryAsync(j => j.Id, j => j.Number, ct);
        var names = await db.UserProfiles.AsNoTracking().Where(u => history.Select(h => h.ActorProfileId).Contains(u.ProfileId)).ToDictionaryAsync(u => u.ProfileId, u => u.DisplayName, ct);
        var installations = await db.Installations.AsNoTracking().Where(i => i.PartPositionId == positionId).ToListAsync(ct);
        var eventIds = history.Select(h => h.InstallationEventId).OfType<Guid>().ToArray();
        var businessDates = await db.InstallationEvents.AsNoTracking().Where(e => eventIds.Contains(e.Id) && e.BusinessDate != null)
            .ToDictionaryAsync(e => e.Id, e => e.BusinessDate!.Value, ct);
        var current = (await RowsForPositionsAsync([positionId], ct)).FirstOrDefault()?.View;
        static JsonElement? Parse(string? s) => s is null ? null : JsonDocument.Parse(s).RootElement.Clone();
        return new
        {
            equipmentId, positionId, current, designated = p.IsMajorSparePart,
            history = history.Select(h => (Entry: h, After: Parse(h.AfterJson)))
                .OrderByDescending(item => EffectiveDate(item.Entry, item.After)).ThenByDescending(item => item.Entry.Revision).Select(item => new
            {
                id = item.Entry.Id, revision = item.Entry.Revision, source = item.Entry.Source, before = Parse(item.Entry.BeforeJson), after = item.After, reason = item.Entry.Reason,
                job = item.Entry.JobId is { } j ? new { id = j, number = jobs.GetValueOrDefault(j) } : null, replacementLineId = item.Entry.ReplacementLineId,
                installationEventId = item.Entry.InstallationEventId, correctionId = item.Entry.JobCorrectionId,
                actor = item.Entry.ActorProfileId is { } a ? new { profileId = a, displayName = names.GetValueOrDefault(a, "Unknown profile") } : null, occurredUtc = item.Entry.OccurredUtc,
            }),
            installationPeriods = installations.Where(i => i.State != InstallationStates.Voided).OrderByDescending(i => i.InstalledOn ?? DateOnly.MinValue).Select(i => InstallationEngine.InstallationView(i)),
        };

        DateOnly EffectiveDate(SparePartConditionHistory entry, JsonElement? after)
        {
            if (PartWorkbookImporter.IsWorkbookSource(entry.Source) && after is { ValueKind: JsonValueKind.Object } snapshot)
            {
                foreach (var field in new[] { "fittedOn", "replacedOn" })
                    if (snapshot.TryGetProperty(field, out var date) && date.ValueKind == JsonValueKind.String
                        && DateOnly.TryParseExact(date.GetString(), "yyyy-MM-dd", out var fitted)) return fitted;
            }
            if (entry.InstallationEventId is { } id && businessDates.TryGetValue(id, out var effective)) return effective;
            return BusinessDate.Of(entry.OccurredUtc);
        }
    }

    // ================================================================ commands (s16.3)
    public Task LockAsync(Guid positionId, CancellationToken ct) => Locks.PositionsAsync(db, [positionId], ct);

    public async Task LockComponentAddAsync(Guid equipmentId, Guid groupId, CancellationToken ct)
    {
        // The asset lock also covers new legacy mechanism instances. A compatibility group may not yet have a stored row.
        await Locks.EquipmentAsync(db, equipmentId, ct);
        await Locks.ComponentGroupAsync(db, groupId, ct);
    }

    private async Task<(PartPosition P, Equipment E)> PositionAsync(Guid equipmentId, Guid positionId, bool requireDesignated, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound("Unknown position.");
        if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        var e = await db.Equipment.SingleAsync(x => x.Id == equipmentId, ct);
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no register changes.");
        if (p.State != PositionStates.Active) throw EqProblemException.Unprocessable("position_not_active", "The position is not active.");
        if (p.ComponentSubAssemblyId is { } subId)
        {
            var groups = await db.ComponentGroups.AsNoTracking().Where(g => g.EquipmentTypeId == e.EquipmentTypeId).ToDictionaryAsync(g => g.Id, ct);
            if (!ComponentHierarchy.Active(groups[subId], groups))
                throw EqProblemException.Unprocessable("position_not_active", "The component is hidden under an inactive hierarchy group.");
        }
        if (requireDesignated && !p.IsMajorSparePart) throw EqProblemException.Unprocessable("not_major_spare_part", "This position is not a major spare part of the register.");
        return (p, e);
    }

    private async Task<SparePartCondition> CheckedRowAsync(PartPosition p, string? version, ActorContext actor, DateTime now, CancellationToken ct)
    {
        var row = await engine.RowAsync(p, false, actor, now, ct);
        if (row is null)
        {
            if (!string.IsNullOrEmpty(version)) throw EqProblemException.Conflict("version_conflict", "The register row changed; reload.", await CurrentAsync(p.Id, ct));
            row = (await engine.RowAsync(p, true, actor, now, ct))!;
            await db.SaveChangesAsync(ct);
            return row;
        }
        if (string.IsNullOrEmpty(version)) throw new EqProblemException(400, "version_required", "The register row version is required.");
        byte[] token;
        try { token = Convert.FromBase64String(version); }
        catch (FormatException) { throw new EqProblemException(400, "version_required", "The register version is not valid."); }
        if (!token.AsSpan().SequenceEqual(row.RowVersion)) throw EqProblemException.Conflict("version_conflict", "The register row changed since you loaded it. Reload and review.", await CurrentAsync(p.Id, ct));
        db.Entry(row).Property(x => x.RowVersion).OriginalValue = token;
        return row;
    }

    private async Task<object?> CurrentAsync(Guid positionId, CancellationToken ct) => (await RowsForPositionsAsync([positionId], ct)).FirstOrDefault()?.View;

    private async Task<decimal?> LifeAsync(PartPosition p, CancellationToken ct) =>
        InstallationEngine.EffectiveLife(p, p.SparePartTypeId is { } t ? await db.SparePartTypes.AsNoTracking().SingleOrDefaultAsync(x => x.Id == t, ct) : null);

    /// <summary>Quantity of a register entry without a quantity field: 1 ea, or the known nominal of a lot position (never invented).</summary>
    private static decimal RegisterQuantity(PartPosition p) =>
        p.PositionKind == PositionKinds.Serialized ? 1m : p.NominalQuantity ?? throw EqProblemException.Validation("quantity",
            "The nominal quantity of this position is unknown; record the lot through Record replacement with its quantity or a special job.");

    private sealed record ItemFields(string Item, string? Brand, string? Model, string? Serial, string? Remarks);

    private static ItemFields ReadItem(string? item, string? brand, string? model, string? serial, string? remarks, bool itemRequired = true)
    {
        var fe = new FieldErrors();
        var i = itemRequired ? WorkText.Required(item, 500, "itemDescription", fe, "Describe the installed item.") : WorkText.Clean(item, 500, "itemDescription", fe) ?? "";
        var b = WorkText.Clean(brand, Rules.NameMax, "brand", fe);
        var m = WorkText.Clean(model, Rules.NameMax, "modelOrPartNumber", fe);
        var s = WorkText.Clean(serial, 100, "serialNumber", fe);
        var r = WorkText.Clean(remarks, 2000, "remarks", fe);
        fe.ThrowIfAny();
        return new ItemFields(i, b, m, s, r);
    }

    private async Task<CommandOutcome> Done(Guid positionId, CancellationToken ct, int status = 200)
    {
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(status, (await RowsForPositionsAsync([positionId], ct)).Single().View);
    }

    /// <summary>Records a physical change through the register (baseline Original or a register replacement) with its history row first (I5).</summary>
    private async Task RecordAsync(PartPosition p, SparePartCondition row, PhysicalChange change, string eventKind, string source, string? remarks, ActorContext actor, DateTime now, CancellationToken ct,
        bool allowBackdated = false, string? reason = null)
    {
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct));
        var h = new SparePartConditionHistory { Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = p.EquipmentId, Revision = row.Revision + 1, Source = source, ActorProfileId = actor.By(), OccurredUtc = now };
        db.SparePartConditionHistory.Add(h);
        await db.SaveChangesAsync(ct);
        var (ev, _) = await engine.ApplyAsync(change, eventKind, null, h.Id, actor, now, "body", ct, allowBackdated, reason);
        await engine.DeriveAsync(row, p, ct);
        if (remarks is not null) row.Remarks = remarks;
        await engine.AppendHistoryAsync(row, p, source, before, actor, now, null, null, ev.Id, null, reason, ct, h);
        row.LastJobId = null; row.LastReplacementLineId = null;
    }

    /// <summary>EQ Team/Admin add a not-yet-designated active position with its type, optional life and first condition (U1-C21).</summary>
    public async Task<CommandOutcome> AddAsync(ActorContext actor, Guid equipmentId, AddSparePart body, CancellationToken ct, bool allowBackdated = false)
    {
        if (body.SubAssemblyId is { } groupId) return await AddComponentAsync(actor, equipmentId, groupId, body, ct);
        var positionId = body.PositionId ?? throw EqProblemException.Validation("positionId", "Choose the position.");
        var (p, asset) = await PositionAsync(equipmentId, positionId, false, ct);
        if (await PartWorkbookImporter.WorkbookEquipment(db).ContainsAsync(asset.Id, ct)
            && await db.ComponentGroups.AnyAsync(g => g.EquipmentTypeId == asset.EquipmentTypeId, ct))
            throw EqProblemException.Validation("subAssemblyId", "Choose a sub assembly to add a major component.");
        if (p.IsMajorSparePart) throw EqProblemException.Conflict("already_major_spare_part", "This position is already in the register.");
        var typeId = body.SparePartTypeId ?? throw EqProblemException.Validation("sparePartTypeId", "Choose the spare-part type.");
        var type = await db.SparePartTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == typeId, ct) ?? throw EqProblemException.Validation("sparePartTypeId", "Unknown spare-part type.");
        if (!type.IsActive) throw EqProblemException.Validation("sparePartTypeId", "The spare-part type is retired.");
        if (body.ExpectedLifeMonthsOverride is { } life && life is < 1 or > 600) throw EqProblemException.Validation("expectedLifeMonthsOverride", "1 to 600 months, or empty.");
        if (body.Condition is not ("original" or "replaced" or "keep")) throw EqProblemException.Validation("condition", "original, replaced or keep.");
        var now = clock.UtcNow;
        var hasHistory = await db.InstallationEvents.AnyAsync(x => x.PartPositionId == p.Id && x.VoidedUtc == null, ct);
        var open = await engine.OpenAsync(p.Id, ct);
        ItemFields? item = null;
        DateOnly? replaced = null;
        switch (body.Condition)
        {
            case "original":
                if (hasHistory) throw EqProblemException.Conflict("position_has_installation_history", "This position already has installation history; record a replacement or keep the current item.");
                item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, body.Remarks);
                break;
            case "replaced":
                item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, body.Remarks);
                replaced = BusinessDate.Work(body.ReplacedOn, "replacedOn", Today);
                break;
            default:
                if (open.Count == 0) throw EqProblemException.Validation("condition", "Keep needs an installation already recorded at this position.");
                break;
        }
        var existing = await engine.RowAsync(p, false, actor, now, ct);
        var before = existing is null ? null : InstallationEngine.Snapshot(existing, await LifeAsync(p, ct));
        p.IsMajorSparePart = true; p.SparePartTypeId = type.Id; p.ExpectedLifeMonthsOverride = body.ExpectedLifeMonthsOverride;
        var row = existing ?? (await engine.RowAsync(p, true, actor, now, ct))!;
        await db.SaveChangesAsync(ct);
        if (body.Condition == "keep")
        {
            await engine.DeriveAsync(row, p, ct);
            if (Rules.CleanText(body.Remarks, 2000, out _) is { } remarks) row.Remarks = remarks;
            await engine.AppendHistoryAsync(row, p, "registerAdd", before, actor, now, null, null, null, null, null, ct);
        }
        else
        {
            var newest = await engine.NewestAsync(open, ct);
            var kind = body.Condition == "original" ? EventKinds.Baseline : EventKinds.ConditionReplacement;
            var qty = RegisterQuantity(p);
            var change = new PhysicalChange(p, InstallationEngine.Full, newest?.Id, null, false, null, null, item!.Item, item.Brand, item.Model, item.Serial, qty, p.Uom, replaced);
            await RecordAsync(p, row, change, kind, "registerAdd", item.Remarks, actor, now, ct, allowBackdated, OptionalReason(body.Reason));
        }
        AuditLog.Add(db, actor, now, "sparepart.add", "PartPosition", p.Id.ToString(), p.EquipmentId, after: new { sparePartType = type.Code, p.ExpectedLifeMonthsOverride, body.Condition });
        return await Done(p.Id, ct, 201);
    }

    private async Task<CommandOutcome> AddComponentAsync(ActorContext actor, Guid equipmentId, Guid groupId, AddSparePart body, CancellationToken ct)
    {
        if (body.PositionId is not null || body.SparePartTypeId is not null || body.ExpectedLifeMonthsOverride is not null)
            throw EqProblemException.Validation("subAssemblyId", "Use only the major component fields.");
        var asset = await db.Equipment.SingleOrDefaultAsync(e => e.Id == equipmentId, ct) ?? throw EqProblemException.NotFound();
        if (asset.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no register changes.");
        var type = await db.EquipmentTypes.SingleAsync(t => t.Id == asset.EquipmentTypeId, ct);
        var hierarchy = new ComponentHierarchy(db, clock);
        var workbook = await PartWorkbookImporter.WorkbookEquipment(db).ContainsAsync(asset.Id, ct);
        var groups = await hierarchy.GroupsAsync(type.Id, workbook, true, ct);
        if (!groups.TryGetValue(groupId, out var sub) || sub.Level != 3)
            throw EqProblemException.Validation("subAssemblyId", "Choose an active sub assembly of this equipment type.");
        var errors = new FieldErrors();
        var name = WorkText.Required(body.Name, 200, "name", errors, "Enter a major component name.");
        var spec = WorkText.Clean(body.Specification, 2000, "specification", errors);
        errors.ThrowIfAny();
        if (body.Quantity is { } quantity && (quantity <= 0 || quantity >= 1_000_000_000 || quantity != decimal.Round(quantity, 3)))
            throw EqProblemException.Validation("quantity", "Enter a positive quantity with up to three decimal places.");
        if (body.ExpectedLifeMonths is { } life && (life is < 1 or > 600 || life != decimal.Round(life, 3)))
            throw EqProblemException.Validation("expectedLifeMonths", "Enter 1 to 600 months with up to three decimal places, or leave blank.");
        if (body.Condition is not ("original" or "replaced" or "notRecorded"))
            throw EqProblemException.Validation("condition", "Choose Original, Replaced or Condition not recorded.");
        var id = ComponentHierarchy.Identity(name);
        var duplicate = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(p => p.EquipmentId == equipmentId && p.ComponentSubAssemblyId == sub.Id && p.ComponentIdentity == id, ct);
        var activeGroup = ComponentHierarchy.Active(sub, groups);
        if (duplicate is not null && (duplicate.State != PositionStates.Active || !activeGroup))
            throw EqProblemException.Conflict(!activeGroup ? "hidden_major_component" : "retired_major_component",
                !activeGroup ? "A major component with this name is hidden under an inactive hierarchy group." : "A retired major component with this name already exists in this sub assembly.");
        if (duplicate is not null)
            throw EqProblemException.Conflict("duplicate_major_component", "This major component already exists in the selected sub assembly.");
        if (!activeGroup) throw EqProblemException.Validation("subAssemblyId", "Choose an active sub assembly of this equipment type.");
        var code = ComponentHierarchy.LegacyCode(sub, groups);
        if (code is null && workbook)
            code = await (from p in db.PartPositions
                          join s in db.SubMechanismInstances on p.SubInstanceId equals s.Id
                          join d in db.SubMechanismDefinitions on s.SubDefinitionId equals d.Id
                          where p.ComponentSubAssemblyId == sub.Id && p.ComponentWorkbookRow != null && d.IsActive && d.Main!.IsActive
                          orderby p.ComponentWorkbookRow, d.Code
                          select d.Code).FirstOrDefaultAsync(ct);
        if (code is null) throw EqProblemException.Validation("subAssemblyId", "Ask an Admin to assign a catalogue submechanism to this sub assembly.");
        var now = clock.UtcNow;
        var chain = await hierarchy.EnsureLegacyChainAsync(asset, code, now, actor.By(), ct);
        var part = QcPartImporter.NewPosition(equipmentId, chain, name, body.Quantity, now, actor.By());
        part.ComponentSubAssemblyId = sub.Id;
        part.ComponentIdentity = id;
        part.ComponentQuantity = body.Quantity;
        part.ComponentSpecification = spec;
        part.ComponentLifeMonths = body.ExpectedLifeMonths;
        db.PartPositions.Add(part);
        var item = ReadItem(body.ItemDescription ?? name, body.Brand, body.ModelOrPartNumber, body.SerialNumber, body.Remarks);
        var row = (await engine.RowAsync(part, true, actor, now, ct))!;
        await db.SaveChangesAsync(ct);
        if (body.Condition == "notRecorded")
        {
            row.Brand = item.Brand;
            row.Remarks = item.Remarks;
        }
        else
        {
            var date = body.Condition == "replaced" ? BusinessDate.Work(body.ReplacedOn, "replacedOn", Today) : (DateOnly?)null;
            var physical = new PhysicalChange(part, InstallationEngine.Full, null, null, false, null, null, item.Item, item.Brand, item.Model, item.Serial, RegisterQuantity(part), part.Uom, date);
            await RecordAsync(part, row, physical, body.Condition == "original" ? EventKinds.Baseline : EventKinds.ConditionReplacement, "registerAdd", item.Remarks, actor, now, ct);
        }
        AuditLog.Add(db, actor, now, "sparepart.add", nameof(PartPosition), part.Id.ToString(), equipmentId, after: new { part.DisplayName, part.ComponentSubAssemblyId, body.Condition });
        return await Done(part.Id, ct, 201);
    }

    /// <summary>Record Original: a baseline installation with an unknown installation date (never the commissioning date).</summary>
    public async Task<CommandOutcome> RecordOriginalAsync(ActorContext actor, Guid equipmentId, Guid positionId, RecordOriginal body, CancellationToken ct)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, body.Remarks);
        var qty = RegisterQuantity(p);
        var change = new PhysicalChange(p, InstallationEngine.Full, null, null, false, null, null, item.Item, item.Brand, item.Model, item.Serial, qty, p.Uom, null);
        await RecordAsync(p, row, change, EventKinds.Baseline, "registerOriginal", item.Remarks, actor, now, ct);
        return await Done(p.Id, ct);
    }

    /// <summary>Record replacement without a special job (work already performed, B-07): a conditionReplacement event (I5).</summary>
    public async Task<CommandOutcome> RecordReplacementAsync(ActorContext actor, Guid equipmentId, Guid positionId, RecordReplacement body, CancellationToken ct,
        bool allowBackdated = false)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, body.Remarks);
        var date = BusinessDate.Work(body.ReplacedOn, "replacedOn", Today);
        var qty = body.Quantity ?? (p.PositionKind == PositionKinds.Serialized ? 1m : throw EqProblemException.Validation("quantity", "Quantity is required."));
        var uom = string.IsNullOrWhiteSpace(body.Uom) ? p.Uom : body.Uom.Trim();
        InstallationEngine.ValidateShape(p, InstallationEngine.Full, qty, uom, null, body.ExpectedCurrentInstallationId, "body");
        var fe = new FieldErrors();
        var rd = WorkText.Clean(body.RemovedItemDescription, 500, "removedItemDescription", fe);
        var rs = WorkText.Clean(body.RemovedItemSerial, 100, "removedItemSerial", fe);
        fe.ThrowIfAny();
        var change = new PhysicalChange(p, InstallationEngine.Full, body.ExpectedCurrentInstallationId, null, body.RemovedItemKnown ?? false, rd, rs, item.Item, item.Brand, item.Model, item.Serial, qty, uom, date);
        await RecordAsync(p, row, change, EventKinds.ConditionReplacement, "registerReplacement", item.Remarks, actor, now, ct, allowBackdated, OptionalReason(body.Reason));
        return await Done(p.Id, ct);
    }

    private static string? OptionalReason(string? reason) => string.IsNullOrWhiteSpace(reason) ? null : WorkText.Reason(reason);

    /// <summary>A register replacement dated before the part's latest recorded date that an approval can accept (Repair-U2ac, D-528).</summary>
    public sealed record BackdatedReplacement(string Version, DateOnly LatestRecordedOn, DateOnly ReplacedOn, string Label, object Current);

    /// <summary>
    /// Repair-U2ac (D-528, revises D-515) and Repair-U2ac2 (D-532, D-533): whether a Record replacement / Add with Replaced at this
    /// position is back-dated, i.e. before the part's latest recorded date (<see cref="InstallationEngine.DateFloor.On"/>: the later of
    /// the latest app event / corrected date and the workbook item date) but not before an app event's date. Such a date is accepted
    /// only through an approval (an Admin, HOD or EQ Section Head records it directly with a reason). A back-dated date before the
    /// equipment's Commissioned on is refused for every role (422 replacement_before_commissioning). Null when the date is on or after
    /// the floor, below an app event's date (the event order rule stays absolute) or when the request is invalid (the command itself
    /// then answers). The version covers the part, its register row and the floor.
    /// </summary>
    public async Task<BackdatedReplacement?> InspectBackdatedAsync(Guid equipmentId, Guid positionId, string? replacedOn, CancellationToken ct)
    {
        if (!DateOnly.TryParseExact(replacedOn, "yyyy-MM-dd", out var date)) return null;
        var part = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(p => p.Id == positionId && p.EquipmentId == equipmentId, ct);
        if (part is null) return null;
        var floor = await engine.FloorAsync(part, ct);
        if (floor.On is not { } latest || date >= latest || !floor.Approvable(date)) return null;
        // Repair-U2ac2 A3 (D-533): never before the equipment's Commissioned on, for every role (no request is created).
        if (await engine.CommissionedOnAsync(equipmentId, ct) is { } commissioned && date < commissioned)
            throw InstallationEngine.BeforeCommissioning(commissioned, "replacedOn");
        var row = await db.SparePartConditions.AsNoTracking().SingleOrDefaultAsync(r => r.PartPositionId == positionId, ct);
        var code = await db.Equipment.AsNoTracking().Where(e => e.Id == equipmentId).Select(e => e.Code).SingleAsync(ct);
        var version = $"{Versions.Token(part.RowVersion)}:{(row is null ? "none" : Versions.Token(row.RowVersion))}:{BusinessDate.Text(latest)}";
        return new(version, latest, date, $"{code} · {part.DisplayName}", new
        {
            replacedOn = BusinessDate.Text(latest), condition = row?.Condition, itemDescription = row?.ItemDescription, brand = row?.Brand,
            modelOrPartNumber = row?.ModelOrPartNumber, serialNumber = row?.SerialNumber,
        });
    }

    public sealed record ReplacementScheduleChange(bool Extension, string Version, DateOnly? CurrentDate, decimal? CurrentLife, string Label);

    public async Task<ReplacementScheduleChange> InspectScheduleChangeAsync(Guid equipmentId, Guid positionId, ChangeNextReplacement body, CancellationToken ct)
    {
        var (part, asset) = await PositionAsync(equipmentId, positionId, true, ct);
        var row = await db.SparePartConditions.AsNoTracking().SingleOrDefaultAsync(item => item.PartPositionId == positionId, ct);
        var life = await LifeAsync(part, ct);
        var (predicted, _, _) = Schedule(part, row, asset.CommissionedOn, life);
        var date = BusinessDate.Optional(body.NextReplacementOn, "nextReplacementOn");
        if (date.HasValue == body.ExpectedLifeMonths.HasValue)
            throw EqProblemException.Validation("nextReplacementOn", "Enter either a next replacement date or an expected life, not both.");
        if (body.ExpectedLifeMonths is < 1 or > 600)
            throw EqProblemException.Validation("expectedLifeMonths", "Use 1 to 600 whole months.");
        var currentItemOn = row?.CorrectedItemOn ?? row?.ReplacedOn ?? WorkbookFittedOn(part, row);
        if (date < currentItemOn)
            throw EqProblemException.Validation("nextReplacementOn", "The next replacement date cannot be before the current fitted or replaced date.");
        var extension = date is { } next ? predicted is null || next > predicted
            : life is null || body.ExpectedLifeMonths > life
                || Schedule(part, row, asset.CommissionedOn, body.ExpectedLifeMonths, useWorkbookDue: false).Predicted > predicted;
        var version = $"{Versions.Token(part.RowVersion)}:{(row is null ? "none" : Versions.Token(row.RowVersion))}:{BusinessDate.Text(predicted)}:{life}";
        return new(extension, version, predicted, life, $"{asset.Code} · {part.DisplayName}");
    }

    public async Task<CommandOutcome> ChangeScheduleAsync(ActorContext actor, Guid equipmentId, Guid positionId, ChangeNextReplacement body, CancellationToken ct)
    {
        var (part, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(part, body.Version, actor, now, ct);
        var before = InstallationEngine.Snapshot(row, await LifeAsync(part, ct), WorkbookFittedOn(part, row));
        if (body.ExpectedLifeMonths is { } life) part.ExpectedLifeMonthsOverride = life;
        else row.ManualNextReplacementOn = BusinessDate.Optional(body.NextReplacementOn, "nextReplacementOn");
        var reason = string.IsNullOrWhiteSpace(body.Reason) ? null : WorkText.Reason(body.Reason);
        await engine.AppendHistoryAsync(row, part, "registerSchedule", before, actor, now, null, null, null, null, reason, ct);
        return await Done(positionId, ct);
    }

    public async Task<CommandOutcome> AmendAsync(ActorContext actor, Guid equipmentId, Guid positionId, AmendCurrent body, CancellationToken ct)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var reason = WorkText.Reason(body.Reason);
        var open = await engine.OpenAsync(p.Id, ct);
        var current = await engine.NewestAsync(open, ct);
        var item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, null, itemRequired: false);
        var workbookFittedOn = WorkbookFittedOn(p, row);
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct), workbookFittedOn);
        var currentEvent = current is null ? null : await db.InstallationEvents.SingleAsync(e => e.InstalledInstallationId == current.Id, ct);
        if (body.CurrentItemOn is not null)
        {
            var date = BusinessDate.Work(body.CurrentItemOn, "currentItemOn", Today);
            if (date != (row.CorrectedItemOn ?? row.ReplacedOn ?? workbookFittedOn))
            {
                var previousOn = await PreviousWorkbookReplacementAsync(p, row, currentEvent, ct);
                if (currentEvent is not null)
                {
                    var previous = await db.InstallationEvents.Where(e => e.PartPositionId == p.Id && e.VoidedUtc == null && e.Sequence < currentEvent.Sequence
                        && (e.Kind == EventKinds.Replacement || e.Kind == EventKinds.ConditionReplacement))
                        .OrderByDescending(e => e.Sequence).FirstOrDefaultAsync(ct);
                    if (previous is not null && (await engine.CorrectedDateAsync(previous.Id, ct) ?? previous.BusinessDate) is { } nativeDate
                        && (previousOn is null || nativeDate > previousOn)) previousOn = nativeDate;
                }
                if (date < previousOn) throw EqProblemException.Validation("currentItemOn", "The date cannot be before the previous recorded replacement.");
                row.CorrectedItemOn = date;
                row.Condition ??= "original";
            }
        }
        if (body.ItemDescription is not null) row.ItemDescription = item.Item.Length == 0 ? null : item.Item;
        if (body.Brand is not null) row.Brand = item.Brand;
        if (body.ModelOrPartNumber is not null) row.ModelOrPartNumber = item.Model;
        if (body.SerialNumber is not null) row.SerialNumber = item.Serial;
        if (current is not null)
        {
            var instBefore = new { current.ItemDescription, current.Manufacturer, current.ModelOrPartNumber, current.SerialNumber };
            current.ItemDescription = row.ItemDescription ?? throw EqProblemException.Validation("itemDescription", "Cannot be empty.");
            current.Manufacturer = row.Brand;
            current.ModelOrPartNumber = row.ModelOrPartNumber;
            current.SerialNumber = row.SerialNumber;
            AuditLog.Add(db, actor, now, "installation.amend", "Installation", current.Id.ToString(), p.EquipmentId, reason: reason, before: instBefore,
                after: new { current.ItemDescription, current.Manufacturer, current.ModelOrPartNumber, current.SerialNumber });
        }
        await engine.AppendHistoryAsync(row, p, "registerAmend", before, actor, now, null, null, currentEvent?.Id, null, reason, ct);
        return await Done(p.Id, ct);
    }

    private async Task<DateOnly?> PreviousWorkbookReplacementAsync(PartPosition part, SparePartCondition row, InstallationEvent? current, CancellationToken ct)
    {
        if (part.ComponentWorkbookRow is null) return null;
        var currentDate = current?.BusinessDate ?? row.ReplacedOn;
        if (currentDate is null) return null;
        var entries = await db.SparePartConditionHistory.Where(h => h.PartPositionId == part.Id && (h.Source == "qcWorkbook" || h.Source == "rtgWorkbook"))
            .Select(h => h.AfterJson).ToListAsync(ct);
        var prior = current is not null && part.ComponentWorkbookReplacedOn <= currentDate
            ? part.ComponentWorkbookReplacedOn : null;
        foreach (var entry in entries)
        {
            if (entry is null) continue;
            using var snapshot = JsonDocument.Parse(entry);
            if (snapshot.RootElement.TryGetProperty("replacedOn", out var replaced) && replaced.ValueKind == JsonValueKind.String
                && DateOnly.TryParseExact(replaced.GetString(), "yyyy-MM-dd", out var date)
                && (date < currentDate || current is not null && date == currentDate) && (prior is null || date > prior)) prior = date;
        }
        return prior;
    }

    public async Task<CommandOutcome> RemarksAsync(ActorContext actor, Guid equipmentId, Guid positionId, EditRemarks body, CancellationToken ct)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var remarks = Rules.CleanText(body.Remarks, 2000, out var re);
        if (re is not null) throw EqProblemException.Validation("remarks", re);
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct));
        row.Remarks = remarks;
        await engine.AppendHistoryAsync(row, p, "registerRemarks", before, actor, now, null, null, null, null, null, ct);
        return await Done(p.Id, ct);
    }

    /// <summary>
    /// U2-C50 (D-472): ticks or unticks "show in the right card" for one major spare part (Jobs &gt; Spare parts condition). EQ write
    /// rights or Admin; an Overdue / Due soon part is hidden only by an Admin. The choice records who and when and is audit-logged
    /// (no reason, no approval); it changes nothing else (register row, history, flags, 3D, Fleet, exports).
    /// </summary>
    public async Task<CommandOutcome> VisibilityAsync(ActorContext actor, Guid equipmentId, Guid positionId, SparePartVisibilityBody body, bool admin, CancellationToken ct)
    {
        var shown = body.Shown ?? throw EqProblemException.Validation("shown", "Required (true or false).");
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var current = (await RowsForPositionsAsync([p.Id], ct)).Single();
        var flagged = current.Flag is "overdue" or "dueSoon";
        if (!shown && flagged && !admin)
            throw new EqProblemException(403, "visibility_admin_only",
                "Overdue and Due soon parts stay in the right card. Only an Admin can hide them.");
        var choice = await db.SparePartVisibility.SingleOrDefaultAsync(v => v.PartPositionId == p.Id, ct);
        // No-op (no row, no audit) when nothing would change: the request equals the default with no stored choice (review L3), or the
        // same choice is stored and in force.
        if (current.Shown == shown && (choice is null || choice.Shown == shown)) return new CommandOutcome(200, current.View);
        var before = new { shownInRightCard = current.Shown, choice = choice is null ? null : choice.Shown ? "shown" : "hidden", flag = current.Flag, condition = current.Condition };
        var now = clock.UtcNow;
        if (choice is null)
        {
            choice = new SparePartVisibility { PartPositionId = p.Id, EquipmentId = p.EquipmentId };
            db.SparePartVisibility.Add(choice);
        }
        choice.Shown = shown;
        choice.HiddenWhileNotRecorded = !shown && current.Condition is null;
        choice.HiddenWhileFlagged = !shown && flagged;
        choice.HiddenDueOn = shown ? null : current.Predicted;
        choice.ChangedUtc = now;
        choice.ChangedByProfileId = actor.By();
        AuditLog.Add(db, actor, now, "sparepart.visibility", nameof(PartPosition), p.Id.ToString(), p.EquipmentId, before: before,
            after: new { shownInRightCard = shown, choice = shown ? "shown" : "hidden", flag = current.Flag, condition = current.Condition, hiddenDueOn = BusinessDate.Text(choice.HiddenDueOn), choice.HiddenWhileFlagged });
        return await Done(p.Id, ct);
    }

    /// <summary>Admin voids the latest register entry when its event is the latest non-voided event at the position (else 409 later_installation_exists).</summary>
    public async Task<CommandOutcome> VoidLatestAsync(ActorContext actor, Guid equipmentId, Guid positionId, RegisterVoid body, CancellationToken ct)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var reason = WorkText.Reason(body.Reason);
        var latest = await engine.LatestEventAsync(p.Id, ct) ?? throw EqProblemException.Unprocessable("validation_failed", "No register entry with an installation is recorded here.");
        if (latest.Kind == EventKinds.Replacement)
            throw new EqProblemException(409, "later_installation_exists", "The latest installation was recorded by a special job; an Admin corrects that job instead.")
            { Extensions = new Dictionary<string, object?> { ["blockingEvents"] = new[] { new { id = latest.Id, sequence = latest.Sequence, kind = latest.Kind } } } };
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct));
        await engine.VoidAsync(latest, false, null, actor, now, reason, ct);
        await engine.DeriveAsync(row, p, ct);
        // Repair-U2ab F1 (D-514): a workbook part left without any app installation returns to the workbook's current values.
        await engine.RestoreWorkbookAsync(row, p, actor, now, reason, ct);
        await engine.AppendHistoryAsync(row, p, "correction", before, actor, now, null, null, latest.Id, null, reason, ct);
        return await Done(p.Id, ct);
    }
}
