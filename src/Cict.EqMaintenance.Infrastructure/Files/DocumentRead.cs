using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Files;

/// <summary>What a caller may read; the endpoint fills it from the effective feature set (DATA s14.4).</summary>
public sealed record DocumentAccess(bool FleetView, bool JobsView, bool WorkAdmin);

/// <summary>The feature a document kind needs (API_CONTRACT s4.9); null = never served by the document endpoints.</summary>
public static class DocumentFeatures
{
    public static bool Allows(DocumentAccess a, Document d) =>
        DocumentKinds.IsTechnical(d.Kind) ? a.FleetView
        : d.Kind == DocumentKinds.WorkEvidence ? a.JobsView && (d.State == DocumentStates.Active || a.WorkAdmin)
        : false; // FAC photo kinds are served only by the FAC photo endpoints (s4.24)
}

/// <summary>
/// Protected document reads (API_CONTRACT s4.9, FILE01, FILE04, FILE05). Metadata never contains the storage key or a path.
/// Unknown, guessed, removed-for-you and FAC kinds all answer 404 not_found, so an id that is not yours to read reveals nothing;
/// a known document whose file is missing answers 404 file_unavailable with an actionable message.
/// </summary>
public sealed class DocumentRead(EqDbContext db, ProtectedFiles files)
{
    public async Task<Document> FindAsync(Guid id, DocumentAccess access, CancellationToken ct)
    {
        var d = await db.Documents.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
        if (d is null || !DocumentFeatures.Allows(access, d)) throw EqProblemException.NotFound("The document was not found.");
        if (d.State == DocumentStates.Removed && d.Kind != DocumentKinds.WorkEvidence) throw EqProblemException.NotFound("The document was not found.");
        return d;
    }

    /// <summary>Metadata of one readable document: kind, names, size, checksum, availability and a link summary (no storage key).</summary>
    public async Task<object> MetadataAsync(Guid id, DocumentAccess access, CancellationToken ct)
    {
        var d = await FindAsync(id, access, ct);
        var links = await db.DocumentLinks.AsNoTracking().Where(l => l.DocumentId == id).OrderBy(l => l.TargetType).ThenBy(l => l.PdfPage).ToListAsync(ct);
        var modelIds = links.Where(l => l.TargetType == LinkTargets.EquipmentModel).Select(l => l.TargetId).ToList();
        var models = await db.EquipmentModels.AsNoTracking().Where(m => modelIds.Contains(m.Id)).ToDictionaryAsync(m => m.Id, m => m.Code, ct);
        object? job = null;
        object? attachment = null;
        if (d.Kind == DocumentKinds.WorkEvidence)
        {
            var a = await (from x in db.JobAttachments join j in db.Jobs on x.JobId equals j.Id where x.DocumentId == id select new { x, j.Number }).SingleOrDefaultAsync(ct);
            if (a is not null) { job = new { id = a.x.JobId, number = a.Number }; attachment = new { id = a.x.Id, caption = a.x.Caption, state = a.x.State, replacementLineId = a.x.ReplacementLineId }; }
        }
        return new
        {
            id = d.Id, kind = d.Kind, title = d.Title, drawingNumber = d.DrawingNumber, fileName = d.OriginalFileName, contentType = d.ContentType,
            byteLength = d.ByteLength, sha256 = d.Sha256, pageCount = d.PageCount, state = d.State, createdUtc = d.CreatedUtc,
            contentAvailable = await files.ExistsAsync(d.StorageKey, ct),
            inline = IsInline(d.ContentType),
            job, attachment,
            // Summary per target type (a drawing can be referenced by hundreds of template/observation links).
            links = new
            {
                models = links.Where(l => l.TargetType == LinkTargets.EquipmentModel).Select(l => new { modelId = l.TargetId, code = models.GetValueOrDefault(l.TargetId), note = l.Note }),
                templateLinks = links.Count(l => l.TargetType == LinkTargets.PositionTemplate),
                sceneNodeLinks = links.Count(l => l.TargetType == LinkTargets.SceneNode),
                observationLinks = links.Count(l => l.TargetType == LinkTargets.ParameterObservation),
                pages = links.Where(l => l.PdfPage > 0).Select(l => l.PdfPage).Distinct().Order().ToList(),
            },
        };
    }

    public static bool IsInline(string contentType) => contentType is "application/pdf" or "image/jpeg" or "image/png";

    /// <summary>Opens the content for streaming; 404 file_unavailable when the stored file is missing (FILE05).</summary>
    public async Task<(Document Document, Stream Content)> OpenAsync(Guid id, DocumentAccess access, CancellationToken ct)
    {
        var d = await FindAsync(id, access, ct);
        var s = await files.OpenAsync(d.StorageKey, ct)
            ?? throw new EqProblemException(404, "file_unavailable", "The file for this record is not available in protected storage. Ask the EQ & FAC Asset Management Admin to restore it from the source set; other records are not affected.");
        return (d, s);
    }

    /// <summary>Technical documents linked to a model family, with the pages referenced by its templates and observations (S14).</summary>
    public async Task<object> ModelDocumentsAsync(Guid modelId, CancellationToken ct)
    {
        var model = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(m => m.Id == modelId, ct) ?? throw EqProblemException.NotFound("Unknown equipment model.");
        return new { modelId, modelCode = model.Code, items = await FamilyItemsAsync(modelId, ct) };
    }

    private async Task<List<object>> FamilyItemsAsync(Guid modelId, CancellationToken ct)
    {
        var docIds = db.DocumentLinks.Where(l => l.TargetType == LinkTargets.EquipmentModel && l.TargetId == modelId).Select(l => l.DocumentId);
        var docs = await db.Documents.AsNoTracking().Where(d => docIds.Contains(d.Id) && d.State == DocumentStates.Active).ToListAsync(ct);
        var ids = docs.Select(d => d.Id).ToList();
        var pages = await db.DocumentLinks.AsNoTracking().Where(l => ids.Contains(l.DocumentId) && l.PdfPage > 0).Select(l => new { l.DocumentId, l.PdfPage }).Distinct().ToListAsync(ct);
        var counts = await db.DocumentLinks.AsNoTracking().Where(l => ids.Contains(l.DocumentId) && l.TargetType != LinkTargets.EquipmentModel)
            .GroupBy(l => l.DocumentId).Select(g => new { g.Key, n = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.n, ct);
        return docs.OrderBy(d => d.Kind == DocumentKinds.SourceDrawing ? 0 : d.Kind == DocumentKinds.SourceManual ? 1 : 2).ThenBy(d => d.DrawingNumber ?? d.OriginalFileName, StringComparer.Ordinal)
            .Select(d => (object)Item(d, pages.Where(p => p.DocumentId == d.Id).Select(p => p.PdfPage).Order().ToList(), counts.GetValueOrDefault(d.Id))).ToList();
    }

    private static object Item(Document d, IReadOnlyList<int> pages, int references) => new
    {
        id = d.Id, kind = d.Kind, drawingNumber = d.DrawingNumber, title = d.Title, fileName = d.OriginalFileName, contentType = d.ContentType,
        byteLength = d.ByteLength, pageCount = d.PageCount, referencedPages = pages, references,
    };

    /// <summary>
    /// Technical documents for one equipment item: those of its verified model family (an unverified association shows none,
    /// SRC06) and, with a position, the drawing pages its template or scene node cites. The position must belong to the equipment.
    /// </summary>
    public async Task<object> EquipmentDocumentsAsync(Guid equipmentId, Guid? positionId, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        PartPosition? p = null;
        if (positionId is { } pid)
        {
            p = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == pid, ct) ?? throw EqProblemException.NotFound("Unknown position.");
            if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        }
        if (e.EquipmentModelId is not { } modelId || e.ModelAssociationState != ModelAssociationStates.Verified)
            return new { equipmentId, positionId, available = false, reason = "noVerifiedModel", family = Array.Empty<object>(), position = Array.Empty<object>() };

        var family = await FamilyItemsAsync(modelId, ct);
        var positionItems = new List<object>();
        if (p is not null)
        {
            var versionIds = db.SceneModelVersions.Where(v => db.SceneModels.Any(s => s.Id == v.SceneModelId && s.EquipmentModelId == modelId)).Select(v => v.Id);
            var key = p.SemanticKey;
            var templateId = p.PositionTemplateId;
            var links = await db.DocumentLinks.AsNoTracking()
                .Where(l => (l.TargetType == LinkTargets.PositionTemplate && templateId != null && l.TargetId == templateId)
                    || (l.TargetType == LinkTargets.SceneNode && l.TargetKey == key && versionIds.Contains(l.TargetId)))
                .ToListAsync(ct);
            var ids = links.Select(l => l.DocumentId).Distinct().ToList();
            var docs = await db.Documents.AsNoTracking().Where(d => ids.Contains(d.Id) && d.State == DocumentStates.Active).ToListAsync(ct);
            positionItems = docs.OrderBy(d => d.DrawingNumber, StringComparer.Ordinal).Select(d => (object)new
            {
                id = d.Id, kind = d.Kind, drawingNumber = d.DrawingNumber, title = d.Title, fileName = d.OriginalFileName, contentType = d.ContentType,
                pages = links.Where(l => l.DocumentId == d.Id && l.PdfPage > 0).Select(l => l.PdfPage).Distinct().Order().ToList(),
                notes = links.Where(l => l.DocumentId == d.Id && l.Note != null).Select(l => l.Note).Distinct().Take(5).ToList(),
            }).ToList();
        }
        return new { equipmentId, positionId, available = true, reason = (string?)null, family, position = positionItems };
    }
}
