using System.Security.Cryptography;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record DrawingImportReport(
    Guid BatchId, string Outcome, string SourceSha256, IReadOnlyDictionary<string, int> Counts, IReadOnlyList<ImportItem> Items,
    IReadOnlyDictionary<string, int> Links, IReadOnlyList<object> UnresolvedReferences, IReadOnlyList<string> Notes);

/// <summary>
/// AdminCli <c>import-drawings</c> (DATA_CONTRACT s12, FILE03, FILE04). Registers the supplied reference files into protected storage
/// through an explicit list (<c>assets/reference/document-import.json</c>, whose drawing rows are checked against
/// <c>drawing-register.json</c>). Every listed file is checksum-verified before it is copied; files outside the list are reported and
/// left alone; <c>Thumbs.db</c>, Office lock files (<c>~$*</c>) and other non-source files are never imported. Content is stored once by
/// sha256 (a repeat import is a no-op); the original folder is only read. Reference links go to the model family and, where a
/// template, scene node or parameter observation cites a drawing number, to that row with its page. Citations of documents that were
/// not supplied are reported as unresolved, never invented.
/// </summary>
public sealed class DrawingImporter(EqDbContext db, IFileStore store, IClock clock)
{
    public const long MaxSourceBytes = 64L * 1024 * 1024;
    private static readonly string[] ExcludedNames = ["thumbs.db", "desktop.ini", ".ds_store"];

    public static bool IsExcluded(string fileName)
    {
        var n = fileName.ToLowerInvariant();
        return ExcludedNames.Contains(n) || n.StartsWith("~$", StringComparison.Ordinal) || n.EndsWith(".tmp", StringComparison.Ordinal) || n.StartsWith("._", StringComparison.Ordinal);
    }

    private sealed record Entry(string Path, string Kind, string? Number, IReadOnlyList<string> Aliases, string Title, int? Pages, string Sha256, string? RegisterFile);

    public async Task<DrawingImportReport> ImportAsync(string sourceRoot, string importListPath, string registerPath, string runBy, CancellationToken ct)
    {
        var started = clock.UtcNow;
        if (!Path.IsPathFullyQualified(sourceRoot) || !Directory.Exists(sourceRoot)) throw new ImportRefusedException("The source folder must be an existing absolute path.");
        var root = Path.GetFullPath(sourceRoot).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var listBytes = await File.ReadAllBytesAsync(importListPath, ct);
        var registerBytes = await File.ReadAllBytesAsync(registerPath, ct);
        using var list = JsonDocument.Parse(listBytes);
        using var register = JsonDocument.Parse(registerBytes);
        if (list.RootElement.GetProperty("schemaVersion").GetInt32() != 1) throw new ImportRefusedException("Unsupported import list schema.");
        var expectedRegisterSha = list.RootElement.GetProperty("drawingRegister").GetProperty("sha256").GetString();
        var registerSha = Hashing.Sha256Hex(registerBytes);
        if (!string.Equals(expectedRegisterSha, registerSha, StringComparison.Ordinal))
            throw new ImportRefusedException("drawing-register.json does not match the checksum recorded in the import list; review both before importing.");
        var registerSha256ByFile = register.RootElement.GetProperty("files").EnumerateArray()
            .ToDictionary(f => f.GetProperty("file").GetString()!, f => f.GetProperty("sha256").GetString()!, StringComparer.Ordinal);
        var familyCode = list.RootElement.GetProperty("familyModelCode").GetString()!;

        var entries = new List<Entry>();
        foreach (var d in list.RootElement.GetProperty("documents").EnumerateArray())
        {
            string? S(string p) => d.TryGetProperty(p, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            var aliases = d.TryGetProperty("aliases", out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray().Select(x => x.GetString()!).ToList() : [];
            var e = new Entry(S("path")!, S("kind")!, S("drawingNumber"), aliases, S("title") ?? "", d.TryGetProperty("pages", out var pg) && pg.ValueKind == JsonValueKind.Number ? pg.GetInt32() : null,
                S("sha256")!, S("registerFile"));
            if (!DocumentKinds.Reference.Contains(e.Kind)) throw new ImportRefusedException($"Kind {e.Kind} is not a reference kind.");
            if (e.RegisterFile is not null && (!registerSha256ByFile.TryGetValue(e.RegisterFile, out var rs) || rs != e.Sha256))
                throw new ImportRefusedException($"{e.Path}: the import list does not agree with drawing-register.json.");
            entries.Add(e);
        }
        var listed = entries.ToDictionary(e => Normalize(e.Path), StringComparer.OrdinalIgnoreCase);
        var items = new List<ImportItem>();
        var notes = new List<string>();

        // ---- 1. classify every file found under the source folder (read only)
        foreach (var file in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            var rel = Normalize(Path.GetRelativePath(root, file));
            if (IsExcluded(Path.GetFileName(file))) { items.Add(new(rel, "file", "skippedExcluded", "non-source file (never imported)")); continue; }
            if (!listed.ContainsKey(rel)) items.Add(new(rel, "file", "skippedUnlisted", "not in document-import.json"));
        }

        // ---- 2. verify and copy listed files into content-addressed protected storage (before the database transaction)
        var verified = new List<(Entry Entry, string ContentType, long Length)>();
        foreach (var e in entries)
        {
            if (e.Path.Contains("..", StringComparison.Ordinal) || Path.IsPathRooted(e.Path)) { items.Add(new(e.Path, "file", "refused", "path must be relative without '..'")); continue; }
            var full = Path.GetFullPath(Path.Combine(root, e.Path.Replace('/', Path.DirectorySeparatorChar)));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) { items.Add(new(e.Path, "file", "refused", "outside the source folder")); continue; }
            if (!File.Exists(full)) { items.Add(new(e.Path, "file", "missing", "listed source file not found; nothing registered for it")); continue; }
            var info = new FileInfo(full);
            if (info.Length == 0 || info.Length > MaxSourceBytes) { items.Add(new(e.Path, "file", "refused", "empty or larger than 64 MiB")); continue; }
            string sha;
            byte[] head = new byte[8];
            await using (var fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true))
            {
                _ = await fs.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, ct);
                fs.Position = 0;
                sha = Convert.ToHexStringLower(await SHA256.HashDataAsync(fs, ct));
            }
            if (!string.Equals(sha, e.Sha256, StringComparison.Ordinal)) { items.Add(new(e.Path, "file", "checksumMismatch", "content differs from the recorded sha256; not imported")); continue; }
            var type = new[] { UploadRules.Pdf, UploadRules.Jpeg, UploadRules.Png }.FirstOrDefault(t => t.Extensions.Contains(Path.GetExtension(full).ToLowerInvariant()));
            if (type is null || !FileRules.SignatureMatches(type, head)) { items.Add(new(e.Path, "file", "refused", "extension and file signature must both be PDF, JPEG or PNG")); continue; }
            var key = ProtectedFiles.SourceKey(sha);
            if (!await store.ExistsAsync(key, ct))
            {
                await using var src = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
                await store.WriteAsync(key, src, ct);
            }
            verified.Add((e, type.ContentType, info.Length));
        }

        // ---- 3. database: documents, links, batch, audit (one transaction)
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            var runItems = new List<ImportItem>(items);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var batch = new ReferenceImportBatch
            {
                Id = Guid.CreateVersion7(), Kind = "drawings", SourceName = "assets/reference/document-import.json + drawing-register.json",
                SourceSha256 = Hashing.Sha256Hex(Hashing.Sha256Hex(listBytes) + registerSha), StartedUtc = started, RunBy = runBy, ReportJson = "{}", Outcome = "noChange",
            };
            db.ReferenceImportBatches.Add(batch);
            await db.SaveChangesAsync(ct);
            var now = clock.UtcNow;
            var shas = verified.Select(v => v.Entry.Sha256).ToList();
            var existing = await db.Documents.Where(d => shas.Contains(d.Sha256) && DocumentKinds.Reference.Contains(d.Kind)).ToListAsync(ct);
            var docs = new List<(Entry Entry, Document Doc)>();
            foreach (var (e, contentType, length) in verified)
            {
                var found = existing.FirstOrDefault(d => d.Kind == e.Kind && d.Sha256 == e.Sha256);
                if (found is not null) { runItems.Add(new(e.Path, "document", "unchanged", e.Number)); docs.Add((e, found)); continue; }
                var doc = new Document
                {
                    Id = Guid.CreateVersion7(), Kind = e.Kind, OriginalFileName = Truncate(Path.GetFileName(e.Path), 200), StorageKey = ProtectedFiles.SourceKey(e.Sha256),
                    ContentType = contentType, ByteLength = length, Sha256 = e.Sha256, PageCount = e.Pages, DrawingNumber = e.Number, Title = Truncate(e.Title, 300),
                    SourceRelativePath = Truncate(e.Path, 400), State = DocumentStates.Active, ImportBatchId = batch.Id, CreatedUtc = now,
                };
                // A second listed file with identical content of the same kind is recorded once (FILE04).
                if (docs.FirstOrDefault(x => x.Doc.Kind == doc.Kind && x.Doc.Sha256 == doc.Sha256) is { Doc: { } dup })
                { runItems.Add(new(e.Path, "document", "duplicateContent", dup.OriginalFileName)); continue; }
                db.Documents.Add(doc);
                AuditLog.Add(db, null, now, "document.import", "Document", doc.Id.ToString(), after: new { doc.Kind, doc.DrawingNumber, doc.OriginalFileName, doc.Sha256, doc.ByteLength });
                runItems.Add(new(e.Path, "document", "created", e.Number));
                docs.Add((e, doc));
            }
            await db.SaveChangesAsync(ct);

            // Number -> documents (a raster shares its drawing's number; links prefer the drawing itself).
            var byNumber = new Dictionary<string, List<Document>>(StringComparer.OrdinalIgnoreCase);
            foreach (var (e, d) in docs)
                foreach (var n in new[] { e.Number }.Concat(e.Aliases).Where(n => !string.IsNullOrWhiteSpace(n)))
                    (byNumber.TryGetValue(n!, out var l) ? l : byNumber[n!] = []).Add(d);
            List<Document> Cited(string number) => byNumber.TryGetValue(number, out var l) ? (l.Any(x => x.Kind != DocumentKinds.ReferencePhoto) ? l.Where(x => x.Kind != DocumentKinds.ReferencePhoto).ToList() : l) : [];

            var docIds = docs.Select(x => x.Doc.Id).ToList();
            var have = (await db.DocumentLinks.AsNoTracking().Where(l => docIds.Contains(l.DocumentId)).Select(l => new { l.DocumentId, l.TargetType, l.TargetId, l.TargetKey, l.PdfPage }).ToListAsync(ct))
                .Select(l => (l.DocumentId, l.TargetType, l.TargetId, l.TargetKey, l.PdfPage)).ToHashSet();
            var linkCounts = LinkTargets.All.ToDictionary(t => t, _ => 0, StringComparer.Ordinal);
            var unresolved = new Dictionary<(string Source, string Reference), int>();
            void Link(Document d, string type, Guid target, string key, int page, string? note)
            {
                if (!have.Add((d.Id, type, target, key, page))) return;
                db.DocumentLinks.Add(new DocumentLink { Id = Guid.CreateVersion7(), DocumentId = d.Id, TargetType = type, TargetId = target, TargetKey = key, PdfPage = page, Note = note is null ? null : Truncate(note, 500), ImportBatchId = batch.Id, CreatedUtc = now });
                linkCounts[type]++;
            }
            void Cite(string source, string? reference, Action<Document> link)
            {
                if (string.IsNullOrWhiteSpace(reference)) return;
                var cited = Cited(reference.Trim());
                if (cited.Count == 0) { unresolved[(source, reference.Trim())] = unresolved.GetValueOrDefault((source, reference.Trim())) + 1; return; }
                foreach (var d in cited) link(d);
            }

            var family = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(m => m.Code == familyCode, ct);
            if (family is null) notes.Add($"Model family {familyCode} is not registered (run import-parameters first); no reference links were created. Re-run import-drawings afterwards.");
            else
            {
                foreach (var (_, d) in docs) Link(d, LinkTargets.EquipmentModel, family.Id, "", 0, "Reference to the model family (not an installed-component assignment)");

                // Scene nodes of the family's registered versions (manifest provenance: drawing + pdfPage + note).
                var versions = await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id where s.EquipmentModelId == family.Id select v.Id).ToListAsync(ct);
                var nodes = await db.SceneNodes.AsNoTracking().Where(n => versions.Contains(n.SceneModelVersionId) && n.ProvenanceJson != null).Select(n => new { n.SceneModelVersionId, n.NodeKey, n.ProvenanceJson }).ToListAsync(ct);
                foreach (var n in nodes)
                    foreach (var (drawing, page, note) in Provenance(n.ProvenanceJson))
                        Cite("sceneNode", drawing, d => Link(d, LinkTargets.SceneNode, n.SceneModelVersionId, n.NodeKey, page, note));

                // Position templates of the family (generated from the manifest; Admin-authored rows carry a free-text reference only).
                var templates = await db.PositionTemplates.AsNoTracking().Where(t => t.EquipmentModelId == family.Id).Select(t => new { t.Id, t.SourceReferencesJson }).ToListAsync(ct);
                foreach (var t in templates)
                {
                    using var j = JsonDocument.Parse(t.SourceReferencesJson);
                    if (!j.RootElement.TryGetProperty("provenance", out var prov) || prov.ValueKind != JsonValueKind.Object) continue;
                    foreach (var (drawing, page, note) in Provenance(prov.GetRawText()))
                        Cite("positionTemplate", drawing, d => Link(d, LinkTargets.PositionTemplate, t.Id, "", page, note));
                }
                if (templates.Count == 0) notes.Add("No position templates exist yet for the family; template links are added when import-drawings is re-run after template generation (scene-node links already cover the same citations).");

                // Parameter observations (each source row names a document number and page).
                var sources = await (from s in db.ParameterObservationSources join o in db.ParameterObservations on s.ObservationId equals o.Id
                                     where o.EquipmentModelId == family.Id select new { s.ObservationId, s.DocumentNumber, s.PdfPage, s.Locator }).ToListAsync(ct);
                foreach (var s in sources) Cite("parameterObservation", s.DocumentNumber, d => Link(d, LinkTargets.ParameterObservation, s.ObservationId, "", s.PdfPage ?? 0, s.Locator));
            }
            await db.SaveChangesAsync(ct);

            var counts = runItems.GroupBy(i => i.Action).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
            var changed = runItems.Any(i => i.Action == "created") || linkCounts.Values.Any(v => v > 0);
            batch.Outcome = changed ? "applied" : "noChange";
            batch.CompletedUtc = clock.UtcNow;
            var unresolvedList = unresolved.OrderByDescending(u => u.Value).ThenBy(u => u.Key.Reference, StringComparer.Ordinal)
                .Select(u => (object)new { source = u.Key.Source, reference = u.Key.Reference, citations = u.Value }).ToList();
            var report = new DrawingImportReport(batch.Id, batch.Outcome, batch.SourceSha256, counts, runItems, linkCounts, unresolvedList, notes);
            batch.ReportJson = Json.Serialize(report);
            AuditLog.Add(db, null, clock.UtcNow, "import.drawings", "ReferenceImportBatch", batch.Id.ToString(), after: new { batch.Outcome, counts, links = linkCounts });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return report;
        });
    }

    private static IEnumerable<(string? Drawing, int Page, string? Note)> Provenance(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) yield break;
        using var j = JsonDocument.Parse(json);
        if (!j.RootElement.TryGetProperty("sources", out var sources) || sources.ValueKind != JsonValueKind.Array) yield break;
        foreach (var s in sources.EnumerateArray())
        {
            if (s.ValueKind != JsonValueKind.Object) continue;
            var drawing = s.TryGetProperty("drawing", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString() : null;
            var page = s.TryGetProperty("pdfPage", out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var pp) && pp > 0 ? pp : 0;
            var note = s.TryGetProperty("note", out var n) && n.ValueKind == JsonValueKind.String ? n.GetString() : null;
            yield return (drawing, page, note);
        }
    }

    private static string Normalize(string relative) => relative.Replace('\\', '/').TrimStart('/');

    private static string Truncate(string? s, int max) => s is null ? "" : s.Length <= max ? s : s[..max];
}
