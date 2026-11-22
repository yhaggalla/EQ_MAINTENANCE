using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>
/// Major spare-part condition register (APPROVED_REQUIREMENTS s5B, DATA_CONTRACT s16, API_CONTRACT s4.17-s4.18). Each equipment
/// has its own register over its own positions. Direct updates by EQ Team/Admin append history; predictions are computed at read
/// (D-108): replaced date or commissioning date plus expected life, none when the base date or the life is unknown.
/// </summary>
public sealed class SparePartRegister(EqDbContext db, IClock clock, InstallationEngine engine)
{
    public sealed record RowView(Guid PositionId, Guid EquipmentId, string? Flag, string? Condition, object View);

    public DateOnly Today => BusinessDate.Today(clock);

    private async Task<int> DueSoonDaysAsync(CancellationToken ct) =>
        await db.EqSettings.AsNoTracking().Where(s => s.Id == 1).Select(s => (int?)s.SparePartDueSoonDays).SingleOrDefaultAsync(ct) ?? EqSettings.DefaultSparePartDueSoonDays;

    public static (DateOnly? Predicted, string? Why) Predict(string? condition, DateOnly? replacedOn, DateOnly? commissionedOn, int? life)
    {
        if (condition is null) return (null, "conditionNotRecorded");
        var baseDate = condition == "replaced" ? replacedOn : commissionedOn;
        if (baseDate is null) return (null, condition == "original" ? "commissioningDateUnknown" : "conditionNotRecorded");
        if (life is null) return (null, "expectedLifeNotSet");
        return (baseDate.Value.AddMonths(life.Value), null); // calendar months, clamped to month end (DATA s1)
    }

    public static string? Flag(DateOnly? predicted, DateOnly today, int dueSoonDays)
    {
        if (predicted is not { } p) return null;
        if (today > p) return "overdue";
        return p.DayNumber - today.DayNumber <= dueSoonDays ? "dueSoon" : null;
    }

    // ================================================================ reads
    private async Task<List<RowView>> BuildAsync(List<PartPosition> positions, CancellationToken ct)
    {
        if (positions.Count == 0) return [];
        var ids = positions.Select(p => p.Id).ToList();
        var eqIds = positions.Select(p => p.EquipmentId).Distinct().ToList();
        var rows = await db.SparePartConditions.AsNoTracking().Where(r => ids.Contains(r.PartPositionId)).ToDictionaryAsync(r => r.PartPositionId, ct);
        var equipment = await db.Equipment.AsNoTracking().Where(e => eqIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Code, ct);
        var spareTypes = await db.SparePartTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        var subIds = positions.Select(p => p.SubInstanceId).ToList();
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => subIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().Include(d => d.Main).ToDictionaryAsync(d => d.Id, ct);
        var names = await db.UserProfiles.AsNoTracking().Where(u => rows.Values.Select(r => r.UpdatedByProfileId).Contains(u.ProfileId)).ToDictionaryAsync(u => u.ProfileId, u => u.DisplayName, ct);
        var dueSoon = await DueSoonDaysAsync(ct);
        var today = Today;
        return positions.Select(p =>
        {
            var e = equipment[p.EquipmentId];
            var r = rows.GetValueOrDefault(p.Id);
            var st = p.SparePartTypeId is { } t ? spareTypes.GetValueOrDefault(t) : null;
            var life = InstallationEngine.EffectiveLife(p, st);
            var (predicted, why) = Predict(r?.Condition, r?.ReplacedOn, e.CommissionedOn, life);
            var flag = Flag(predicted, today, dueSoon);
            var def = subDefs[subs[p.SubInstanceId].SubDefinitionId];
            var view = new
            {
                equipment = new { id = e.Id, code = e.Code, type = types[e.EquipmentTypeId], lifecycle = e.Lifecycle, commissionedOn = BusinessDate.Text(e.CommissionedOn) },
                position = new { id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, mainCode = def.Main!.Code, subCode = def.Code, kind = p.PositionKind, uom = p.Uom, state = p.State },
                sparePartType = st is null ? null : new { id = st.Id, code = st.Code, name = st.Name },
                condition = r?.Condition, brand = r?.Brand, modelOrPartNumber = r?.ModelOrPartNumber, serialNumber = r?.SerialNumber, itemDescription = r?.ItemDescription,
                replacedOn = BusinessDate.Text(r?.ReplacedOn), replacedPartial = r?.ReplacedPartial ?? false,
                expectedLifeMonths = life, expectedLifeSource = p.ExpectedLifeMonthsOverride is not null ? "position" : st?.DefaultExpectedLifeMonths is not null ? "type" : null,
                nextPredictedReplacement = BusinessDate.Text(predicted), predictionUnavailableReason = why, flag,
                predictionNote = "Calendar estimate from expected life, not a condition assessment.",
                remarks = r?.Remarks, currentInstallationId = r?.CurrentInstallationId, revision = r?.Revision ?? 0, lastSource = r?.LastSource,
                updatedUtc = r?.UpdatedUtc, updatedBy = r?.UpdatedByProfileId is { } by ? new { profileId = by, displayName = names.GetValueOrDefault(by, "Unknown profile") } : null,
                version = r is null ? null : Versions.Token(r.RowVersion),
            };
            return new RowView(p.Id, e.Id, flag, r?.Condition, view);
        }).ToList();
    }

    /// <summary>Spare-part types for the Add spare part form (active types first; retired ones are refused for new additions).</summary>
    public async Task<object> TypesAsync(CancellationToken ct) =>
        (await db.SparePartTypes.AsNoTracking().OrderByDescending(t => t.IsActive).ThenBy(t => t.SortOrder).ThenBy(t => t.Code).ToListAsync(ct))
        .Select(t => new { id = t.Id, code = t.Code, name = t.Name, defaultExpectedLifeMonths = t.DefaultExpectedLifeMonths, active = t.IsActive });

    public async Task<List<RowView>> RowsForPositionsAsync(IReadOnlyCollection<Guid> positionIds, CancellationToken ct)
    {
        if (positionIds.Count == 0) return [];
        var positions = await db.PartPositions.AsNoTracking().Where(p => positionIds.Contains(p.Id) && p.IsMajorSparePart).ToListAsync(ct);
        return await BuildAsync(positions, ct);
    }

    public async Task<object> ListAsync(Guid? equipmentId, string? type, string? flag, string? condition, string? q, bool includeRetired, CancellationToken ct)
    {
        if (flag is not (null or "" or "overdue" or "dueSoon" or "notRecorded")) throw EqProblemException.Validation("flag", "overdue, dueSoon or notRecorded.");
        if (condition is not (null or "" or "original" or "replaced")) throw EqProblemException.Validation("condition", "original or replaced.");
        var query = from p in db.PartPositions.AsNoTracking() join e in db.Equipment on p.EquipmentId equals e.Id where p.IsMajorSparePart select new { p, e };
        if (!includeRetired) query = query.Where(x => x.e.Lifecycle == Lifecycles.Active);
        if (equipmentId is { } eid) query = query.Where(x => x.e.Id == eid);
        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(x => db.EquipmentTypes.Any(t => t.Id == x.e.EquipmentTypeId && t.Code == type));
        if (!string.IsNullOrWhiteSpace(q)) { var n = q.Trim(); var u = n.ToUpperInvariant(); query = query.Where(x => x.p.DisplayName.Contains(n) || x.p.SemanticKey.Contains(n) || x.e.NormalizedCode.Contains(u)); }
        var positions = await query.OrderBy(x => x.e.NormalizedCode).ThenBy(x => x.p.SemanticKey).Select(x => x.p).Take(2000).ToListAsync(ct);
        var rows = await BuildAsync(positions, ct);
        var counts = new { total = rows.Count, overdue = rows.Count(r => r.Flag == "overdue"), dueSoon = rows.Count(r => r.Flag == "dueSoon"), notRecorded = rows.Count(r => r.Condition is null) };
        if (flag == "notRecorded") rows = rows.Where(r => r.Condition is null).ToList();
        else if (!string.IsNullOrEmpty(flag)) rows = rows.Where(r => r.Flag == flag).ToList();
        if (!string.IsNullOrEmpty(condition)) rows = rows.Where(r => r.Condition == condition).ToList();
        return new { rows = rows.Select(r => r.View), counts, businessDate = BusinessDate.Text(Today), dueSoonDays = await DueSoonDaysAsync(ct) };
    }

    /// <summary>Append-only register history of one position plus its installation periods (SP04; Jobs tab only).</summary>
    public async Task<object> HistoryAsync(Guid equipmentId, Guid positionId, CancellationToken ct)
    {
        var p = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound("Unknown position.");
        if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        var history = await db.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == positionId).OrderByDescending(h => h.Revision).ToListAsync(ct);
        var jobIds = history.Where(h => h.JobId != null).Select(h => h.JobId!.Value).ToList();
        var jobs = await db.Jobs.AsNoTracking().Where(j => jobIds.Contains(j.Id)).ToDictionaryAsync(j => j.Id, j => j.Number, ct);
        var names = await db.UserProfiles.AsNoTracking().Where(u => history.Select(h => h.ActorProfileId).Contains(u.ProfileId)).ToDictionaryAsync(u => u.ProfileId, u => u.DisplayName, ct);
        var installations = await db.Installations.AsNoTracking().Where(i => i.PartPositionId == positionId).ToListAsync(ct);
        var current = (await RowsForPositionsAsync([positionId], ct)).FirstOrDefault()?.View;
        static JsonElement? Parse(string? s) => s is null ? null : JsonDocument.Parse(s).RootElement.Clone();
        return new
        {
            equipmentId, positionId, current, designated = p.IsMajorSparePart,
            history = history.Select(h => new
            {
                id = h.Id, revision = h.Revision, source = h.Source, before = Parse(h.BeforeJson), after = Parse(h.AfterJson), reason = h.Reason,
                job = h.JobId is { } j ? new { id = j, number = jobs.GetValueOrDefault(j) } : null, replacementLineId = h.ReplacementLineId,
                installationEventId = h.InstallationEventId, correctionId = h.JobCorrectionId,
                actor = h.ActorProfileId is { } a ? new { profileId = a, displayName = names.GetValueOrDefault(a, "Unknown profile") } : null, occurredUtc = h.OccurredUtc,
            }),
            installationPeriods = installations.Where(i => i.State != InstallationStates.Voided).OrderByDescending(i => i.InstalledOn ?? DateOnly.MinValue).Select(i => InstallationEngine.InstallationView(i)),
        };
    }

    // ================================================================ commands (s16.3)
    public Task LockAsync(Guid positionId, CancellationToken ct) => Locks.PositionsAsync(db, [positionId], ct);

    private async Task<(PartPosition P, Equipment E)> PositionAsync(Guid equipmentId, Guid positionId, bool requireDesignated, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound("Unknown position.");
        if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        var e = await db.Equipment.SingleAsync(x => x.Id == equipmentId, ct);
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no register changes.");
        if (p.State != PositionStates.Active) throw EqProblemException.Unprocessable("position_not_active", "The position is not active.");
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

    private async Task<int?> LifeAsync(PartPosition p, CancellationToken ct) =>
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
    private async Task RecordAsync(PartPosition p, SparePartCondition row, PhysicalChange change, string eventKind, string source, string? remarks, ActorContext actor, DateTime now, CancellationToken ct)
    {
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct));
        var h = new SparePartConditionHistory { Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = p.EquipmentId, Revision = row.Revision + 1, Source = source, ActorProfileId = actor.By(), OccurredUtc = now };
        db.SparePartConditionHistory.Add(h);
        await db.SaveChangesAsync(ct);
        var (ev, _) = await engine.ApplyAsync(change, eventKind, null, h.Id, actor, now, "body", ct);
        await engine.DeriveAsync(row, p, ct);
        if (remarks is not null) row.Remarks = remarks;
        await engine.AppendHistoryAsync(row, p, source, before, actor, now, null, null, ev.Id, null, null, ct, h);
        row.LastJobId = null; row.LastReplacementLineId = null;
    }

    /// <summary>EQ Team/Admin add a not-yet-designated active position with its type, optional life and first condition (U1-C21).</summary>
    public async Task<CommandOutcome> AddAsync(ActorContext actor, Guid equipmentId, AddSparePart body, CancellationToken ct)
    {
        var positionId = body.PositionId ?? throw EqProblemException.Validation("positionId", "Choose the position.");
        var (p, _) = await PositionAsync(equipmentId, positionId, false, ct);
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
            await RecordAsync(p, row, change, kind, "registerAdd", item.Remarks, actor, now, ct);
        }
        AuditLog.Add(db, actor, now, "sparepart.add", "PartPosition", p.Id.ToString(), p.EquipmentId, after: new { sparePartType = type.Code, p.ExpectedLifeMonthsOverride, body.Condition });
        return await Done(p.Id, ct, 201);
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
    public async Task<CommandOutcome> RecordReplacementAsync(ActorContext actor, Guid equipmentId, Guid positionId, RecordReplacement body, CancellationToken ct)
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
        await RecordAsync(p, row, change, EventKinds.ConditionReplacement, "registerReplacement", item.Remarks, actor, now, ct);
        return await Done(p.Id, ct);
    }

    /// <summary>Amends attributes of the current installation (no event), audited with a reason.</summary>
    public async Task<CommandOutcome> AmendAsync(ActorContext actor, Guid equipmentId, Guid positionId, AmendCurrent body, CancellationToken ct)
    {
        var (p, _) = await PositionAsync(equipmentId, positionId, true, ct);
        var now = clock.UtcNow;
        var row = await CheckedRowAsync(p, body.Version, actor, now, ct);
        var reason = WorkText.Reason(body.Reason);
        var open = await engine.OpenAsync(p.Id, ct);
        var current = await engine.NewestAsync(open, ct) ?? throw EqProblemException.Unprocessable("validation_failed", "No current installation is recorded at this position.");
        var item = ReadItem(body.ItemDescription, body.Brand, body.ModelOrPartNumber, body.SerialNumber, null, itemRequired: false);
        var before = InstallationEngine.Snapshot(row, await LifeAsync(p, ct));
        var instBefore = new { current.ItemDescription, current.Manufacturer, current.ModelOrPartNumber, current.SerialNumber };
        if (body.ItemDescription is not null) current.ItemDescription = item.Item.Length > 0 ? item.Item : throw EqProblemException.Validation("itemDescription", "Cannot be empty.");
        if (body.Brand is not null) current.Manufacturer = item.Brand;
        if (body.ModelOrPartNumber is not null) current.ModelOrPartNumber = item.Model;
        if (body.SerialNumber is not null) current.SerialNumber = item.Serial;
        AuditLog.Add(db, actor, now, "installation.amend", "Installation", current.Id.ToString(), p.EquipmentId, reason: reason, before: instBefore,
            after: new { current.ItemDescription, current.Manufacturer, current.ModelOrPartNumber, current.SerialNumber });
        await db.SaveChangesAsync(ct);
        await engine.DeriveAsync(row, p, ct);
        await engine.AppendHistoryAsync(row, p, "registerAmend", before, actor, now, null, null, null, null, reason, ct);
        return await Done(p.Id, ct);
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
        await engine.AppendHistoryAsync(row, p, "correction", before, actor, now, null, null, latest.Id, null, reason, ct);
        return await Done(p.Id, ct);
    }
}
