using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed class ImportRefusedException(string message) : Exception(message);

public sealed record ImportItem(string Code, string Level, string Action, string? Detail = null);

public sealed record MechanismImportReport(
    Guid BatchId, string Outcome, string SourceSha256, int Created, int Updated, int Unchanged, int Conflicts,
    IReadOnlyList<ImportItem> Items, int ReferenceMainCount, int ReferenceSubCount, int ReferenceActiveSubCount);

/// <summary>
/// Explicit, idempotent import of the approved mechanism catalogue (DATA_CONTRACT s3.1 C1, s12 import-mechanisms; ADM05).
/// Before writing it verifies the source checksum and the Master-control invariants (16 main, 43 sub, 41 active, 048/063 reserved
/// and inactive, no main 10, string codes, 061 Spreader, 062 Headblock). Per code: missing -> create; unchanged -> no-op; source
/// changed with no Admin edit since the last import -> update; Admin-edited and source differs -> conflict, nothing changed,
/// unless the operator passes an explicit per-code resolution (keep-admin or take-source). Parent codes are never changed.
/// Runs only from the AdminCli or tests; never at startup.
/// </summary>
public sealed class MechanismImporter(EqDbContext db, IClock clock)
{
    public const string KeepAdmin = "keep-admin";
    public const string TakeSource = "take-source";

    private sealed record SourceMain(string Code, string Name, bool Active);

    private sealed record SourceSub(string Code, string MainCode, string? Name, string? SourceName, string? Description,
        bool Active, bool Reserved, int? SourceLine, string NameDecision);

    public async Task<MechanismImportReport> ImportAsync(string approvedJsonPath, string originalTextPath,
        IReadOnlyDictionary<string, string>? resolutions, string runBy, CancellationToken ct)
    {
        resolutions ??= new Dictionary<string, string>();
        foreach (var (code, r) in resolutions)
            if (r is not (KeepAdmin or TakeSource)) throw new ImportRefusedException($"Resolution for {code} must be {KeepAdmin} or {TakeSource}.");

        var started = clock.UtcNow;
        var jsonBytes = await File.ReadAllBytesAsync(approvedJsonPath, ct);
        var originalSha = Hashing.Sha256Hex(await File.ReadAllBytesAsync(originalTextPath, ct));
        var (mains, subs, declaredSha) = Parse(jsonBytes);
        if (!string.Equals(declaredSha, originalSha, StringComparison.OrdinalIgnoreCase))
            throw new ImportRefusedException("Refused: the checksum of mechanisms-original.txt does not match sourceSha256 in the approved JSON.");
        Verify(mains, subs);
        var sourceSha = Hashing.Sha256Hex(jsonBytes);

        var items = new List<ImportItem>();
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            items.Clear();
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var now = clock.UtcNow;
            var dbMains = await db.MainMechanismDefinitions.ToDictionaryAsync(m => m.Code, StringComparer.Ordinal, ct);
            var dbSubs = await db.SubMechanismDefinitions.ToDictionaryAsync(s => s.Code, StringComparer.Ordinal, ct);

            foreach (var m in mains)
            {
                var sourceHash = MainHash(m.Name, null, m.Name, m.Active);
                if (!dbMains.TryGetValue(m.Code, out var row))
                {
                    row = new MainMechanismDefinition
                    {
                        Id = Guid.CreateVersion7(), Code = m.Code, Name = m.Name, SourceName = m.Name, IsActive = m.Active,
                        Origin = DataOrigins.ReferenceImport, ImportedValuesHash = sourceHash,
                    };
                    db.MainMechanismDefinitions.Add(row);
                    dbMains[m.Code] = row;
                    items.Add(new(m.Code, "main", "created"));
                    AuditLog.Add(db, null, now, "catalog.main.import", "MainMechanismDefinition", row.Id.ToString(), after: Snapshot(row));
                    continue;
                }
                Decide(items, m.Code, "main", row.Origin, row.ImportedValuesHash, MainHash(row.Name, row.Description, row.SourceName, row.IsActive), sourceHash, resolutions,
                    apply: () =>
                    {
                        var before = Snapshot(row);
                        row.Name = m.Name; row.SourceName = m.Name; row.Description = null; row.IsActive = m.Active; row.ImportedValuesHash = sourceHash;
                        AuditLog.Add(db, null, now, "catalog.main.import", "MainMechanismDefinition", row.Id.ToString(), before: before, after: Snapshot(row));
                    },
                    keep: () => row.ImportedValuesHash = sourceHash);
            }
            await db.SaveChangesAsync(ct);

            foreach (var s in subs)
            {
                var sourceHash = SubHash(s.Name, s.Description, s.SourceName, s.Active, s.Reserved);
                var parent = dbMains[s.MainCode];
                if (!dbSubs.TryGetValue(s.Code, out var row))
                {
                    row = new SubMechanismDefinition
                    {
                        Id = Guid.CreateVersion7(), Code = s.Code, MainDefinitionId = parent.Id, Name = s.Name, SourceName = s.SourceName,
                        Description = s.Description, SourceDescription = s.Description, NameDecision = s.NameDecision,
                        IsActive = s.Active, IsReserved = s.Reserved, Origin = DataOrigins.ReferenceImport, ImportedValuesHash = sourceHash,
                        SourceLine = s.SourceLine,
                    };
                    db.SubMechanismDefinitions.Add(row);
                    items.Add(new(s.Code, "sub", "created"));
                    AuditLog.Add(db, null, now, "catalog.sub.import", "SubMechanismDefinition", row.Id.ToString(), after: Snapshot(row, s.MainCode));
                    continue;
                }
                if (row.MainDefinitionId != parent.Id)
                {
                    // Parents never change (C2): report and leave the row untouched whatever resolution was passed.
                    items.Add(new(s.Code, "sub", "conflict", "parent_changed: the source names another main mechanism; parents are immutable"));
                    continue;
                }
                Decide(items, s.Code, "sub", row.Origin, row.ImportedValuesHash, SubHash(row.Name, row.Description, row.SourceName, row.IsActive, row.IsReserved), sourceHash, resolutions,
                    apply: () =>
                    {
                        var before = Snapshot(row, s.MainCode);
                        row.Name = s.Name; row.SourceName = s.SourceName; row.Description = s.Description; row.SourceDescription = s.Description;
                        row.IsActive = s.Active; row.IsReserved = s.Reserved; row.NameDecision = s.NameDecision; row.SourceLine = s.SourceLine;
                        row.ImportedValuesHash = sourceHash;
                        AuditLog.Add(db, null, now, "catalog.sub.import", "SubMechanismDefinition", row.Id.ToString(), before: before, after: Snapshot(row, s.MainCode));
                    },
                    keep: () => row.ImportedValuesHash = sourceHash);
            }
            await db.SaveChangesAsync(ct);

            // Post-condition: the reference rows still satisfy C1 (Admin-added definitions never count).
            var refMains = await db.MainMechanismDefinitions.CountAsync(m => m.Origin == DataOrigins.ReferenceImport, ct);
            var refSubs = await db.SubMechanismDefinitions.CountAsync(m => m.Origin == DataOrigins.ReferenceImport, ct);
            var refActive = await db.SubMechanismDefinitions.CountAsync(m => m.Origin == DataOrigins.ReferenceImport && m.IsActive, ct);
            if (refMains != CatalogueRules.ReferenceMainCount || refSubs != CatalogueRules.ReferenceSubCount)
                throw new ImportRefusedException($"Refused: after import the reference catalogue would hold {refMains} main / {refSubs} sub definitions.");
            if (await db.MainMechanismDefinitions.AnyAsync(m => m.Code == "10", ct))
                throw new ImportRefusedException("Refused: main code 10 must not exist.");

            var created = items.Count(i => i.Action == "created");
            var updated = items.Count(i => i.Action is "updated" or "resolved-take-source");
            var conflicts = items.Count(i => i.Action == "conflict");
            var unchanged = items.Count(i => i.Action is "unchanged" or "unchanged-admin-edited" or "resolved-keep-admin");
            var outcome = conflicts > 0 ? "conflicts" : created + updated == 0 ? "noChange" : "applied";
            var batch = new ReferenceImportBatch
            {
                Id = Guid.CreateVersion7(), Kind = "mechanisms", SourceName = "documents/prompt-pack/reference/mechanisms-approved.json",
                SourceSha256 = sourceSha, Outcome = outcome, StartedUtc = started, CompletedUtc = clock.UtcNow, RunBy = runBy,
            };
            var report = new MechanismImportReport(batch.Id, outcome, sourceSha, created, updated, unchanged, conflicts, [.. items], refMains, refSubs, refActive);
            batch.ReportJson = Json.Serialize(report);
            db.ReferenceImportBatches.Add(batch);
            AuditLog.Add(db, null, clock.UtcNow, "import.mechanisms", "ReferenceImportBatch", batch.Id.ToString(),
                after: new { outcome, created, updated, unchanged, conflicts, sourceSha256 = sourceSha });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return report;
        });
    }

    private static void Decide(List<ImportItem> items, string code, string level, string origin, string? importedHash, string currentHash, string sourceHash,
        IReadOnlyDictionary<string, string> resolutions, Action apply, Action keep)
    {
        if (origin != DataOrigins.ReferenceImport)
        {
            items.Add(new(code, level, "conflict", "admin_defined_code: an Admin-added definition already uses this code"));
            return;
        }
        if (currentHash == sourceHash) { items.Add(new(code, level, "unchanged")); return; }
        var adminEdited = currentHash != importedHash;
        if (!adminEdited) { apply(); items.Add(new(code, level, "updated")); return; }
        if (importedHash == sourceHash) { items.Add(new(code, level, "unchanged-admin-edited", "Admin edit kept; the source is unchanged since the last import")); return; }
        if (resolutions.TryGetValue(code, out var r))
        {
            if (r == TakeSource) { apply(); items.Add(new(code, level, "resolved-take-source")); }
            else { keep(); items.Add(new(code, level, "resolved-keep-admin")); }
            return;
        }
        items.Add(new(code, level, "conflict", "admin_edited: the source changed after an Admin edit; pass keep-admin or take-source for this code"));
    }

    private static object Snapshot(MainMechanismDefinition m) => new { m.Code, m.Name, m.Description, m.SourceName, active = m.IsActive, m.Origin };

    private static object Snapshot(SubMechanismDefinition s, string mainCode) =>
        new { s.Code, mainCode, s.Name, s.SourceName, s.Description, active = s.IsActive, reserved = s.IsReserved, s.NameDecision, s.Origin };

    public static string MainHash(string name, string? description, string? sourceName, bool active) =>
        Hashing.Sha256Hex(Json.Serialize(new object?[] { "main", name, description, sourceName, active }));

    public static string SubHash(string? name, string? description, string? sourceName, bool active, bool reserved) =>
        Hashing.Sha256Hex(Json.Serialize(new object?[] { "sub", name, description, sourceName, active, reserved }));

    private static (List<SourceMain> Mains, List<SourceSub> Subs, string DeclaredSha) Parse(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.GetProperty("schemaVersion").GetInt32() != 1) throw new ImportRefusedException("Refused: unsupported schemaVersion.");
        if (root.GetProperty("codeStorage").GetString() != "string") throw new ImportRefusedException("Refused: codes must be stored as strings.");
        static string Str(JsonElement e, string name)
        {
            var p = e.GetProperty(name);
            if (p.ValueKind != JsonValueKind.String) throw new ImportRefusedException($"Refused: {name} must be a JSON string (codes are strings).");
            return p.GetString()!;
        }
        static string? OptStr(JsonElement e, string name) =>
            e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String && p.GetString()!.Length > 0 ? p.GetString() : null;

        var mains = root.GetProperty("mainMechanisms").EnumerateArray()
            .Select(m => new SourceMain(Str(m, "code"), Str(m, "name"), m.GetProperty("active").GetBoolean())).ToList();
        var subs = root.GetProperty("subMechanisms").EnumerateArray().Select(s => new SourceSub(
            Str(s, "code"), Str(s, "mainCode"), OptStr(s, "name"), OptStr(s, "sourceName"), OptStr(s, "description"),
            s.GetProperty("active").GetBoolean(), s.GetProperty("reserved").GetBoolean(),
            s.TryGetProperty("sourceLine", out var l) && l.ValueKind == JsonValueKind.Number ? l.GetInt32() : null,
            Str(s, "nameDecision"))).ToList();

        var counts = root.GetProperty("counts");
        if (counts.GetProperty("main").GetInt32() != mains.Count || counts.GetProperty("subTotal").GetInt32() != subs.Count)
            throw new ImportRefusedException("Refused: the declared counts do not match the lists.");
        var unassigned = root.GetProperty("unassignedMainCodes").EnumerateArray().Select(x => x.GetString()).ToList();
        if (!unassigned.SequenceEqual(CatalogueRules.UnassignedMainCodes)) throw new ImportRefusedException("Refused: unassignedMainCodes must be exactly [\"10\"].");
        var reserved = root.GetProperty("reservedInactiveSubCodes").EnumerateArray().Select(x => x.GetString()).ToList();
        if (!reserved.SequenceEqual(CatalogueRules.ReservedSubCodes)) throw new ImportRefusedException("Refused: reservedInactiveSubCodes must be exactly 048 and 063.");
        return (mains, subs, root.GetProperty("sourceSha256").GetString() ?? "");
    }

    private static void Verify(List<SourceMain> mains, List<SourceSub> subs)
    {
        void Require(bool ok, string message) { if (!ok) throw new ImportRefusedException("Refused: " + message); }
        Require(mains.Count == CatalogueRules.ReferenceMainCount, $"expected {CatalogueRules.ReferenceMainCount} main codes, found {mains.Count}.");
        Require(subs.Count == CatalogueRules.ReferenceSubCount, $"expected {CatalogueRules.ReferenceSubCount} subcodes, found {subs.Count}.");
        Require(subs.Count(s => s.Active) == CatalogueRules.ReferenceActiveSubCount, "expected 41 active subcodes.");
        Require(mains.All(m => Rules.IsMainCode(m.Code)) && subs.All(s => Rules.IsSubCode(s.Code)), "codes must be two/three digit strings.");
        Require(mains.Select(m => m.Code).Distinct().Count() == mains.Count && subs.Select(s => s.Code).Distinct().Count() == subs.Count, "codes must be unique.");
        Require(mains.All(m => m.Code != "10"), "main code 10 must not appear.");
        var mainCodes = mains.Select(m => m.Code).ToHashSet(StringComparer.Ordinal);
        Require(subs.All(s => mainCodes.Contains(s.MainCode) && s.Code.StartsWith(s.MainCode, StringComparison.Ordinal)), "every subcode must belong to its listed main code.");
        var reserved = subs.Where(s => s.Reserved).Select(s => s.Code).Order(StringComparer.Ordinal).ToList();
        Require(reserved.SequenceEqual(CatalogueRules.ReservedSubCodes), "exactly 048 and 063 must be reserved.");
        Require(subs.Where(s => s.Reserved).All(s => !s.Active && s.Name is null), "reserved subcodes must be inactive and unnamed.");
        foreach (var (code, name) in CatalogueRules.LockedNames)
            Require(subs.Single(s => s.Code == code).Name == name, $"{code} must be named {name}.");
        Require(subs.All(s => NameDecisions.All.Contains(s.NameDecision)), "unknown nameDecision value.");
        foreach (var code in new[] { "015", "024", "033" }) Require(subs.Any(s => s.Code == code), $"{code} must be a separate definition.");
    }
}
