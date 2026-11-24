using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

/// <summary>
/// Source parameters of a model family (DATA_CONTRACT s3.8; API_CONTRACT s4.10, s4.13; ADM06, SRC05). Observations are immutable
/// source facts shown beside any chosen value. Two or more observations that differ in value or unit, without a model value, are an
/// unresolved conflict (gantry speed 46 vs 45.5 m/min), as are equal value and unit with two different non-blank conditions; equal value
/// and unit agree when the conditions are the same or one is blank (D-369 narrowed by D-380).
/// Admin resolves with a reason; the previous value is superseded, never deleted.
/// </summary>
public sealed class ParameterAdmin(EqDbContext db, IClock clock)
{
    private static string? Value(decimal? n, string? t) => n is { } d ? d.ToString("0.####", CultureInfo.InvariantCulture) : t;

    public async Task<object> ModelParametersAsync(Guid modelId, string? use, CancellationToken ct)
    {
        var model = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(m => m.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        var observations = await db.ParameterObservations.AsNoTracking().Include(o => o.Sources).Where(o => o.EquipmentModelId == modelId).ToListAsync(ct);
        var codes = observations.Select(o => o.ParameterCode).Distinct().ToList();
        var definitions = await db.ParameterDefinitions.AsNoTracking().Where(d => codes.Contains(d.Code) || d.EquipmentModelId == modelId).OrderBy(d => d.SortOrder).ToListAsync(ct);
        var values = await db.ParameterValues.AsNoTracking().Where(v => v.ScopeType == "equipmentModel" && v.ScopeId == modelId).OrderByDescending(v => v.DecidedUtc).ToListAsync(ct);
        var names = await db.UserProfiles.AsNoTracking().ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        if (use is "major" or "technical") definitions = [.. definitions.Where(d => d.Stage1Use == use)];
        var items = definitions.Select(d =>
        {
            var obs = observations.Where(o => o.ParameterCode == d.Code).OrderBy(o => o.DrawingNumber).ToList();
            var current = values.FirstOrDefault(v => v.ParameterCode == d.Code && v.IsCurrent);
            var distinct = SourceConflictRule.DistinctValues(obs);
            var basis = current is not null ? "modelValue" : distinct == 1 ? "singleObservation" : distinct > 1 ? "unresolvedConflict" : "none";
            var shown = SourceConflictRule.Representative(obs);
            var effective = current is not null ? new { value = (object?)(current.NumericValue as object ?? current.TextValue), unit = current.Unit, condition = current.Condition, basis }
                : distinct == 1 ? new { value = (object?)(shown!.NumericValue as object ?? shown.TextValue), unit = shown.Unit, condition = shown.Condition, basis }
                : new { value = (object?)null, unit = d.Unit, condition = d.Condition, basis };
            return new
            {
                code = d.Code, label = d.Label, unit = d.Unit, use = d.Stage1Use, dataType = d.DataType, origin = d.Origin, condition = d.Condition,
                effective,
                conflict = distinct > 1,
                observations = obs.Select(o => new
                {
                    id = o.Id, value = (object?)(o.NumericValue as object ?? o.TextValue), unit = o.Unit, condition = o.Condition, drawingNumber = o.DrawingNumber, pdfPage = o.PdfPage,
                    verification = o.Verification, sources = o.Sources.OrderBy(s => s.Ordinal).Select(s => new { documentNumber = s.DocumentNumber, pdfPage = s.PdfPage, locator = s.Locator }),
                }),
                decision = current is null ? null : new
                {
                    id = current.Id, reason = current.Reason, sourceNote = current.SourceNote, basis = current.Basis, selectedObservationId = current.SelectedObservationId,
                    by = new { profileId = current.DecidedByProfileId, displayName = names.GetValueOrDefault(current.DecidedByProfileId, "Unknown profile") }, utc = current.DecidedUtc,
                },
                history = values.Where(v => v.ParameterCode == d.Code && !v.IsCurrent).Select(v => new { id = v.Id, value = (object?)(v.NumericValue as object ?? v.TextValue), v.Unit, v.Reason, v.DecidedUtc }),
            };
        }).ToList();
        return new
        {
            model = new { id = model.Id, code = model.Code, name = model.Name },
            note = "Reference values of the drawing family. They apply to an equipment item only through a verified model association; 63 m is the total lift height, not the overall crane height.",
            conflicts = items.Count(i => i.conflict && i.decision is null),
            items,
        };
    }

    public async Task<CommandOutcome> ResolveAsync(ActorContext actor, ResolveParameter body, CancellationToken ct)
    {
        var errors = new FieldErrors();
        if (body.ScopeType is not ("equipmentModel" or "equipment")) errors.Add("scopeType", "equipmentModel or equipment.");
        if (body.ScopeId is null) errors.Add("scopeId", "Required.");
        if ((body.NumericValue is null) == (body.TextValue is null)) errors.Add("value", "Give exactly one of numericValue or textValue.");
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out var re);
        if (re is not null) errors.Add("reason", re);
        var sourceNote = Rules.CleanText(body.SourceNote, 300, out var sne);
        if (sne is not null) errors.Add("sourceNote", sne);
        errors.ThrowIfAny();
        if (reason is null) throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
        var def = await db.ParameterDefinitions.SingleOrDefaultAsync(d => d.Code == body.ParameterCode, ct) ?? throw EqProblemException.Validation("parameterCode", "Unknown parameter.");
        if (def.DataType == "number" && body.NumericValue is null) throw EqProblemException.Validation("value", "This parameter is numeric.");
        Guid modelId;
        if (body.ScopeType == "equipmentModel")
        {
            modelId = await db.EquipmentModels.Where(m => m.Id == body.ScopeId).Select(m => (Guid?)m.Id).SingleOrDefaultAsync(ct) ?? throw EqProblemException.Validation("scopeId", "Unknown model.");
        }
        else
        {
            var e = await db.Equipment.SingleOrDefaultAsync(x => x.Id == body.ScopeId, ct) ?? throw EqProblemException.Validation("scopeId", "Unknown equipment.");
            if (e.ModelAssociationState != ModelAssociationStates.Verified || e.EquipmentModelId is null)
                throw EqProblemException.Unprocessable("model_not_verified", "Equipment without a verified model has no family parameters to override.");
            modelId = e.EquipmentModelId.Value;
        }
        var observations = await db.ParameterObservations.Where(o => o.ParameterCode == def.Code && o.EquipmentModelId == modelId).ToListAsync(ct);
        if (body.SelectedObservationId is { } sel && observations.All(o => o.Id != sel))
            throw EqProblemException.Unprocessable("target_not_in_equipment", "The selected observation belongs to another parameter or model.");
        var conflict = SourceConflictRule.IsConflict(observations);
        var now = clock.UtcNow;
        var current = await db.ParameterValues.SingleOrDefaultAsync(v => v.ParameterCode == def.Code && v.ScopeType == body.ScopeType && v.ScopeId == body.ScopeId && v.IsCurrent, ct);
        var value = new ParameterValue
        {
            Id = Guid.CreateVersion7(), ParameterCode = def.Code, ScopeType = body.ScopeType!, ScopeId = body.ScopeId!.Value, NumericValue = body.NumericValue, TextValue = body.TextValue,
            Unit = Rules.CleanText(body.Unit, 32, out _) ?? def.Unit, Condition = Rules.CleanText(body.Condition, 300, out _) ?? def.Condition,
            Basis = body.ScopeType == "equipment" ? ParameterBases.EquipmentOverride : conflict ? ParameterBases.ResolvedConflict : ParameterBases.AdminEntered,
            SelectedObservationId = body.SelectedObservationId, Reason = reason, SourceNote = sourceNote, DecidedByProfileId = actor.ProfileId, DecidedUtc = now, IsCurrent = true,
        };
        if (current is not null)
        {
            current.IsCurrent = false;
            current.SupersededByValueId = value.Id;
            await db.SaveChangesAsync(ct); // the filtered unique index allows one current value per scope
        }
        db.ParameterValues.Add(value);
        AuditLog.Add(db, actor, now, "parameter.resolve", "ParameterValue", value.Id.ToString(), body.ScopeType == "equipment" ? body.ScopeId : null, reason: reason,
            before: current is null ? null : new { value = Value(current.NumericValue, current.TextValue), current.Unit, current.Condition, current.Basis },
            after: new { code = def.Code, value = Value(value.NumericValue, value.TextValue), value.Unit, value.Condition, value.Basis, value.SelectedObservationId, scope = value.ScopeType });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, new { id = value.Id, parameterCode = def.Code, basis = value.Basis, value = (object?)(value.NumericValue as object ?? value.TextValue), unit = value.Unit, superseded = current?.Id });
    }
}
