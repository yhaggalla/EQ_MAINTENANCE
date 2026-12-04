using System.Text.Json;

namespace Cict.EqMaintenance.Infrastructure.ReadModels;

/// <summary>
/// Repair-U2ae (U2-C64, D-544): QC workbook-list rows that are shown on an existing part of the QC scene (scene version 4)
/// instead of a list.* part of their own, for example the land / sea wheel brakes 01-08 on the bogie brakes and the oil changes on
/// their oil-point markers. The list is assets/reference/qc-model-part-aliases.json; a row is found by its Sub Assembly path and its
/// component identity (the stored workbook link, D-500), never by a display name. The list names the scene versions it was reviewed
/// against; moving a binding to a later version carries the alias mappings like any other Admin mapping (Repair-U2ad).
/// </summary>
internal static class QcModelPartAliases
{
    /// <param name="Row">The row of the part in the 03_12 QC list of one crane (1-341), as in docs/evidence/Repair-U2ae/placement-plan.csv.</param>
    internal sealed record Alias(int Row, string[] Path, string Node, string Reason)
    {
        /// <summary>The Admin mapping note the default binding writes (at most 500 characters).</summary>
        public string Note => $"Repair-U2ae alias (D-544): {Path[2]} / {Path[3]} (03_12 QC list row {Row}) is shown on model part {Node} ({Reason})";
    }

    private sealed record Document(string Scene, int[] Versions, Alias[] Aliases);

    private static readonly Lazy<Document> Source = new(Load);

    private static readonly Lazy<Dictionary<(string SubPath, string Identity), Alias>> ByLink = new(() => Source.Value.Aliases.ToDictionary(
        a => (ComponentHierarchy.PathKey(a.Path[..3]), ComponentHierarchy.Identity(a.Path[3]))));

    /// <summary>The aliases that apply to a scene version: the reviewed QC scene versions; empty for any other version or scene.</summary>
    internal static IReadOnlyDictionary<(string SubPath, string Identity), Alias> For(string sceneCode, int version) =>
        sceneCode == Source.Value.Scene && Source.Value.Versions.Contains(version) ? ByLink.Value : new Dictionary<(string, string), Alias>();

    internal static IReadOnlyList<Alias> All => Source.Value.Aliases;

    private static Document Load()
    {
        using var stream = typeof(QcModelPartAliases).Assembly.GetManifestResourceStream("Cict.EqMaintenance.QcModelPartAliases.json")
            ?? throw new InvalidOperationException("The QC model part alias list is missing.");
        var document = JsonSerializer.Deserialize<Document>(stream, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException("The QC model part alias list is empty.");
        if (document.Aliases.Any(a => a.Path.Length != 4 || string.IsNullOrWhiteSpace(a.Node)))
            throw new InvalidOperationException("A QC model part alias needs a four-level path and a node key.");
        return document;
    }
}
