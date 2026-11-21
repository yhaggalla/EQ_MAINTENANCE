using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

public sealed class DisposableGuardException(string message) : Exception(message);

/// <summary>
/// Proof that a SQL Server target is disposable (ARCHITECTURE s10, D-08/D-23). A target is accepted only when the database name
/// matches <c>EqMaintenanceDisposable_*</c>, the server is local to this machine, and (for existing databases) the marker table
/// <c>eq.__DisposableMarker</c> written by <see cref="DisposableDatabase.CreateAsync"/> carries the same database name.
/// Messages never include connection strings.
/// </summary>
public static partial class DisposableGuard
{
    public const string NamePattern = "^EqMaintenanceDisposable_[A-Za-z0-9_]+$";

    [GeneratedRegex(NamePattern, RegexOptions.CultureInvariant)]
    private static partial Regex NameRegex();

    public static bool IsDisposableName(string? name) => name is { Length: <= 128 } && NameRegex().IsMatch(name);

    public static bool IsLocalServer(string? dataSource)
    {
        if (string.IsNullOrWhiteSpace(dataSource)) return false;
        var s = dataSource.Trim();
        if (s.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase)) s = s[4..];
        if (s.StartsWith("np:", StringComparison.OrdinalIgnoreCase)) return false; // named pipes may name remote hosts
        var host = s.Split('\\')[0].Split(',')[0].Trim();
        return host.Equals("(localdb)", StringComparison.OrdinalIgnoreCase)
            || host.Equals(".", StringComparison.Ordinal)
            || host.Equals("(local)", StringComparison.OrdinalIgnoreCase)
            || host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || host.Equals("127.0.0.1", StringComparison.Ordinal)
            || host.Equals("::1", StringComparison.Ordinal)
            || host.Equals(Environment.MachineName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Static checks that need no connection. Throws when the target is not provably disposable by name and server.</summary>
    public static string EnsureNameAndServer(string connectionString)
    {
        SqlConnectionStringBuilder b;
        try { b = new SqlConnectionStringBuilder(connectionString); }
        catch (Exception) { throw new DisposableGuardException("The connection string is not valid."); }
        if (!IsDisposableName(b.InitialCatalog))
            throw new DisposableGuardException($"Refused: database name must match {NamePattern}.");
        if (!IsLocalServer(b.DataSource))
            throw new DisposableGuardException("Refused: the SQL Server must be local to this machine for disposable operations.");
        return b.InitialCatalog;
    }

    /// <summary>Static checks plus the marker table of an existing database.</summary>
    public static async Task<string> EnsureDisposableAsync(string connectionString, CancellationToken ct)
    {
        var name = EnsureNameAndServer(connectionString);
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "IF OBJECT_ID(N'eq.__DisposableMarker', N'U') IS NULL SELECT NULL ELSE SELECT TOP 1 DatabaseName FROM eq.__DisposableMarker";
        var marker = await cmd.ExecuteScalarAsync(ct);
        if (marker is not string markerName || !string.Equals(markerName, name, StringComparison.Ordinal))
            throw new DisposableGuardException("Refused: the database has no matching disposable marker (create it with create-disposable).");
        return name;
    }
}

public static class DisposableDatabase
{
    private static SqlConnectionStringBuilder Master(string connectionString)
    {
        var b = new SqlConnectionStringBuilder(connectionString) { InitialCatalog = "master" };
        return b;
    }

    /// <summary>Creates an empty database, enables READ_COMMITTED_SNAPSHOT and writes the marker. Fails if the database already exists.</summary>
    public static async Task CreateAsync(string connectionString, CancellationToken ct)
    {
        var name = DisposableGuard.EnsureNameAndServer(connectionString);
        var master = Master(connectionString).ConnectionString;
        await using (var conn = new SqlConnection(master))
        {
            await conn.OpenAsync(ct);
            await using var exists = conn.CreateCommand();
            exists.CommandText = "SELECT COUNT(*) FROM sys.databases WHERE name = @n";
            exists.Parameters.AddWithValue("@n", name);
            if ((int)(await exists.ExecuteScalarAsync(ct))! > 0)
                throw new DisposableGuardException("Refused: the database already exists. Drop it first or choose another disposable name.");
            // Name validated by the regex above ([A-Za-z0-9_] only), so quoting is safe.
            await using var create = conn.CreateCommand();
            create.CommandText = $"CREATE DATABASE [{name}]; ALTER DATABASE [{name}] SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;";
            await create.ExecuteNonQueryAsync(ct);
        }
        await using var db = new SqlConnection(connectionString);
        await db.OpenAsync(ct);
        await using var marker = db.CreateCommand();
        marker.CommandText = """
            IF SCHEMA_ID(N'eq') IS NULL EXEC(N'CREATE SCHEMA eq');
            CREATE TABLE eq.__DisposableMarker (DatabaseName nvarchar(128) NOT NULL PRIMARY KEY, CreatedUtc datetime2(3) NOT NULL, CreatedBy nvarchar(64) NOT NULL);
            INSERT INTO eq.__DisposableMarker VALUES (DB_NAME(), SYSUTCDATETIME(), N'AdminCli create-disposable');
            """;
        await marker.ExecuteNonQueryAsync(ct);
    }

    public static async Task MigrateAsync(string connectionString, CancellationToken ct)
    {
        await DisposableGuard.EnsureDisposableAsync(connectionString, ct);
        var options = new DbContextOptionsBuilder<EqDbContext>()
            .UseSqlServer(connectionString, sql => sql.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema))
            .Options;
        await using var context = new EqDbContext(options);
        await context.Database.MigrateAsync(ct);
    }

    public static async Task DropAsync(string connectionString, CancellationToken ct)
    {
        var name = await DisposableGuard.EnsureDisposableAsync(connectionString, ct);
        SqlConnection.ClearAllPools();
        await using var conn = new SqlConnection(Master(connectionString).ConnectionString);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}];";
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
