namespace Cict.EqMaintenance.Domain.Audit;

/// <summary>
/// One explicit reference import, fixture seed or scene registration run (DATA_CONTRACT s12). Keeps the source checksum and the
/// report (created / updated / unchanged / conflicts). Never written at host startup.
/// </summary>
public sealed class ReferenceImportBatch
{
    public Guid Id { get; set; }
    /// <summary>mechanisms | equipmentTypes | parameters | sceneVersion | fixtures | drawings (P08).</summary>
    public string Kind { get; set; } = "";
    public string SourceName { get; set; } = "";
    public string SourceSha256 { get; set; } = "";
    /// <summary>applied | conflicts | noChange | refused.</summary>
    public string Outcome { get; set; } = "";
    public string ReportJson { get; set; } = "{}";
    public DateTime StartedUtc { get; set; }
    public DateTime CompletedUtc { get; set; }
    public string RunBy { get; set; } = "";
}
