namespace Cict.EqMaintenance.Application.Abstractions;

/// <summary>
/// A refused command or query with its API problem code (API_CONTRACT s1.6). Thrown by services before anything is saved; the host
/// maps it to RFC 7807 problem details. Messages never contain SQL, paths, tokens or other users' private data.
/// </summary>
public sealed class EqProblemException(int status, string code, string title) : Exception(title)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public IReadOnlyDictionary<string, string[]>? Errors { get; init; }
    /// <summary>Current representation for 409 version_conflict (API_CONTRACT s1.4).</summary>
    public object? Current { get; init; }
    /// <summary>Additional problem members, for example the cells refused by 422 access_cell_not_toggleable.</summary>
    public IReadOnlyDictionary<string, object?>? Extensions { get; init; }

    public static EqProblemException Validation(string field, string message) =>
        new(422, "validation_failed", "One or more fields are invalid.") { Errors = new Dictionary<string, string[]> { [field] = [message] } };

    public static EqProblemException Validation(IReadOnlyDictionary<string, string[]> errors) =>
        new(422, "validation_failed", "One or more fields are invalid.") { Errors = errors };

    public static EqProblemException NotFound(string what = "The requested resource was not found.") => new(404, "not_found", what);

    public static EqProblemException Conflict(string code, string title, object? current = null) => new(409, code, title) { Current = current };

    public static EqProblemException Unprocessable(string code, string title) => new(422, code, title);
}

/// <summary>The authenticated actor of a command (bound local profile; DATA_CONTRACT s7). Never taken from a request body.</summary>
public sealed record ActorContext(Guid ProfileId, Guid SubjectId, string CorrelationId, string? IdempotencyKey = null);

/// <summary>Collects field errors and throws one 422 validation_failed problem.</summary>
public sealed class FieldErrors
{
    private readonly Dictionary<string, List<string>> _errors = new(StringComparer.Ordinal);

    public void Add(string field, string message)
    {
        if (!_errors.TryGetValue(field, out var list)) _errors[field] = list = [];
        list.Add(message);
    }

    public bool Any => _errors.Count > 0;

    public void ThrowIfAny()
    {
        if (_errors.Count > 0) throw EqProblemException.Validation(_errors.ToDictionary(kv => kv.Key, kv => kv.Value.ToArray()));
    }
}
