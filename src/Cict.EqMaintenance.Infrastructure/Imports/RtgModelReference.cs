using System.Text.Json;
using System.Text.RegularExpressions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;

namespace Cict.EqMaintenance.Infrastructure.Imports;

/// <summary>The source-qualified RTG sheet shipped with workbench revision 2.8.</summary>
public static partial class RtgModelReference
{
    public const string FamilyCode = "CICT-ZP12-1874-RTG-PROVISIONAL";
    public const string SceneCode = "cict-zp12-1874-rtg-provisional";
    public const string Directory = "artifacts/models/" + SceneCode + "/1";
    private const string Specifications = "technical-specifications.json";

    internal sealed record Specification(string Code, string? Mechanism, string Label, string Value, string Qualifier, string Document, int? Page, string? Photo);

    internal static async Task<List<Specification>> ReadAsync(string directory, byte[] manifest, CancellationToken ct)
    {
        using var checksumFile = JsonDocument.Parse(await File.ReadAllBytesAsync(Path.Combine(directory, "checksums.json"), ct));
        var checksums = checksumFile.RootElement.GetProperty("files");
        var bytes = await File.ReadAllBytesAsync(Path.Combine(directory, Specifications), ct);
        foreach (var (name, data) in new[] { ("manifest.json", manifest), (Specifications, bytes) })
        {
            var checksum = checksums.GetProperty(name);
            if (checksum.GetProperty("bytes").GetInt64() != data.LongLength || checksum.GetProperty("sha256").GetString() != Hashing.Sha256Hex(data))
                throw new ImportRefusedException($"Refused: RTG {name} differs from the source checksum register.");
        }

        using var sheet = JsonDocument.Parse(bytes);
        var result = new List<Specification>();
        foreach (var group in sheet.RootElement.EnumerateObject().OrderBy(g => g.Name == "equipment" ? "" : g.Name, StringComparer.Ordinal))
        foreach (var row in group.Value.EnumerateArray())
        {
            var label = row.GetProperty("label").GetString()!;
            var code = $"rtg-{group.Name}-{Separators().Replace(label.ToLowerInvariant(), "-").Trim('-')}";
            var source = row.GetProperty("source");
            result.Add(new(code, group.Name == "equipment" ? null : group.Name, label, row.GetProperty("value").GetString()!,
                row.GetProperty("qualifier").GetString()!, source.GetProperty("document").GetString()!,
                source.TryGetProperty("pdfPage", out var page) && page.ValueKind == JsonValueKind.Number ? page.GetInt32() : null,
                source.TryGetProperty("photo", out var photo) ? photo.GetString() : null));
        }
        if (result.Count == 0 || result.Any(x => x.Code.Length > 64) || result.Select(x => x.Code).Distinct().Count() != result.Count)
            throw new ImportRefusedException("Refused: the RTG technical sheet has missing or invalid specification keys.");
        return result;
    }

    internal static void AddObservations(EqDbContext db, IReadOnlyList<Specification> rows, Guid modelId, Guid batchId, DateTime now)
    {
        for (var index = 0; index < rows.Count; index++)
        {
            var row = rows[index];
            db.ParameterDefinitions.Add(new ParameterDefinition
            {
                Code = row.Code, Label = row.Label, DataType = "text", Stage1Use = "technical",
                SortOrder = 5000 + index, EquipmentModelId = modelId, Origin = DataOrigins.ReferenceImport, MechanismCode = row.Mechanism,
            });
            var locator = (row.Document, row.Page, row.Photo);
            db.ParameterObservations.Add(new ParameterObservation
            {
                Id = Guid.CreateVersion7(), ParameterCode = row.Code, EquipmentModelId = modelId, TextValue = row.Value,
                Condition = row.Qualifier, DrawingNumber = row.Photo is null ? row.Document : $"{row.Document} {row.Photo}", PdfPage = row.Page,
                Verification = "Draft model", ObservationKey = ReferenceImporter.ObservationKey(FamilyCode, row.Code, null, row.Value, null, row.Qualifier, [locator]),
                ImportBatchId = batchId, ObservedBy = DataOrigins.ReferenceImport, RecordedUtc = now,
                Sources = [new ParameterObservationSource { Ordinal = 1, DocumentNumber = row.Document, PdfPage = row.Page, Locator = row.Photo }],
            });
        }
    }

    [GeneratedRegex("[^a-z0-9]+", RegexOptions.CultureInvariant)]
    private static partial Regex Separators();
}
