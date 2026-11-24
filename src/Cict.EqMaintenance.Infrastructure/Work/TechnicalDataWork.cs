using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>Body of POST /eq/technical-data/values (U2-C02, API_CONTRACT s4.13a).</summary>
public sealed record RecordTechnicalValue(Guid? ModelId, string? ParameterCode, string? Value, string? SourceNote, string? Reason, Guid? ExpectedCurrentValueId);

/// <summary>
/// EQ Jobs > Technical data (U2-C02; U1-approved "2026-11-21 Technical data in EQ Jobs", D-245; D-353). Admin and EQ Team (eq.work) record a
/// specification value of a model family with a reason and an optional source. Source observations stay immutable beside the value;
/// the earlier value is superseded, never deleted, and keeps its actor and time. Parameters whose source observations differ in value or
/// unit, or state two different non-blank conditions for the same value and unit, are a formal source conflict: only Admin decides them
/// (D-217, the Admin decision), so this path refuses them; observations with equal value and unit agree when the conditions are the same
/// or one is blank (D-369 narrowed by D-380). Definitions stay Admin-only (D-152).
/// </summary>
public sealed class TechnicalDataWork(EqDbContext db, IClock clock)
{
    public const int ValueMax = 100;
    public const int SourceMax = 300;

    private static string? Value(decimal? n, string? t) => n is { } d ? d.ToString("0.####", CultureInfo.InvariantCulture) : t;
    private static object? Raw(decimal? n, string? t) => n is { } d ? d : t;

    /// <summary>Serializes value writes of one parameter (the definition row) inside the command transaction.</summary>
    public Task LockAsync(string? code, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Code] FROM [eq].[ParameterDefinition] WITH (UPDLOCK, HOLDLOCK) WHERE [Code] = {code ?? ""}", ct);

    public async Task<object> ReadAsync(Guid? modelId, CancellationToken ct)
    {
        var observedModels = await db.ParameterObservations.AsNoTracking().Select(o => o.EquipmentModelId).Distinct().ToListAsync(ct);
        var definedModels = await db.ParameterDefinitions.AsNoTracking().Where(d => d.EquipmentModelId != null).Select(d => d.EquipmentModelId!.Value).Distinct().ToListAsync(ct);
        var ids = observedModels.Union(definedModels).ToList();
        var models = await db.EquipmentModels.AsNoTracking().Where(m => ids.Contains(m.Id)).OrderBy(m => m.Code).Select(m => new { id = m.Id, code = m.Code, name = m.Name }).ToListAsync(ct);
        if (models.Count == 0) return new { models, model = (object?)null, groups = Array.Empty<object>(), items = Array.Empty<object>() };
        var model = modelId is { } wanted ? models.SingleOrDefault(m => m.id == wanted) ?? throw EqProblemException.NotFound("Unknown model family.")
            : models.FirstOrDefault(m => observedModels.Contains(m.id)) ?? models[0];
        var items = await ItemsAsync(model.id, null, ct);
        var groupRows = await db.ParameterGroups.AsNoTracking().Where(g => g.EquipmentModelId == model.id).OrderBy(g => g.SortOrder).ToListAsync(ct);
        var codes = groupRows.Select(g => g.Code).ToList();
        var members = await db.ParameterGroupMembers.AsNoTracking().Where(m => codes.Contains(m.GroupCode)).OrderBy(m => m.SortOrder).ToListAsync(ct);
        var groups = groupRows.Select(g => new { code = g.Code, title = g.Title, parameterCodes = members.Where(m => m.GroupCode == g.Code).Select(m => m.ParameterCode).ToList() }).ToList();
        return new
        {
            models, model,
            note = "These specifications apply to the model family. Recorded values appear alongside the source observations and earlier values stay in history.",
            groups, items,
        };
    }

    private async Task<List<object>> ItemsAsync(Guid modelId, string? onlyCode, CancellationToken ct)
    {
        var obsQuery = db.ParameterObservations.AsNoTracking().Include(o => o.Sources).Where(o => o.EquipmentModelId == modelId);
        if (onlyCode is not null) obsQuery = obsQuery.Where(o => o.ParameterCode == onlyCode);
        var observations = await obsQuery.ToListAsync(ct);
        var codes = observations.Select(o => o.ParameterCode).Distinct().ToList();
        var defQuery = db.ParameterDefinitions.AsNoTracking().Where(d => codes.Contains(d.Code) || d.EquipmentModelId == modelId);
        if (onlyCode is not null) defQuery = defQuery.Where(d => d.Code == onlyCode);
        var definitions = await defQuery.OrderBy(d => d.SortOrder).ThenBy(d => d.Code).ToListAsync(ct);
        var valQuery = db.ParameterValues.AsNoTracking().Where(v => v.ScopeType == "equipmentModel" && v.ScopeId == modelId);
        if (onlyCode is not null) valQuery = valQuery.Where(v => v.ParameterCode == onlyCode);
        var values = await valQuery.OrderByDescending(v => v.DecidedUtc).ToListAsync(ct);
        var actorIds = values.Select(v => v.DecidedByProfileId).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(p => actorIds.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        object ValueView(ParameterValue v) => new
        {
            id = v.Id, value = Raw(v.NumericValue, v.TextValue), unit = v.Unit, basis = v.Basis, reason = v.Reason, sourceNote = v.SourceNote,
            by = new { profileId = v.DecidedByProfileId, displayName = names.GetValueOrDefault(v.DecidedByProfileId, "Unknown profile") }, utc = v.DecidedUtc,
            supersededUtc = v.SupersededByValueId is { } next ? values.FirstOrDefault(x => x.Id == next)?.DecidedUtc : null,
        };
        return definitions.Select(d =>
        {
            var obs = observations.Where(o => o.ParameterCode == d.Code).OrderBy(o => o.DrawingNumber).ToList();
            var current = values.FirstOrDefault(v => v.ParameterCode == d.Code && v.IsCurrent);
            var distinct = SourceConflictRule.DistinctValues(obs);
            var basis = current is not null ? current.Basis : distinct == 1 ? "singleObservation" : distinct > 1 ? "unresolvedConflict" : "none";
            var shown = SourceConflictRule.Representative(obs);
            return (object)new
            {
                code = d.Code, label = d.Label, unit = d.Unit, use = d.Stage1Use, dataType = d.DataType, origin = d.Origin, condition = d.Condition, mechanismCode = d.MechanismCode,
                conflict = distinct > 1,
                effective = current is not null ? new { value = Raw(current.NumericValue, current.TextValue), unit = current.Unit, basis }
                    : distinct == 1 ? new { value = Raw(shown!.NumericValue, shown.TextValue), unit = shown.Unit, basis } : new { value = (object?)null, unit = d.Unit, basis },
                observations = obs.Select(o => new
                {
                    id = o.Id, value = Raw(o.NumericValue, o.TextValue), unit = o.Unit, condition = o.Condition, drawingNumber = o.DrawingNumber, pdfPage = o.PdfPage, verification = o.Verification,
                    sources = o.Sources.OrderBy(s => s.Ordinal).Select(s => new { documentNumber = s.DocumentNumber, pdfPage = s.PdfPage, locator = s.Locator }),
                }),
                current = current is null ? null : ValueView(current),
                history = values.Where(v => v.ParameterCode == d.Code && !v.IsCurrent).Select(ValueView).ToList(),
            };
        }).ToList();
    }

    public async Task<CommandOutcome> RecordAsync(ActorContext actor, RecordTechnicalValue body, CancellationToken ct)
    {
        var errors = new FieldErrors();
        if (body.ModelId is null) errors.Add("modelId", "Required.");
        if (string.IsNullOrWhiteSpace(body.ParameterCode)) errors.Add("parameterCode", "Required.");
        var value = Rules.CleanText(body.Value, ValueMax, out var ve);
        if (ve is not null) errors.Add("value", ve);
        else if (value is null) errors.Add("value", "Enter the value.");
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out var re);
        if (re is not null) errors.Add("reason", re);
        else if (reason is null) errors.Add("reason", "Enter the reason / technical decision reference.");
        var source = Rules.CleanText(body.SourceNote, SourceMax, out var se);
        if (se is not null) errors.Add("sourceNote", se);
        errors.ThrowIfAny();

        var model = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(m => m.Id == body.ModelId, ct) ?? throw EqProblemException.Validation("modelId", "Unknown model family.");
        var def = await db.ParameterDefinitions.AsNoTracking().SingleOrDefaultAsync(d => d.Code == body.ParameterCode, ct) ?? throw EqProblemException.NotFound("Unknown parameter.");
        var observations = await db.ParameterObservations.AsNoTracking().Where(o => o.ParameterCode == def.Code && o.EquipmentModelId == model.Id).ToListAsync(ct);
        if (observations.Count == 0 && def.EquipmentModelId != model.Id)
            throw EqProblemException.Unprocessable("parameter_not_in_model", "This parameter does not belong to the selected model family.");
        if (SourceConflictRule.IsConflict(observations))
            throw EqProblemException.Conflict("source_conflict", "The source observations of this parameter differ. Use the Admin source conflict decision to adjust it.");

        decimal? numeric = null; string? text = null;
        var numericType = def.DataType == "number" || (def.DataType != "text" && observations.Any(o => o.NumericValue is not null));
        if (numericType)
        {
            if (!decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var n)
                || Math.Abs(Math.Round(n, 4)) >= 100_000_000_000_000m)
                throw EqProblemException.Validation("value", "Enter a number in the stated unit.");
            numeric = Math.Round(n, 4);
        }
        else text = value;

        var current = await db.ParameterValues.SingleOrDefaultAsync(v => v.ParameterCode == def.Code && v.ScopeType == "equipmentModel" && v.ScopeId == model.Id && v.IsCurrent, ct);
        if (current?.Id != body.ExpectedCurrentValueId)
            throw EqProblemException.Conflict("version_conflict", "The value changed meanwhile. Reload to see the latest value, then decide again.");

        var now = clock.UtcNow;
        var row = new ParameterValue
        {
            Id = Guid.CreateVersion7(), ParameterCode = def.Code, ScopeType = "equipmentModel", ScopeId = model.Id, NumericValue = numeric, TextValue = text,
            Unit = def.Unit, Condition = def.Condition, Basis = ParameterBases.RecordedValue, Reason = reason!, SourceNote = source,
            DecidedByProfileId = actor.ProfileId, DecidedUtc = now, IsCurrent = true,
        };
        if (current is not null)
        {
            current.IsCurrent = false;
            current.SupersededByValueId = row.Id;
            await db.SaveChangesAsync(ct); // the filtered unique index allows one current value per scope
        }
        db.ParameterValues.Add(row);
        AuditLog.Add(db, actor, now, "parameter.record", "ParameterValue", row.Id.ToString(), null, reason: reason,
            before: current is null ? null : new { value = Value(current.NumericValue, current.TextValue), current.Unit, current.Basis, current.SourceNote },
            after: new { code = def.Code, model = model.Code, value = Value(numeric, text), row.Unit, row.Basis, sourceNote = source });
        await db.SaveChangesAsync(ct);
        var item = (await ItemsAsync(model.Id, def.Code, ct)).Single();
        return new CommandOutcome(201, new { id = row.Id, parameterCode = def.Code, superseded = current?.Id, item });
    }
}
