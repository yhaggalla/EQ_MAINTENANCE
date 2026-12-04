using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>A validated physical change at one position (a replacement line, a register replacement or a baseline).</summary>
public sealed record PhysicalChange(
    PartPosition Position, string Mode, Guid? ExpectedCurrentInstallationId, decimal? RemovedQuantity, bool RemovedItemKnown, string? RemovedItemDescription,
    string? RemovedItemSerial, string ItemDescription, string? Manufacturer, string? ModelOrPartNumber, string? SerialNumber, decimal Quantity, string Uom,
    DateOnly? Date);

/// <summary>
/// Position-owned installation history (DATA_CONTRACT s3.5, s5.1-s5.3, s16.3-s16.5). Every caller holds the position lock
/// (UPDLOCK) for the whole transaction. Events are append-only in Sequence order with non-decreasing business dates (I2); a void
/// is allowed only for the latest non-voided event (later work is never erased or overwritten); the stored installation state and
/// the spare-part register view are maintained in the same transaction as the event (I1, s16.5).
/// </summary>
public sealed class InstallationEngine(EqDbContext db)
{
    public const string Partial = "partial";
    public const string Full = "full";

    // ================================================================ validation of the line shape (s5.2)
    /// <summary>Kind and quantity rules that do not depend on the current installation. Field errors use <paramref name="prefix"/>.</summary>
    public static void ValidateShape(PartPosition p, string mode, decimal quantity, string uom, decimal? removedQuantity, Guid? expected, string prefix)
    {
        if (p.PositionKind == PositionKinds.Serialized)
        {
            if (mode != Full) throw Quantity(prefix + ".mode", "A serialized position is replaced in full.");
            if (quantity != 1 || uom != "ea") throw Quantity(prefix + ".quantity", "A serialized position takes quantity 1 ea.");
            if (removedQuantity is not null) throw Quantity(prefix + ".removedQuantity", "Removed quantity applies to quantity positions only.");
            return;
        }
        if (mode is not (Full or Partial)) throw EqProblemException.Validation(prefix + ".mode", "full or partial.");
        if (quantity <= 0 || decimal.Round(quantity, 3) != quantity) throw Quantity(prefix + ".quantity", "Quantity must be positive with at most 3 decimals.");
        if (!string.Equals(uom, p.Uom, StringComparison.Ordinal)) throw Quantity(prefix + ".uom", $"This position counts in {p.Uom}.");
        if (mode == Partial)
        {
            if (expected is null) throw Quantity(prefix + ".expectedCurrentInstallationId", "A partial replacement names the lot it removes from.");
            if (removedQuantity is not > 0 || decimal.Round(removedQuantity.Value, 3) != removedQuantity) throw Quantity(prefix + ".removedQuantity", "Removed quantity must be positive.");
        }
        else if (removedQuantity is not null) throw Quantity(prefix + ".removedQuantity", "A full replacement removes every open lot; do not give a removed quantity.");
    }

    private static EqProblemException Quantity(string field, string message) =>
        new(422, "quantity_invalid", "The quantity does not fit this position.") { Errors = new Dictionary<string, string[]> { [field] = [message] } };

    // ================================================================ state
    public async Task<List<Installation>> OpenAsync(Guid positionId, CancellationToken ct) =>
        await db.Installations.Where(i => i.PartPositionId == positionId && i.State == InstallationStates.Open).ToListAsync(ct);

    public async Task<InstallationEvent?> LatestEventAsync(Guid positionId, CancellationToken ct) =>
        await db.InstallationEvents.Where(e => e.PartPositionId == positionId && e.VoidedUtc == null).OrderByDescending(e => e.Sequence).FirstOrDefaultAsync(ct);

    /// <summary>The most recently installed open item or lot (by the Sequence of the event that installed it).</summary>
    public async Task<Installation?> NewestAsync(List<Installation> open, CancellationToken ct)
    {
        if (open.Count <= 1) return open.SingleOrDefault();
        var ids = open.Select(i => i.Id).ToList();
        var seq = await db.InstallationEvents.Where(e => e.InstalledInstallationId != null && ids.Contains(e.InstalledInstallationId.Value))
            .ToDictionaryAsync(e => e.InstalledInstallationId!.Value, e => e.Sequence, ct);
        return open.OrderByDescending(i => seq.GetValueOrDefault(i.Id)).First();
    }

    public static object InstallationView(Installation i,Dictionary<Guid, (Guid Id, string Number)>? jobsByEvent = null) => new
    {
        id = i.Id, state = i.State, itemDescription = i.ItemDescription, manufacturer = i.Manufacturer, modelOrPartNumber = i.ModelOrPartNumber,
        serialNumber = i.SerialNumber, installedQuantity = i.InstalledQuantity, remainingQuantity = i.RemainingQuantity, uom = i.Uom,
        installedOn = BusinessDate.Text(i.InstalledOn), closedOn = BusinessDate.Text(i.ClosedOn),
        installedByJob = i.InstalledByEventId is { } ev && jobsByEvent is not null && jobsByEvent.TryGetValue(ev, out var j) ? new { id = j.Id, number = j.Number } : null,
        version = Versions.Token(i.RowVersion),
    };

    private static object EventBrief(InstallationEvent e) => new { id = e.Id, sequence = e.Sequence, kind = e.Kind, businessDate = BusinessDate.Text(e.BusinessDate) };

    // ================================================================ apply a new physical event (s5.1 steps 5-6, s16.3)
    /// <summary>
    /// Checks the user's view of the position (expectedCurrentInstallationId, 409 installation_changed) and the date order
    /// (409 out_of_order_installation), then appends the event, creates the new installation and closes or reduces what was removed.
    /// The caller creates the replacement line or register history row first (their IDs are referenced by the event).
    /// </summary>
    public async Task<(InstallationEvent Event, Installation Installed)> ApplyAsync(PhysicalChange c, string kind, Guid? lineId, Guid? sparePartEntryId,
        ActorContext actor, DateTime now, string prefix, CancellationToken ct, bool allowBackdated = false, string? reason = null)
    {
        var p = c.Position;
        var open = await OpenAsync(p.Id, ct);
        var floor = await FloorAsync(p, ct);
        var latest = floor.Latest;
        if (kind == EventKinds.Baseline && latest is not null)
            throw EqProblemException.Conflict("position_has_installation_history", "This position already has recorded installation history; record a replacement instead.");
        // Repair-U2ab F2 (D-515): a recorded condition (for example a workbook Original or Replaced row) is never replaced by a Baseline.
        if (kind == EventKinds.Baseline && await db.SparePartConditions.AnyAsync(r => r.PartPositionId == p.Id && r.Condition != null, ct))
            throw EqProblemException.Conflict("condition_already_recorded", "A condition is already recorded for this part; record a replacement or edit the current data instead.");
        if (c.Date is { } date && floor.On is { } latestDate && date < latestDate)
        {
            // Repair-U2ac (D-528) / Repair-U2ac2 (D-532..D-534): below an app installation event's date (or the corrected date of the
            // current item) a date is always refused (append-only, non-decreasing event dates). Between that hard floor and the later
            // workbook / corrected date the date is back-dated: refused before the equipment's Commissioned on for every role (D-533),
            // otherwise accepted only when the caller allows it (an approver directly, an approved request, a leader's job completion or
            // an Admin correction) and with a reason (D-534).
            var approvable = floor.Approvable(date);
            if (approvable && await CommissionedOnAsync(p.EquipmentId, ct) is { } commissioned && date < commissioned)
                throw BeforeCommissioning(commissioned, prefix + ".replacedOn");
            if (allowBackdated && approvable)
            {
                if (string.IsNullOrWhiteSpace(reason))
                    throw new EqProblemException(422, "approval_reason_required",
                        $"This date is before the latest recorded date of this part ({BusinessDate.Text(latestDate)}). Enter a reason for the back-dated replacement.")
                    {
                        Extensions = new Dictionary<string, object?> { ["latestRecordedOn"] = BusinessDate.Text(latestDate), ["field"] = "reason", ["dateField"] = prefix + ".replacedOn" },
                    };
                AuditLog.Add(db, actor, now, "installation.backdated", nameof(PartPosition), p.Id.ToString(), p.EquipmentId, reason: reason,
                    before: new { latestRecordedOn = BusinessDate.Text(latestDate) }, after: new { replacedOn = BusinessDate.Text(date), kind, field = prefix + ".replacedOn" });
            }
            else
                throw new EqProblemException(409, "out_of_order_installation", approvable
                    ? $"This date is before the latest recorded date of this part ({BusinessDate.Text(latestDate)}). Record the back-dated replacement in Jobs > Spare parts > Update condition > Record replacement with a reason: it waits for approval (an Admin, HOD or EQ Section Head records it directly)."
                    : "A later replacement is already recorded at this position; an older one cannot be inserted below it (see DATA s5.4).")
                {
                    Extensions = new Dictionary<string, object?>
                    {
                        ["laterEvent"] = latest is null ? null : EventBrief(latest),
                        ["latestRecordedOn"] = BusinessDate.Text(approvable ? latestDate : floor.Hard), ["field"] = prefix + ".replacedOn",
                        ["approvalAvailable"] = approvable,
                    },
                };
        }

        var removed = new List<Installation>();
        Installation? named = null;
        var lots = p.PositionKind == PositionKinds.QuantityLot;
        if (kind != EventKinds.Baseline)
        {
            if (!lots || c.Mode == Full)
            {
                // Serialized: the one open item. Lots (full): every open lot; the user names the most recently installed one.
                var newest = await NewestAsync(open, ct);
                if (c.ExpectedCurrentInstallationId != newest?.Id)
                    throw InstallationChanged(open, prefix);
                removed.AddRange(open);
                named = newest;
            }
            else
            {
                named = open.SingleOrDefault(i => i.Id == c.ExpectedCurrentInstallationId) ?? throw InstallationChanged(open, prefix);
                if (c.RemovedQuantity > named.RemainingQuantity)
                    throw Quantity(prefix + ".removedQuantity", $"Only {named.RemainingQuantity} {named.Uom} remain in that lot.");
            }
            if (named is not null && (c.RemovedItemKnown || c.RemovedItemDescription is not null || c.RemovedItemSerial is not null))
                throw EqProblemException.Validation(prefix + ".removedItemKnown", "The removed item is the tracked installation; describe a removed item only when nothing is tracked.");
            if (named is null && c.RemovedItemKnown && c.RemovedItemDescription is null && c.RemovedItemSerial is null)
                throw EqProblemException.Validation(prefix + ".removedItemDescription", "Describe the removed item, or mark it Unknown.");
        }
        if (lots && p.NominalQuantity is { } nominal)
        {
            var after = (c.Mode == Partial ? open.Sum(i => i.RemainingQuantity) - c.RemovedQuantity!.Value : 0m) + c.Quantity;
            if (kind == EventKinds.Baseline) after = open.Sum(i => i.RemainingQuantity) + c.Quantity;
            if (after > nominal) throw Quantity(prefix + ".quantity", $"The known installed total would exceed the nominal {nominal} {p.Uom}.");
        }

        // 1. close or reduce what was removed (saved first so the one-open-serialized index never sees two open items)
        decimal? removedQuantity = null;
        if (kind != EventKinds.Baseline)
        {
            if (c.Mode == Partial && named is not null)
            {
                named.RemainingQuantity -= c.RemovedQuantity!.Value;
                removedQuantity = c.RemovedQuantity;
                if (named.RemainingQuantity == 0) { named.State = InstallationStates.Closed; named.ClosedOn = c.Date; removed.Add(named); }
            }
            else
            {
                removedQuantity = removed.Count == 0 ? null : removed.Sum(i => i.RemainingQuantity);
                foreach (var r in removed)
                {
                    r.State = InstallationStates.Closed; r.ClosedOn = c.Date;
                    if (r.PositionKind == PositionKinds.Serialized) r.RemainingQuantity = 0; // serialized: 1 open, 0 closed; lots keep the quantity at removal
                }
            }
            await db.SaveChangesAsync(ct);
        }

        // 2. the new installation, 3. the event, 4. links and the position counter
        var installed = new Installation
        {
            Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = p.EquipmentId, PositionKind = p.PositionKind, ItemDescription = c.ItemDescription,
            Manufacturer = c.Manufacturer, ModelOrPartNumber = c.ModelOrPartNumber, SerialNumber = c.SerialNumber, InstalledQuantity = c.Quantity, Uom = c.Uom,
            RemainingQuantity = c.Quantity, InstalledOn = c.Date, State = InstallationStates.Open,
        };
        db.Installations.Add(installed);
        await db.SaveChangesAsync(ct);
        var ev = new InstallationEvent
        {
            Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = p.EquipmentId, Sequence = p.LastEventSequence + 1, Kind = kind,
            ReplacementLineId = lineId, SparePartEntryId = sparePartEntryId, BusinessDate = c.Date,
            RemovedInstallationId = named?.Id, RemovedQuantity = removedQuantity,
            RemovedItemKnown = named is null && c.RemovedItemKnown, RemovedItemDescription = named is null ? c.RemovedItemDescription : null,
            RemovedItemSerial = named is null ? c.RemovedItemSerial : null, InstalledInstallationId = installed.Id, RecordedUtc = now, RecordedByProfileId = actor.By(),
        };
        db.InstallationEvents.Add(ev);
        await db.SaveChangesAsync(ct);
        installed.InstalledByEventId = ev.Id;
        foreach (var r in removed.Where(r => r.State == InstallationStates.Closed)) r.ClosedByEventId = ev.Id;
        p.LastEventSequence = ev.Sequence;
        await db.SaveChangesAsync(ct);
        AuditLog.Add(db, actor, now, "installation.create", "Installation", installed.Id.ToString(), p.EquipmentId,
            after: new { position = p.Id, eventId = ev.Id, ev.Sequence, kind, installed.ItemDescription, installed.SerialNumber, installed.InstalledQuantity, installed.Uom, installedOn = installed.InstalledOn });
        foreach (var r in removed)
            AuditLog.Add(db, actor, now, "installation.close", "Installation", r.Id.ToString(), p.EquipmentId, after: new { state = r.State, closedOn = r.ClosedOn, byEvent = ev.Id });
        if (c.Mode == Partial && named is not null && named.State == InstallationStates.Open)
            AuditLog.Add(db, actor, now, "installation.reduce", "Installation", named.Id.ToString(), p.EquipmentId, after: new { remaining = named.RemainingQuantity, byEvent = ev.Id });
        return (ev, installed);
    }

    /// <summary>
    /// The date floor of a new physical change at the position. <c>Hard</c>: the corrected date of the current app item, else the latest
    /// non-voided installation event's date (null without app events); a date before it is always refused. <c>On</c>
    /// (<c>latestRecordedOn</c>): the later of <c>Hard</c> and, for a QC / RTG workbook part, the workbook item date (the latest surviving
    /// Edit current data made without an installation, else the later of the workbook's last replacement and fitted date; Repair-U2ab F2,
    /// D-515; Repair-U2ac2 A1, D-532), or for a part without app events its corrected date. A date in <c>[Hard, On)</c> is back-dated
    /// (Repair-U2ac, D-528): accepted through an approval, by an approver directly or by a leader's job completion.
    /// </summary>
    public sealed record DateFloor(DateOnly? On, DateOnly? Hard, InstallationEvent? Latest)
    {
        /// <summary>A date below <see cref="On"/> may be accepted as back-dated (it is not below an app event or corrected item date).</summary>
        public bool Approvable(DateOnly date) => Hard is null || date >= Hard;
    }

    public async Task<DateFloor> FloorAsync(PartPosition p, CancellationToken ct)
    {
        var latest = await LatestEventAsync(p.Id, ct);
        var latestInstallation = latest?.InstalledInstallationId;
        var corrected = await db.SparePartConditions.AsNoTracking()
            .Where(r => r.PartPositionId == p.Id && r.CurrentInstallationId == latestInstallation)
            .Select(r => r.CorrectedItemOn).SingleOrDefaultAsync(ct);
        if (latest is null)
        {
            var workbookOn = p.ComponentWorkbookRow is not null ? Later(p.ComponentWorkbookReplacedOn, p.ComponentWorkbookFittedOn) : null;
            return new DateFloor(corrected ?? workbookOn, null, null);
        }
        var hard = corrected ?? latest.BusinessDate;
        return new DateFloor(Later(hard, await WorkbookItemOnAsync(p, ct)), hard, latest);
    }

    /// <summary>
    /// Repair-U2ac2 A1 (D-532): the current-item date the workbook (or an Edit current data made on the workbook part before any app
    /// installation, D-520) gave a QC / RTG workbook part; null for other parts.
    /// </summary>
    private async Task<DateOnly?> WorkbookItemOnAsync(PartPosition p, CancellationToken ct)
    {
        if (p.ComponentWorkbookRow is null) return null;
        var amend = await db.SparePartConditionHistory.AsNoTracking()
            .Where(h => h.PartPositionId == p.Id && h.Source == "registerAmend" && h.InstallationEventId == null)
            .OrderByDescending(h => h.Revision).Select(h => h.AfterJson).FirstOrDefaultAsync(ct);
        if (amend is not null)
        {
            using var json = JsonDocument.Parse(amend);
            var a = json.RootElement;
            if ((HistoryDate(a, "fittedOn") ?? HistoryDate(a, "replacedOn")) is { } amended) return amended;
        }
        return Later(p.ComponentWorkbookReplacedOn, p.ComponentWorkbookFittedOn);
    }

    private static DateOnly? HistoryDate(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && DateOnly.TryParseExact(v.GetString(), "yyyy-MM-dd", out var d) ? d : null;

    /// <summary>The equipment's Commissioned on (Repair-U2ac2 A3, D-533).</summary>
    public async Task<DateOnly?> CommissionedOnAsync(Guid equipmentId, CancellationToken ct) =>
        await db.Equipment.AsNoTracking().Where(e => e.Id == equipmentId).Select(e => e.CommissionedOn).SingleOrDefaultAsync(ct);

    /// <summary>Repair-U2ac2 A3 (D-533): a back-dated replacement date before the equipment's Commissioned on, refused for every role.</summary>
    public static EqProblemException BeforeCommissioning(DateOnly commissionedOn, string field) =>
        new(422, "replacement_before_commissioning", $"The replacement date cannot be before the equipment's Commissioned on ({BusinessDate.Text(commissionedOn)}).")
        {
            Errors = new Dictionary<string, string[]> { [field] = [$"Enter a date on or after the Commissioned on date ({BusinessDate.Text(commissionedOn)})."] },
            Extensions = new Dictionary<string, object?> { ["commissionedOn"] = BusinessDate.Text(commissionedOn), ["field"] = field },
        };

    private static DateOnly? Later(DateOnly? a, DateOnly? b) => a is null ? b : b is null ? a : a > b ? a : b;

    private static EqProblemException InstallationChanged(List<Installation> open, string prefix) =>
        new(409, "installation_changed", "The installed item at this position is not the one you saw. Reload the position and review.")
        {
            Current = open.Select(i => InstallationView(i)).ToList(),
            Extensions = new Dictionary<string, object?> { ["field"] = prefix + ".expectedCurrentInstallationId" },
        };

    // ================================================================ void the latest event (s5.3, s16.3)
    /// <summary>
    /// Voids an event only when it is the latest non-voided event at its position; otherwise 409 later_installation_exists with the
    /// blocking events. The installation it created becomes voided and what it closed or reduced is restored; the voided rows stay.
    /// </summary>
    public async Task VoidAsync(InstallationEvent ev, bool partial, Guid? correctionId, ActorContext actor, DateTime now, string? reason, CancellationToken ct)
    {
        if (ev.VoidedUtc is not null) throw EqProblemException.Conflict("version_conflict", "This entry is already voided.");
        var later = await db.InstallationEvents.Where(e => e.PartPositionId == ev.PartPositionId && e.VoidedUtc == null && e.Sequence > ev.Sequence)
            .OrderBy(e => e.Sequence).ToListAsync(ct);
        if (later.Count > 0)
            throw new EqProblemException(409, "later_installation_exists", "A later installation is recorded at this position. Correct the later work first; history is never overwritten.")
            { Extensions = new Dictionary<string, object?> { ["blockingEvents"] = later.Select(EventBrief).ToList() } };
        ev.VoidedByCorrectionId = correctionId; ev.VoidedUtc = now;
        if (ev.InstalledInstallationId is { } createdId)
        {
            var created = await db.Installations.SingleAsync(i => i.Id == createdId, ct);
            created.State = InstallationStates.Voided;
            AuditLog.Add(db, actor, now, "installation.void", "Installation", created.Id.ToString(), ev.EquipmentId, reason: reason, before: new { state = InstallationStates.Open }, after: new { state = created.State });
        }
        await db.SaveChangesAsync(ct); // the voided item leaves the open set before the removed one is restored
        var restored = await db.Installations.Where(i => i.ClosedByEventId == ev.Id).ToListAsync(ct);
        foreach (var r in restored)
        {
            r.State = InstallationStates.Open; r.ClosedByEventId = null; r.ClosedOn = null;
            if (r.PositionKind == PositionKinds.Serialized) r.RemainingQuantity = 1;
        }
        if (partial && ev.RemovedInstallationId is { } lotId && ev.RemovedQuantity is { } qty)
        {
            var lot = restored.SingleOrDefault(r => r.Id == lotId) ?? await db.Installations.SingleAsync(i => i.Id == lotId, ct);
            lot.RemainingQuantity += qty;
        }
        foreach (var r in restored)
            AuditLog.Add(db, actor, now, "installation.restore", "Installation", r.Id.ToString(), ev.EquipmentId, reason: reason, after: new { state = r.State, remaining = r.RemainingQuantity, voidedEvent = ev.Id });
        await db.SaveChangesAsync(ct);
    }

    // ================================================================ spare-part register view (s16.5)
    public static decimal? EffectiveLife(PartPosition p, SparePartType? type) => p.ExpectedLifeMonthsOverride ?? p.ComponentLifeMonths ?? (p.ComponentWorkbookRow is not null ? null : type?.DefaultExpectedLifeMonths);

    public static object Snapshot(SparePartCondition r, decimal? life, DateOnly? fittedOn = null)
    {
        var snapshot = new Dictionary<string, object?>
        {
            ["condition"] = r.Condition, ["replacedOn"] = BusinessDate.Text(r.Condition == "replaced" ? r.CorrectedItemOn ?? r.ReplacedOn : null),
            ["replacedPartial"] = r.ReplacedPartial, ["brand"] = r.Brand, ["modelOrPartNumber"] = r.ModelOrPartNumber,
            ["serialNumber"] = r.SerialNumber, ["itemDescription"] = r.ItemDescription, ["remarks"] = r.Remarks, ["currentInstallationId"] = r.CurrentInstallationId,
            ["effectiveLifeMonths"] = life, ["fittedOn"] = BusinessDate.Text(r.CorrectedItemOn ?? fittedOn),
        };
        if (r.ManualNextReplacementOn is { } manual) snapshot["manualNextReplacementOn"] = BusinessDate.Text(manual);
        return snapshot;
    }

    /// <summary>The register row of a position, created when a designated position has none yet (null when not designated and absent).</summary>
    public async Task<SparePartCondition?> RowAsync(PartPosition p, bool create, ActorContext actor, DateTime now, CancellationToken ct)
    {
        var row = await db.SparePartConditions.SingleOrDefaultAsync(r => r.PartPositionId == p.Id, ct);
        if (row is null && create)
        {
            // Older RTG imports could retire a position by deleting its current row.
            var revision = await db.SparePartConditionHistory.Where(h => h.PartPositionId == p.Id)
                .MaxAsync(h => (int?)h.Revision, ct) ?? 0;
            row = new SparePartCondition { PartPositionId = p.Id, EquipmentId = p.EquipmentId, LastSource = "designation", Revision = revision, UpdatedUtc = now, UpdatedByProfileId = actor.By() };
            db.SparePartConditions.Add(row);
        }
        return row;
    }

    /// <summary>Derives condition, dates and item fields of the register from the position's non-voided events and current installation.</summary>
    public async Task DeriveAsync(SparePartCondition row, PartPosition p, CancellationToken ct)
    {
        var events = await db.InstallationEvents.Where(e => e.PartPositionId == p.Id && e.VoidedUtc == null).OrderBy(e => e.Sequence).ToListAsync(ct);
        var latest = events.LastOrDefault();
        var lastReplacement = events.LastOrDefault(e => e.Kind is EventKinds.Replacement or EventKinds.ConditionReplacement);
        row.Condition = latest is null ? null : latest.Kind == EventKinds.Baseline ? "original" : "replaced";
        row.ReplacedOn = row.Condition == "replaced" ? lastReplacement?.BusinessDate : null;
        row.ReplacedPartial = false;
        if (row.Condition == "replaced" && lastReplacement?.ReplacementLineId is { } lineId)
            row.ReplacedPartial = await db.ReplacementLines.Where(l => l.Id == lineId).Select(l => l.Mode).SingleAsync(ct) == Partial;
        var open = await db.Installations.Where(i => i.PartPositionId == p.Id && i.State == InstallationStates.Open).ToListAsync(ct);
        var eventSeq = events.Where(e => e.InstalledInstallationId != null).ToDictionary(e => e.InstalledInstallationId!.Value, e => e.Sequence);
        var current = open.OrderByDescending(i => eventSeq.GetValueOrDefault(i.Id)).FirstOrDefault();
        if (row.CurrentInstallationId != current?.Id)
        {
            var installed = events.LastOrDefault(e => current is not null && e.InstalledInstallationId == current.Id);
            var previousWasVoided = row.CurrentInstallationId is { } previous && !eventSeq.ContainsKey(previous);
            if (previousWasVoided || installed?.Kind is EventKinds.Replacement or EventKinds.ConditionReplacement)
                row.ManualNextReplacementOn = null;
            row.CorrectedItemOn = installed is null ? null : await CorrectedDateAsync(installed.Id, ct);
        }
        row.CurrentInstallationId = current?.Id;
        row.Brand = current?.Manufacturer; row.ModelOrPartNumber = current?.ModelOrPartNumber; row.SerialNumber = current?.SerialNumber; row.ItemDescription = current?.ItemDescription;
    }

    public async Task<DateOnly?> CorrectedDateAsync(Guid eventId, CancellationToken ct)
    {
        // A linked job date correction has no fitted-date override in its after snapshot.
        var snapshot = await db.SparePartConditionHistory.Where(h => h.InstallationEventId == eventId
                && (h.Source == "registerAmend" || (h.Source == "correction" && h.JobCorrectionId != null)))
            .OrderByDescending(h => h.Revision).Select(h => h.AfterJson).FirstOrDefaultAsync(ct);
        if (snapshot is null) return null;
        using var json = System.Text.Json.JsonDocument.Parse(snapshot);
        return BusinessDate.Optional(json.RootElement.GetProperty("fittedOn").GetString(), "fittedOn");
    }

    /// <summary>Appends one register history row (append-only, SP04) for the row's new state and advances its revision.</summary>
    public async Task<SparePartConditionHistory> AppendHistoryAsync(SparePartCondition row, PartPosition p, string source, object? before, ActorContext actor, DateTime now,
        Guid? jobId, Guid? lineId, Guid? eventId, Guid? correctionId, string? reason, CancellationToken ct, SparePartConditionHistory? preCreated = null)
    {
        var type = p.SparePartTypeId is { } t ? await db.SparePartTypes.AsNoTracking().SingleOrDefaultAsync(x => x.Id == t, ct) : null;
        var h = preCreated ?? new SparePartConditionHistory { Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = p.EquipmentId, Revision = row.Revision + 1 };
        var after = Snapshot(row, EffectiveLife(p, type), row.Condition == "original" && row.CurrentInstallationId is null ? p.ComponentWorkbookFittedOn : null);
        h.Source = source; h.BeforeJson = before is null ? null : Json.Serialize(before); h.AfterJson = Json.Serialize(after);
        h.JobId = jobId; h.ReplacementLineId = lineId; h.InstallationEventId = eventId; h.JobCorrectionId = correctionId; h.Reason = reason;
        h.ActorProfileId = actor.By(); h.OccurredUtc = now;
        if (preCreated is null) db.SparePartConditionHistory.Add(h);
        row.Revision = h.Revision; row.LastSource = source; row.UpdatedUtc = now; row.UpdatedByProfileId = actor.By();
        if (jobId is not null) row.LastJobId = jobId;
        if (lineId is not null) row.LastReplacementLineId = lineId;
        AuditLog.Add(db, actor, now, "sparepart." + source, "SparePartCondition", p.Id.ToString(), p.EquipmentId, reason: reason, before: before, after: after);
        return h;
    }

    /// <summary>
    /// Recomputes the register of a position after its events changed (completion, correction), appending a history row. No-op
    /// when the position was never designated (no row) and is not designated now.
    /// </summary>
    public async Task<SparePartCondition?> RecomputeAsync(PartPosition p, string source, ActorContext actor, DateTime now, Guid? jobId, Guid? lineId, Guid? eventId,
        Guid? correctionId, string? reason, string? remarks, CancellationToken ct, IReadOnlyDictionary<Guid, Guid>? correctedDates = null)
    {
        var row = await RowAsync(p, p.IsMajorSparePart, actor, now, ct);
        if (row is null) return null;
        var type = p.SparePartTypeId is { } t ? await db.SparePartTypes.AsNoTracking().SingleOrDefaultAsync(x => x.Id == t, ct) : null;
        var before = row.Revision == 0 && row.Condition is null && row.CurrentInstallationId is null ? null : Snapshot(row, EffectiveLife(p, type));
        await DeriveAsync(row, p, ct);
        if (row.CurrentInstallationId is { } current && correctedDates?.TryGetValue(current, out var correctedEvent) == true)
        {
            row.CorrectedItemOn = null;
            eventId = correctedEvent;
        }
        if (remarks is not null) row.Remarks = remarks;
        var restored = await RestoreWorkbookAsync(row, p, actor, now, reason, ct);
        await db.SaveChangesAsync(ct);
        await AppendHistoryAsync(row, p, source, before, actor, now, jobId, lineId, eventId, correctionId, reason, ct);
        // A restored row is workbook-owned again: no job or line is its last writer (the history row keeps the job and correction).
        if (restored) { row.LastJobId = null; row.LastReplacementLineId = null; }
        await db.SaveChangesAsync(ct);
        return row;
    }

    /// <summary>
    /// Repair-U2ab F1 (D-514) and Repair-U2ab2 N1 (D-520): after a void (register void or Admin job correction) leaves a QC / RTG workbook
    /// part with no non-voided installation event, its register row returns, in place, to its state just before the voided entry:
    /// (a) when an Edit current data (<c>registerAmend</c>) made before it survives (not tied to a voided installation), the latest such
    /// amendment's after-snapshot (condition, current item date as the corrected date, brand, model, serial, item); (c) otherwise the
    /// workbook's current values (condition, last replacement and so the fitted date and workbook due, brand, serial, remark), as an
    /// import would set them. (b) A manual next-replacement date in force just before the voided entry (taken from that entry's before
    /// snapshot) is restored either way. An app remark entered with Edit remarks stays (D-506). Every history row stays; the restore is
    /// audited (<c>sparepart.workbookRestore</c>, with <c>restoredFrom</c> amend / workbook). False when nothing applies.
    /// </summary>
    public async Task<bool> RestoreWorkbookAsync(SparePartCondition row, PartPosition p, ActorContext actor, DateTime now, string? reason, CancellationToken ct)
    {
        if (p.ComponentWorkbookRow is null || row.CurrentInstallationId is not null
            || await db.InstallationEvents.AnyAsync(e => e.PartPositionId == p.Id && e.VoidedUtc == null, ct)) return false;
        var history = db.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == p.Id);
        // The voided entry: the earliest event of the latest void (one register void, or every event one job correction voided).
        var lastVoid = await db.InstallationEvents.Where(e => e.PartPositionId == p.Id && e.VoidedUtc != null).MaxAsync(e => e.VoidedUtc, ct);
        var voidedId = lastVoid is null ? (Guid?)null : await db.InstallationEvents.Where(e => e.PartPositionId == p.Id && e.VoidedUtc == lastVoid)
            .OrderBy(e => e.Sequence).Select(e => (Guid?)e.Id).FirstAsync(ct);
        var entry = voidedId is null ? null : await history.Where(h => h.InstallationEventId == voidedId).OrderBy(h => h.Revision)
            .Select(h => new { h.Revision, h.BeforeJson }).FirstOrDefaultAsync(ct);
        var amendQuery = history.Where(h => h.Source == "registerAmend" && h.InstallationEventId == null);
        if (entry is not null) amendQuery = amendQuery.Where(h => h.Revision < entry.Revision);
        var amend = await amendQuery.OrderByDescending(h => h.Revision).Select(h => h.AfterJson).FirstOrDefaultAsync(ct);
        var asset = await (from e in db.Equipment.AsNoTracking()
                           join t in db.EquipmentTypes.AsNoTracking() on e.EquipmentTypeId equals t.Id
                           where e.Id == p.EquipmentId
                           select new { e.NormalizedCode, Type = t.Code }).SingleAsync(ct);
        var values = PartWorkbookImporter.WorkbookCurrent(asset.Type, asset.NormalizedCode, p);
        if (amend is null && values is null) return false;
        var before = new { row.Condition, replacedOn = BusinessDate.Text(row.CorrectedItemOn ?? row.ReplacedOn), row.Brand, row.SerialNumber, row.Remarks,
            row.ItemDescription, manualNextReplacementOn = BusinessDate.Text(row.ManualNextReplacementOn) };
        string? remark;
        if (amend is not null)
        {
            using var json = JsonDocument.Parse(amend);
            var a = json.RootElement;
            row.Condition = Text(a, "condition");
            var fittedOn = Date(a, "fittedOn");
            // The snapshot's fitted date is the corrected date, or (for an Original without installation) the workbook fitted date.
            row.CorrectedItemOn = row.Condition == "original" && fittedOn == p.ComponentWorkbookFittedOn ? null : fittedOn;
            row.ReplacedOn = row.Condition != "replaced" ? null
                : row.CorrectedItemOn is null ? Date(a, "replacedOn") : values?.ReplacedOn ?? p.ComponentWorkbookReplacedOn ?? row.CorrectedItemOn;
            row.Brand = Text(a, "brand");
            row.ModelOrPartNumber = Text(a, "modelOrPartNumber");
            row.SerialNumber = Text(a, "serialNumber");
            row.ItemDescription = Text(a, "itemDescription");
            remark = Text(a, "remarks");
        }
        else
        {
            row.Condition = values!.Condition;
            row.ReplacedOn = values.ReplacedOn;
            row.Brand = values.Brand;
            row.SerialNumber = values.SerialNumber;
            row.ItemDescription = null;
            row.ModelOrPartNumber = null;
            row.CorrectedItemOn = null;
            remark = values.Remarks;
        }
        var appRemark = await history.Where(h => h.Source == "registerRemarks").OrderByDescending(h => h.Revision).Select(h => h.AfterJson).FirstOrDefaultAsync(ct);
        if (appRemark is not null)
        {
            using var json = JsonDocument.Parse(appRemark);
            remark = Text(json.RootElement, "remarks");
        }
        row.Remarks = remark;
        row.ReplacedPartial = false;
        if (entry?.BeforeJson is { } entryBefore)
        {
            using var json = JsonDocument.Parse(entryBefore);
            if (Date(json.RootElement, "manualNextReplacementOn") is { } manual) row.ManualNextReplacementOn = manual;
        }
        AuditLog.Add(db, actor, now, "sparepart.workbookRestore", nameof(PartPosition), p.Id.ToString(), p.EquipmentId, reason: reason, before: before,
            after: new { row.Condition, replacedOn = BusinessDate.Text(row.CorrectedItemOn ?? row.ReplacedOn), row.Brand, row.SerialNumber, row.Remarks, row.ItemDescription,
                manualNextReplacementOn = BusinessDate.Text(row.ManualNextReplacementOn), restoredFrom = amend is null ? "workbook" : "amend", workbookRow = p.ComponentWorkbookRow });
        return true;

        static string? Text(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        static DateOnly? Date(JsonElement e, string name) => Text(e, name) is { } s && DateOnly.TryParseExact(s, "yyyy-MM-dd", out var d) ? d : null;
    }
}
