using System.Security.Cryptography;
using Cict.EqMaintenance.Application.Abstractions;

namespace Cict.EqMaintenance.Infrastructure.Files;

/// <summary>One accepted file type: extensions, the MIME type served and the leading signature bytes (FILE03).</summary>
public sealed record FileType(string ContentType, IReadOnlyList<string> Extensions, byte[] Signature);

/// <summary>
/// Upload rules of one protected-file use (EQ work evidence in P08; FAC photos reuse the same type in P08B with their own limit).
/// Extension and signature must both match an allowed type; a declared multipart MIME type, when specific, must agree.
/// </summary>
public sealed record UploadRules(IReadOnlyList<FileType> Types, long MaxBytes)
{
    public static readonly FileType Jpeg = new("image/jpeg", [".jpg", ".jpeg"], [0xFF, 0xD8, 0xFF]);
    public static readonly FileType Png = new("image/png", [".png"], [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    public static readonly FileType Pdf = new("application/pdf", [".pdf"], [0x25, 0x50, 0x44, 0x46, 0x2D]);

    public const long DefaultEvidenceBytes = 20L * 1024 * 1024;

    /// <summary>EQ special-job evidence (DATA_CONTRACT s3.9): JPEG, PNG and PDF, 20 MiB each.</summary>
    public static UploadRules Evidence(long maxBytes = DefaultEvidenceBytes) => new([Jpeg, Png, Pdf], maxBytes);

    public int SignatureLength => Types.Max(t => t.Signature.Length);
}

/// <summary>Display-name and signature checks shared by uploads and the reference import.</summary>
public static class FileRules
{
    private static readonly char[] Forbidden = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];

    /// <summary>
    /// The client file name is display metadata only (it never builds a path). Names that carry a directory part, a traversal,
    /// control characters or reserved characters are refused rather than silently rewritten (FILE03).
    /// </summary>
    public static string DisplayName(string? raw)
    {
        var name = (raw ?? "").Trim().Trim('"');
        if (name.Length == 0) throw Invalid("The file has no name.");
        if (name.Length > 200) throw Invalid("The file name is longer than 200 characters.");
        if (name.Contains("..", StringComparison.Ordinal) || name.IndexOfAny(Forbidden) >= 0 || name.Any(char.IsControl))
            throw Invalid("The file name contains a path or characters that are not allowed.");
        if (name.StartsWith('.') || name.EndsWith('.') || name.EndsWith(' ')) throw Invalid("The file name is not allowed.");
        var stem = Path.GetFileNameWithoutExtension(name).ToUpperInvariant();
        if (stem is "CON" or "PRN" or "AUX" or "NUL" || (stem.Length == 4 && (stem.StartsWith("COM", StringComparison.Ordinal) || stem.StartsWith("LPT", StringComparison.Ordinal)) && char.IsDigit(stem[3])))
            throw Invalid("The file name is reserved.");
        return name;
    }

    /// <summary>The type whose extension matches the name; 415 when the extension is not allowed.</summary>
    public static FileType TypeForName(UploadRules rules, string name)
    {
        var ext = Path.GetExtension(name).ToLowerInvariant();
        return rules.Types.FirstOrDefault(t => t.Extensions.Contains(ext))
            ?? throw new EqProblemException(415, "unsupported_media_type", "Only " + string.Join(", ", rules.Types.SelectMany(t => t.Extensions)) + " files are accepted.");
    }

    public static bool SignatureMatches(FileType type, ReadOnlySpan<byte> head) => head.Length >= type.Signature.Length && head[..type.Signature.Length].SequenceEqual(type.Signature);

    /// <summary>A specific declared MIME type must agree with the extension (a mislabelled part is refused, FILE03).</summary>
    public static void CheckDeclared(FileType type, string? declared)
    {
        if (string.IsNullOrWhiteSpace(declared)) return;
        var d = declared.Split(';')[0].Trim().ToLowerInvariant();
        if (d is "application/octet-stream") return;
        var ok = d == type.ContentType || (type.ContentType == "image/jpeg" && d is "image/jpg" or "image/pjpeg");
        if (!ok) throw new EqProblemException(415, "unsupported_media_type", "The declared file type does not match the file.");
    }

    public static EqProblemException Invalid(string message) =>
        new(422, "upload_invalid", message) { Errors = new Dictionary<string, string[]> { ["file"] = [message] } };

    public static EqProblemException TooLarge(long max) =>
        new(413, "file_too_large", $"The file is larger than {max / (1024 * 1024)} MiB.");
}

/// <summary>Thrown by <see cref="LimitedHashingStream"/> when more than the allowed bytes are read.</summary>
public sealed class FileTooLargeException() : IOException("The upload exceeded its size limit.");

/// <summary>
/// Read-only pass-through that serves an already-read prefix first, then the source; counts bytes, computes sha256 and stops with
/// <see cref="FileTooLargeException"/> as soon as the limit is exceeded, so an oversized upload is never fully written.
/// </summary>
public sealed class LimitedHashingStream(byte[] prefix, Stream source, long maxBytes) : Stream
{
    private readonly IncrementalHash _hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    private int _prefixPos;
    public long Count { get; private set; }

    public string Sha256Hex() => Convert.ToHexStringLower(_hash.GetHashAndReset());

    public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count).GetAwaiter().GetResult();

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        int n;
        if (_prefixPos < prefix.Length)
        {
            n = Math.Min(buffer.Length, prefix.Length - _prefixPos);
            prefix.AsMemory(_prefixPos, n).CopyTo(buffer);
            _prefixPos += n;
        }
        else n = await source.ReadAsync(buffer, cancellationToken);
        if (n > 0)
        {
            Count += n;
            if (Count > maxBytes) throw new FileTooLargeException();
            _hash.AppendData(buffer.Span[..n]);
        }
        return n;
    }

    public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    public override bool CanRead => true;
    public override bool CanSeek => false;
    public override bool CanWrite => false;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => Count; set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing) _hash.Dispose();
        base.Dispose(disposing);
    }
}

/// <summary>A file written to protected storage and validated, not yet recorded in the database.</summary>
public sealed record StoredFile(string StorageKey, string DisplayName, string ContentType, long ByteLength, string Sha256);

/// <summary>
/// The protected-storage write path shared by EQ evidence (P08) and FAC photos (P08B). Validates the display name, the extension,
/// the declared MIME type and the leading signature before anything is written; streams to a server-generated key with a hard size
/// limit; never accepts a client path or URL. The caller records the Document in its own transaction and calls
/// <see cref="DiscardAsync"/> when that transaction fails or replays an earlier request.
/// </summary>
public sealed class ProtectedFiles(IFileStore store)
{
    public async Task<StoredFile> StoreUploadAsync(Stream body, string? fileName, string? declaredType, UploadRules rules, string storageKey, CancellationToken ct)
    {
        var name = FileRules.DisplayName(fileName);
        var type = FileRules.TypeForName(rules, name);
        FileRules.CheckDeclared(type, declaredType);

        var head = new byte[rules.SignatureLength];
        var got = 0;
        while (got < head.Length)
        {
            var n = await body.ReadAsync(head.AsMemory(got), ct);
            if (n == 0) break;
            got += n;
        }
        if (got == 0) throw FileRules.Invalid("The file is empty.");
        if (!FileRules.SignatureMatches(type, head.AsSpan(0, got)))
            throw new EqProblemException(415, "unsupported_media_type", "The file content is not a valid " + type.Extensions[0].TrimStart('.').ToUpperInvariant() + " file.");

        await using var limited = new LimitedHashingStream(head[..got], body, rules.MaxBytes);
        try
        {
            await store.WriteAsync(storageKey, limited, ct);
        }
        catch (FileTooLargeException) { throw FileRules.TooLarge(rules.MaxBytes); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException)
        {
            throw new EqProblemException(503, "storage_unavailable", "The protected file store is not available. Try again later.");
        }
        return new StoredFile(storageKey, name, type.ContentType, limited.Count, limited.Sha256Hex());
    }

    public async Task DiscardAsync(string storageKey)
    {
        try { await store.DeleteAsync(storageKey, CancellationToken.None); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException) { /* orphan cleanup is best effort */ }
    }

    /// <summary>Opens stored content; null when the file is missing (FILE05). Storage failures are 503 without a path.</summary>
    public async Task<Stream?> OpenAsync(string storageKey, CancellationToken ct)
    {
        try { return await store.OpenReadAsync(storageKey, ct); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException)
        {
            throw new EqProblemException(503, "storage_unavailable", "The protected file store is not available. Try again later.");
        }
    }

    public async Task<bool> ExistsAsync(string storageKey, CancellationToken ct)
    {
        try { return await store.ExistsAsync(storageKey, ct); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException) { return false; }
    }

    public static string EvidenceKey(Guid documentId, DateTime utc) => $"evidence/{utc:yyyy}/{documentId:N}";

    public static string SourceKey(string sha256) => $"sources/{sha256[..2]}/{sha256}";
}
