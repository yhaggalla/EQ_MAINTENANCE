using System.Text.RegularExpressions;
using Cict.EqMaintenance.Application.Abstractions;

namespace Cict.EqMaintenance.Infrastructure.Storage;

/// <summary>Storage root rules (ARCHITECTURE s5 step 1, s9): absolute, and outside the content root and web root.</summary>
public static class StoragePathValidator
{
    /// <summary>Returns a list of problems (empty when valid). Messages never contain the configured path.</summary>
    public static IReadOnlyList<string> Validate(string? rootPath, params string?[] forbiddenRoots)
    {
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(rootPath)) { problems.Add("EqStorage:RootPath is required."); return problems; }
        if (!Path.IsPathFullyQualified(rootPath)) { problems.Add("EqStorage:RootPath must be an absolute path."); return problems; }
        if (rootPath.Contains("..", StringComparison.Ordinal)) problems.Add("EqStorage:RootPath must not contain '..'.");
        var root = Normalize(rootPath);
        foreach (var forbidden in forbiddenRoots.Where(f => !string.IsNullOrWhiteSpace(f)))
        {
            var other = Normalize(forbidden!);
            if (root.Equals(other, StringComparison.OrdinalIgnoreCase)
                || root.StartsWith(other, StringComparison.OrdinalIgnoreCase)
                || other.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                problems.Add("EqStorage:RootPath must be outside the application content root and web root.");
        }
        return problems;
    }

    private static string Normalize(string p) => Path.GetFullPath(p).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
}

public sealed partial class FileSystemFileStore : IFileStore
{
    // Server-generated keys only: lower-case segments of [a-z0-9_-], optional short extension on the last segment.
    [GeneratedRegex(@"^[a-z0-9][a-z0-9_\-]{0,63}(/[a-z0-9][a-z0-9_\-]{0,63}){0,6}(\.[a-z0-9]{1,8})?$", RegexOptions.CultureInvariant)]
    private static partial Regex KeyRegex();

    private readonly string _root;

    public FileSystemFileStore(string rootPath)
    {
        if (!Path.IsPathFullyQualified(rootPath)) throw new FileStoreException("Storage root must be absolute.");
        _root = Path.GetFullPath(rootPath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
    }

    public static bool IsValidKey(string? key) => key is { Length: > 0 and <= 400 } && KeyRegex().IsMatch(key);

    private string Resolve(string key)
    {
        if (!IsValidKey(key)) throw new FileStoreException("Invalid storage key.");
        var full = Path.GetFullPath(Path.Combine(_root, key.Replace('/', Path.DirectorySeparatorChar)));
        if (!full.StartsWith(_root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new FileStoreException("Invalid storage key.");
        return full;
    }

    public Task<bool> ExistsAsync(string key, CancellationToken ct) => Task.FromResult(File.Exists(Resolve(key)));

    public Task<Stream?> OpenReadAsync(string key, CancellationToken ct)
    {
        var path = Resolve(key);
        Stream? s = File.Exists(path) ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 4096, useAsync: true) : null;
        return Task.FromResult(s);
    }

    public async Task WriteAsync(string key, Stream content, CancellationToken ct)
    {
        var path = Resolve(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await using (var fs = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, useAsync: true))
                await content.CopyToAsync(fs, ct);
            File.Move(temp, path, overwrite: true);
        }
        catch
        {
            // P08: a refused or interrupted upload (size limit, client abort) never leaves a partial file in the store.
            try { File.Delete(temp); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            throw;
        }
    }

    public Task<bool> DeleteAsync(string key, CancellationToken ct)
    {
        var path = Resolve(key);
        if (!File.Exists(path)) return Task.FromResult(false);
        File.Delete(path);
        return Task.FromResult(true);
    }

    public Task<bool> IsAvailableAsync(CancellationToken ct)
    {
        try
        {
            if (!Directory.Exists(_root)) return Task.FromResult(false);
            var probe = Path.Combine(_root, ".ready-" + Guid.NewGuid().ToString("N") + ".tmp");
            using (File.Create(probe)) { }
            File.Delete(probe);
            return Task.FromResult(true);
        }
        catch (Exception) { return Task.FromResult(false); }
    }
}
