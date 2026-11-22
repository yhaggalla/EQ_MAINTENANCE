namespace Cict.EqMaintenance.Domain.Files;

// Protected documents (DATA_CONTRACT s3.9, P08). Content lives in protected storage under a server-generated key that is never
// exposed; every read goes through the authorization pipeline. Originals are immutable: a new revision is a new Document.

public static class DocumentKinds
{
    public const string SourceDrawing = "sourceDrawing";
    public const string SourceManual = "sourceManual";
    public const string ReferencePhoto = "referencePhoto";
    public const string WorkEvidence = "workEvidence";
    public const string ModelAsset = "modelAsset";
    // P08B: FAC photos reuse the same store with their own rules and feature checks (DATA s17.8).
    public const string FacPhoto = "facPhoto";
    public const string FacPhotoThumbnail = "facPhotoThumbnail";

    public static readonly IReadOnlyList<string> All = [SourceDrawing, SourceManual, ReferencePhoto, WorkEvidence, ModelAsset, FacPhoto, FacPhotoThumbnail];

    /// <summary>Kinds registered only by the explicit reference import (content-addressed, de-duplicated by sha256, FILE04).</summary>
    public static readonly IReadOnlyList<string> Reference = [SourceDrawing, SourceManual, ReferencePhoto];

    /// <summary>Technical reference files read under eq.fleet.view (API_CONTRACT s4.9). Work evidence needs eq.jobs.view.</summary>
    public static bool IsTechnical(string kind) => kind is SourceDrawing or SourceManual or ReferencePhoto or ModelAsset;
}

public static class DocumentStates
{
    public const string Active = "active";
    public const string Removed = "removed";
}

public sealed class Document
{
    public Guid Id { get; set; }
    public string Kind { get; set; } = "";
    /// <summary>Sanitized display name (no directory part), at most 200 characters.</summary>
    public string OriginalFileName { get; set; } = "";
    /// <summary>Server-generated, immutable, never exposed through the API.</summary>
    public string StorageKey { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long ByteLength { get; set; }
    public string Sha256 { get; set; } = "";
    public int? PageCount { get; set; }
    /// <summary>Drawing number or manual code (for example J526A0300, ZPMC-MM-CH1); null for evidence.</summary>
    public string? DrawingNumber { get; set; }
    public string? Title { get; set; }
    /// <summary>Path relative to the operator-supplied import root (no drive, user or machine details); null for uploads.</summary>
    public string? SourceRelativePath { get; set; }
    public string State { get; set; } = DocumentStates.Active;
    public Guid? UploadedByProfileId { get; set; }
    public Guid? ImportBatchId { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public static class LinkTargets
{
    public const string EquipmentModel = "equipmentModel";
    public const string Equipment = "equipment";
    public const string PositionTemplate = "positionTemplate";
    public const string PartPosition = "partPosition";
    public const string ParameterObservation = "parameterObservation";
    public const string SceneNode = "sceneNode";

    public static readonly IReadOnlyList<string> All = [EquipmentModel, Equipment, PositionTemplate, PartPosition, ParameterObservation, SceneNode];
}

/// <summary>
/// A reference link from a document to a model family, template, observation or scene node (DATA_CONTRACT s3.9). A link from the
/// drawing register is a reference to the model family, never an installed-component assignment.
/// </summary>
public sealed class DocumentLink
{
    public Guid Id { get; set; }
    public Guid DocumentId { get; set; }
    public string TargetType { get; set; } = "";
    /// <summary>The target row id (model, template, observation; for sceneNode the scene model version id).</summary>
    public Guid TargetId { get; set; }
    /// <summary>Scene node key for sceneNode links; empty otherwise (part of the unique key, so never null).</summary>
    public string TargetKey { get; set; } = "";
    /// <summary>0 when the link names no page (part of the unique key).</summary>
    public int PdfPage { get; set; }
    public string? Note { get; set; }
    public Guid? ImportBatchId { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public static class AttachmentStates
{
    public const string Active = "active";
    public const string Removed = "removed";
}

/// <summary>EQ special-job work evidence (DATA_CONTRACT s3.6 JobAttachment). One document belongs to one job.</summary>
public sealed class JobAttachment
{
    public Guid Id { get; set; }
    public Guid JobId { get; set; }
    public Guid DocumentId { get; set; }
    public Guid? ReplacementLineId { get; set; }
    public string? Caption { get; set; }
    public Guid UploadedByProfileId { get; set; }
    public DateTime UploadedUtc { get; set; }
    public string State { get; set; } = AttachmentStates.Active;
    public Guid? RemovedByProfileId { get; set; }
    public DateTime? RemovedUtc { get; set; }
    public string? RemovedReason { get; set; }
}
