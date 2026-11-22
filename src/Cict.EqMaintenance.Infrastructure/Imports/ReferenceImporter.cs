using System.Globalization;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record ReferenceImportReport(Guid BatchId, string Outcome, string SourceSha256, IReadOnlyDictionary<string, int> Counts, IReadOnlyList<ImportItem> Items);

/// <summary>
/// Explicit reference imports (DATA_CONTRACT s12). Equipment types: the three initial types as reference data with no fleet facts.
/// Parameters: the drawing-family observations of major-parameters.json, the project-authored supplementary files and the
/// component groups, attached only to the CICT-J526A-STS model family (created as draft when absent). They never create equipment,
/// statuses, installations or jobs and never assign the family to any equipment item (SRC06). Conflicting observations stay
/// side by side without a chosen value (gantry speed 46 vs 45.5 m/min, U-01). Repeat imports are no-ops.
/// </summary>
public sealed class ReferenceImporter(EqDbContext db, IClock clock)
{
    public const string FamilyCode = "CICT-J526A-STS";

    /// <summary>The three initial types (DATA_CONTRACT s3.2). Names as reviewed in the U1 prototype; no counts or fleet facts.</summary>
    public static readonly IReadOnlyList<(string Code, string Name, int Sort)> InitialTypes =
    [
        ("QC", "Quay crane (QC)", 10),
        ("RTG", "Rail/rubber-tyred gantry (RTG)", 20),
        ("ES", "ES", 30),
    ];

    public async Task<ReferenceImportReport> ImportEquipmentTypesAsync(string runBy, CancellationToken ct)
    {
        var started = clock.UtcNow;
        var items = new List<ImportItem>();
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            items.Clear();
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var existing = await db.EquipmentTypes.ToDictionaryAsync(t => t.Code, StringComparer.Ordinal, ct);
            foreach (var (code, name, sort) in InitialTypes)
            {
                if (existing.ContainsKey(code)) { items.Add(new(code, "type", "unchanged")); continue; }
                var t = new EquipmentType { Id = Guid.CreateVersion7(), Code = code, Name = name, IsActive = true, SortOrder = sort, Origin = DataOrigins.ReferenceImport };
                db.EquipmentTypes.Add(t);
                AuditLog.Add(db, null, clock.UtcNow, "equipmentType.import", "EquipmentType", t.Id.ToString(), after: new { t.Code, t.Name });
                items.Add(new(code, "type", "created"));
            }
            var report = await FinishAsync("equipmentTypes", "built-in initial types (QC, RTG, ES)", Hashing.Sha256Hex(Json.Serialize(InitialTypes.Select(t => new[] { t.Code, t.Name }))), started, runBy, items, ct);
            await tx.CommitAsync(ct);
            return report;
        });
    }

    private sealed record ObservationIn(string Code, decimal? Number, string? Text, string? Unit, string? Condition, string Verification, IReadOnlyList<(string Doc, int? Page, string? Locator)> Sources);

    public async Task<ReferenceImportReport> ImportParametersAsync(string majorParametersPath, string componentParametersPath, string supplementaryPath,
        string? manifestPath, string runBy, CancellationToken ct)
    {
        var started = clock.UtcNow;
        var majorBytes = await File.ReadAllBytesAsync(majorParametersPath, ct);
        var componentBytes = await File.ReadAllBytesAsync(componentParametersPath, ct);
        var supplementaryBytes = await File.ReadAllBytesAsync(supplementaryPath, ct);
        var sha = Hashing.Sha256Hex(Hashing.Sha256Hex(majorBytes) + Hashing.Sha256Hex(componentBytes) + Hashing.Sha256Hex(supplementaryBytes));
        HashSet<string>? manifestKeys = null;
        if (manifestPath is not null && File.Exists(manifestPath))
        {
            using var manifest = JsonDocument.Parse(await File.ReadAllBytesAsync(manifestPath, ct));
            manifestKeys = manifest.RootElement.GetProperty("nodes").EnumerateArray().Select(n => n.GetProperty("key").GetString()!).ToHashSet(StringComparer.Ordinal);
        }

        var definitions = new List<ParameterDefinition>();
        var observations = new List<ObservationIn>();
        var groups = new List<(string Code, string Title, int Sort, List<string> Members, List<string> Areas, List<string> Nodes)>();

        using (var major = JsonDocument.Parse(majorBytes))
        {
            var root = major.RootElement;
            if (root.GetProperty("modelFamilyReference").GetString() != FamilyCode) throw new ImportRefusedException("Refused: major-parameters.json names another model family.");
            if (root.TryGetProperty("overallCraneHeight", out var oh) && oh.ValueKind != JsonValueKind.Null)
                throw new ImportRefusedException("Refused: the reference data must not define an overall crane height.");
            var sort = 0;
            foreach (var p in root.GetProperty("parameters").EnumerateArray())
            {
                var code = p.GetProperty("code").GetString()!;
                var unit = OptString(p, "unit");
                var condition = OptString(p, "condition");
                var verification = p.GetProperty("verification").GetString()!;
                sort += 10;
                var isNumber = true;
                if (p.TryGetProperty("observations", out var obs))
                {
                    foreach (var o in obs.EnumerateArray())
                    {
                        var (n, t) = Value(o.GetProperty("value"));
                        isNumber &= n is not null;
                        observations.Add(new(code, n, t, unit, OptString(o, "condition") ?? condition, OptString(o, "verification") ?? verification,
                            [(o.GetProperty("drawingNumber").GetString()!, o.GetProperty("pdfPage").GetInt32(), null)]));
                    }
                }
                else
                {
                    var (n, t) = Value(p.GetProperty("value"));
                    isNumber = n is not null;
                    var src = p.GetProperty("source");
                    observations.Add(new(code, n, t, unit, condition, verification, [(src.GetProperty("drawingNumber").GetString()!, src.GetProperty("pdfPage").GetInt32(), null)]));
                }
                definitions.Add(new ParameterDefinition
                {
                    Code = code, Label = p.GetProperty("label").GetString()!, Unit = unit, DataType = isNumber ? "number" : "text",
                    Stage1Use = p.GetProperty("stage1Use").GetString()!, SortOrder = sort, Origin = DataOrigins.ReferenceImport, Condition = condition,
                });
            }
        }

        foreach (var bytes in new[] { componentBytes, supplementaryBytes })
        {
            using var doc = JsonDocument.Parse(bytes);
            var root = doc.RootElement;
            if (root.GetProperty("equipmentModelCode").GetString() != FamilyCode) throw new ImportRefusedException("Refused: a supplementary file names another model family.");
            var sort = 1000 + definitions.Count * 10;
            if (root.TryGetProperty("definitions", out var defs))
                foreach (var d in defs.EnumerateArray())
                {
                    sort += 10;
                    definitions.Add(new ParameterDefinition
                    {
                        Code = d.GetProperty("code").GetString()!, Label = d.GetProperty("label").GetString()!, Unit = OptString(d, "unit"),
                        DataType = d.GetProperty("dataType").GetString()!, Stage1Use = d.GetProperty("use").GetString()!, SortOrder = sort,
                        Origin = DataOrigins.ComponentReference, Condition = OptString(d, "condition"),
                    });
                }
            foreach (var o in root.GetProperty("observations").EnumerateArray())
            {
                var (n, t) = Value(o.GetProperty("value"));
                var sources = o.GetProperty("sources").EnumerateArray()
                    .Select(s => (s.GetProperty("document").GetString()!, s.TryGetProperty("page", out var pg) && pg.ValueKind == JsonValueKind.Number ? (int?)pg.GetInt32() : null, OptString(s, "locator")))
                    .ToList();
                observations.Add(new(o.GetProperty("parameterCode").GetString()!, n, t, OptString(o, "unit"), OptString(o, "condition"), o.GetProperty("verification").GetString()!, sources));
            }
            if (root.TryGetProperty("groups", out var gs))
                foreach (var g in gs.EnumerateArray())
                    groups.Add((g.GetProperty("code").GetString()!, g.GetProperty("title").GetString()!, g.GetProperty("sortOrder").GetInt32(),
                        g.GetProperty("parameterCodes").EnumerateArray().Select(x => x.GetString()!).ToList(),
                        g.TryGetProperty("areas", out var a) ? a.EnumerateArray().Select(x => x.GetString()!).ToList() : [],
                        g.TryGetProperty("nodeKeys", out var nk) ? nk.EnumerateArray().Select(x => x.GetString()!).ToList() : []));
        }

        // Source checks before writing anything.
        var defCodes = definitions.Select(d => d.Code).ToList();
        if (defCodes.Distinct(StringComparer.Ordinal).Count() != defCodes.Count) throw new ImportRefusedException("Refused: duplicate parameter definition codes in the sources.");
        if (defCodes.Any(c => c.Contains("overall", StringComparison.OrdinalIgnoreCase))) throw new ImportRefusedException("Refused: no overall-height parameter exists in the reference data.");
        var known = defCodes.ToHashSet(StringComparer.Ordinal);
        var unknownObs = observations.Where(o => !known.Contains(o.Code)).Select(o => o.Code).Distinct().ToList();
        if (unknownObs.Count > 0) throw new ImportRefusedException("Refused: observations for undefined parameters: " + string.Join(", ", unknownObs));
        foreach (var g in groups)
        {
            var missing = g.Members.Where(m => !known.Contains(m)).ToList();
            if (missing.Count > 0) throw new ImportRefusedException($"Refused: group {g.Code} names undefined parameters.");
            if (manifestKeys is not null)
            {
                var badNodes = g.Nodes.Where(k => !manifestKeys.Contains(k)).Concat(g.Areas.Where(a => !manifestKeys.Contains("container." + a))).ToList();
                if (badNodes.Count > 0) throw new ImportRefusedException($"Refused: group {g.Code} targets keys that are not in the model manifest: {string.Join(", ", badNodes)}");
            }
        }
        var total = definitions.Single(d => d.Code == "total-lift-height");
        if (total.Condition != "Not overall crane height") throw new ImportRefusedException("Refused: total-lift-height must carry the condition 'Not overall crane height'.");

        var items = new List<ImportItem>();
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            items.Clear();
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var now = clock.UtcNow;
            var qc = await db.EquipmentTypes.SingleOrDefaultAsync(t => t.Code == "QC", ct)
                ?? throw new ImportRefusedException("Refused: equipment type QC does not exist (run import-equipment-types first).");
            var model = await db.EquipmentModels.SingleOrDefaultAsync(m => m.Code == FamilyCode, ct);
            if (model is null)
            {
                model = new EquipmentModel
                {
                    Id = Guid.CreateVersion7(), Code = FamilyCode, Name = "CICT 12 STS crane drawing family (J526A)", EquipmentTypeId = qc.Id,
                    Description = "Drawing family of the original CICT 12 STS crane as-built set. Reference data only: no equipment is associated by import.",
                    Status = ModelStatuses.Draft, TemplateRevision = 0, Origin = DataOrigins.ReferenceImport,
                };
                db.EquipmentModels.Add(model);
                AuditLog.Add(db, null, now, "equipmentModel.import", "EquipmentModel", model.Id.ToString(), after: new { model.Code, model.Status });
                items.Add(new(FamilyCode, "model", "created", "draft, no equipment association"));
            }
            else if (model.EquipmentTypeId != qc.Id) throw new ImportRefusedException("Refused: CICT-J526A-STS exists with another equipment type.");
            else items.Add(new(FamilyCode, "model", "unchanged"));

            var batch = new ReferenceImportBatch
            {
                Id = Guid.CreateVersion7(), Kind = "parameters", SourceName = "major-parameters.json + qc-component-parameters.json + source-map-observations.json",
                SourceSha256 = sha, Outcome = "noChange", StartedUtc = started, CompletedUtc = started, RunBy = runBy, ReportJson = "{}",
            };
            db.ReferenceImportBatches.Add(batch);
            await db.SaveChangesAsync(ct);

            var existingDefs = await db.ParameterDefinitions.ToDictionaryAsync(d => d.Code, StringComparer.Ordinal, ct);
            foreach (var d in definitions)
            {
                if (existingDefs.TryGetValue(d.Code, out var cur))
                {
                    var same = cur.Label == d.Label && cur.Unit == d.Unit && cur.DataType == d.DataType && cur.Stage1Use == d.Stage1Use && cur.Condition == d.Condition && cur.Origin == d.Origin;
                    items.Add(new(d.Code, "definition", same ? "unchanged" : "conflict", same ? null : "source_definition_differs: reference definitions are fixed; review the source"));
                    continue;
                }
                db.ParameterDefinitions.Add(d);
                items.Add(new(d.Code, "definition", "created"));
            }
            await db.SaveChangesAsync(ct);

            var existingKeys = (await db.ParameterObservations.Select(o => o.ObservationKey).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
            var createdObs = 0;
            foreach (var o in observations)
            {
                var key = ObservationKey(FamilyCode, o);
                if (!existingKeys.Add(key)) continue;
                var first = o.Sources[0];
                db.ParameterObservations.Add(new ParameterObservation
                {
                    Id = Guid.CreateVersion7(), ParameterCode = o.Code, EquipmentModelId = model.Id, NumericValue = o.Number, TextValue = o.Text,
                    Unit = o.Unit ?? definitions.Single(d => d.Code == o.Code).Unit, Condition = o.Condition, DrawingNumber = first.Doc, PdfPage = first.Page,
                    Verification = o.Verification, ObservationKey = key, ImportBatchId = batch.Id, ObservedBy = DataOrigins.ReferenceImport, RecordedUtc = now,
                    Sources = [.. o.Sources.Select((s, i) => new ParameterObservationSource { Ordinal = i + 1, DocumentNumber = s.Doc, PdfPage = s.Page, Locator = s.Locator })],
                });
                createdObs++;
            }
            if (createdObs > 0) items.Add(new("observations", "observation", "created", createdObs.ToString(CultureInfo.InvariantCulture)));

            var existingGroups = await db.ParameterGroups.Select(g => g.Code).ToListAsync(ct);
            var createdGroups = 0;
            foreach (var g in groups.Where(g => !existingGroups.Contains(g.Code)))
            {
                db.ParameterGroups.Add(new ParameterGroup { Code = g.Code, EquipmentModelId = model.Id, Title = g.Title, SortOrder = g.Sort, Origin = DataOrigins.ComponentReference });
                db.ParameterGroupMembers.AddRange(g.Members.Distinct().Select((m, i) => new ParameterGroupMember { GroupCode = g.Code, ParameterCode = m, SortOrder = i + 1 }));
                db.ParameterGroupTargets.AddRange(g.Areas.Distinct().Select(a => new ParameterGroupTarget { GroupCode = g.Code, TargetType = "area", TargetKey = a }));
                db.ParameterGroupTargets.AddRange(g.Nodes.Distinct().Select(n => new ParameterGroupTarget { GroupCode = g.Code, TargetType = "node", TargetKey = n }));
                createdGroups++;
            }
            if (createdGroups > 0) items.Add(new("groups", "group", "created", createdGroups.ToString(CultureInfo.InvariantCulture)));
            await db.SaveChangesAsync(ct);

            var report = await FinishBatchAsync(batch, items, ct);
            await tx.CommitAsync(ct);
            return report;
        });
    }

    public static string ObservationKey(string family, string code, decimal? number, string? text, string? unit, string? condition, IEnumerable<(string Doc, int? Page, string? Locator)> sources) =>
        Hashing.Sha256Hex(Json.Serialize(new object?[]
        {
            family, code, number?.ToString("0.####", CultureInfo.InvariantCulture), text, unit, condition,
            sources.Select(s => new object?[] { s.Doc, s.Page, s.Locator }).ToArray(),
        }));

    private static string ObservationKey(string family, ObservationIn o) => ObservationKey(family, o.Code, o.Number, o.Text, o.Unit, o.Condition, o.Sources);

    private async Task<ReferenceImportReport> FinishAsync(string kind, string sourceName, string sha, DateTime started, string runBy, List<ImportItem> items, CancellationToken ct)
    {
        var batch = new ReferenceImportBatch { Id = Guid.CreateVersion7(), Kind = kind, SourceName = sourceName, SourceSha256 = sha, StartedUtc = started, RunBy = runBy, ReportJson = "{}", Outcome = "noChange" };
        db.ReferenceImportBatches.Add(batch);
        return await FinishBatchAsync(batch, items, ct);
    }

    private async Task<ReferenceImportReport> FinishBatchAsync(ReferenceImportBatch batch, List<ImportItem> items, CancellationToken ct)
    {
        var counts = items.GroupBy(i => i.Action).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var conflicts = items.Count(i => i.Action == "conflict");
        var changed = items.Any(i => i.Action == "created" || i.Action == "updated");
        batch.Outcome = conflicts > 0 ? "conflicts" : changed ? "applied" : "noChange";
        batch.CompletedUtc = clock.UtcNow;
        var report = new ReferenceImportReport(batch.Id, batch.Outcome, batch.SourceSha256, counts, [.. items]);
        batch.ReportJson = Json.Serialize(report);
        AuditLog.Add(db, null, clock.UtcNow, "import." + batch.Kind, "ReferenceImportBatch", batch.Id.ToString(), after: new { batch.Outcome, counts });
        await db.SaveChangesAsync(ct);
        return report;
    }

    private static string? OptString(JsonElement e, string name) =>
        e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String && p.GetString()!.Length > 0 ? p.GetString() : null;

    private static (decimal? Number, string? Text) Value(JsonElement v) => v.ValueKind switch
    {
        JsonValueKind.Number => (v.GetDecimal(), null),
        JsonValueKind.String => (null, v.GetString()),
        _ => throw new ImportRefusedException("Refused: observation values must be numbers or strings."),
    };
}
