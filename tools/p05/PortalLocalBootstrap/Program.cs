using System.Text.RegularExpressions;
using CictEng.Identity.Authentication;
using CictEng.Identity.Domain;
using CictEng.Identity.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

// P05 local-only Identity bootstrap. Inputs come from environment variables and are never printed:
//   P05_IDENTITY_CONNECTION  LocalDB connection to EqMaintenanceDisposable_Identity_<runid>
//   P05_ADMIN_USERNAME / P05_ADMIN_PASSWORD  the one synthetic PortalAdmin (bootstrap only)
// Commands: bootstrap (create + marker + Portal migrations + catalog seed + PortalAdmin), check, drop.
// The eq-maintenance application stays DISABLED here; the walkthrough enables it through the audited PortalAdmin endpoint.

const string MarkerTable = "eqp05.DisposableMarker";
var namePattern = new Regex("^EqMaintenanceDisposable_Identity_[A-Za-z0-9_]+$", RegexOptions.CultureInvariant);
var command = args.Length > 0 ? args[0] : "help";
var connection = Environment.GetEnvironmentVariable("P05_IDENTITY_CONNECTION");
if (command is not ("bootstrap" or "check" or "drop") || string.IsNullOrWhiteSpace(connection))
{
    Console.Error.WriteLine("Usage: PortalLocalBootstrap bootstrap|check|drop   (P05_IDENTITY_CONNECTION must be set)");
    return 2;
}

SqlConnectionStringBuilder target;
try { target = new SqlConnectionStringBuilder(connection); }
catch (Exception) { Console.Error.WriteLine("Refused: the connection string is not valid."); return 3; }
var database = target.InitialCatalog;
if (!namePattern.IsMatch(database) || !string.Equals(target.DataSource, @"(localdb)\MSSQLLocalDB", StringComparison.OrdinalIgnoreCase))
{
    Console.Error.WriteLine("Refused: target must be (localdb)\\MSSQLLocalDB and a database named EqMaintenanceDisposable_Identity_*.");
    return 3;
}
var master = new SqlConnectionStringBuilder(connection) { InitialCatalog = "master" }.ConnectionString;

try
{
    switch (command)
    {
        case "bootstrap":
            await CreateWithMarkerAsync();
            await BootstrapAsync();
            Console.WriteLine($"Bootstrapped isolated Identity database {database} (eq-maintenance registered, disabled).");
            return 0;
        case "check":
            await RequireMarkerAsync();
            Console.WriteLine($"OK: {database} is a marked P05 disposable Identity database.");
            return 0;
        default:
            await RequireMarkerAsync();
            SqlConnection.ClearAllPools();
            await using (var conn = new SqlConnection(master))
            {
                await conn.OpenAsync();
                await using var cmd = conn.CreateCommand();
                cmd.CommandText = $"ALTER DATABASE [{database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database}];";
                await cmd.ExecuteNonQueryAsync();
            }
            Console.WriteLine($"Dropped {database}.");
            return 0;
    }
}
catch (InvalidOperationException ex) when (ex.Message.StartsWith("Refused", StringComparison.Ordinal))
{
    Console.Error.WriteLine(ex.Message);
    return 3;
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Failed: {ex.GetType().Name}");
    return 1;
}

async Task CreateWithMarkerAsync()
{
    await using (var conn = new SqlConnection(master))
    {
        await conn.OpenAsync();
        await using var exists = conn.CreateCommand();
        exists.CommandText = "SELECT COUNT(*) FROM sys.databases WHERE name = @n";
        exists.Parameters.AddWithValue("@n", database);
        if ((int)(await exists.ExecuteScalarAsync())! > 0)
            throw new InvalidOperationException("Refused: the database already exists; drop it first or use a new run id.");
        await using var create = conn.CreateCommand();
        create.CommandText = $"CREATE DATABASE [{database}];"; // name validated by the pattern above
        await create.ExecuteNonQueryAsync();
    }
    await using var db = new SqlConnection(connection);
    await db.OpenAsync();
    await using var marker = db.CreateCommand();
    marker.CommandText = $"""
        EXEC(N'CREATE SCHEMA eqp05');
        CREATE TABLE {MarkerTable} (DatabaseName nvarchar(128) NOT NULL PRIMARY KEY, CreatedUtc datetime2(3) NOT NULL, CreatedBy nvarchar(64) NOT NULL);
        INSERT INTO {MarkerTable} VALUES (DB_NAME(), SYSUTCDATETIME(), N'EQ P05 PortalLocalBootstrap');
        """;
    await marker.ExecuteNonQueryAsync();
}

async Task RequireMarkerAsync()
{
    await using var db = new SqlConnection(connection);
    await db.OpenAsync();
    await using var cmd = db.CreateCommand();
    cmd.CommandText = $"IF OBJECT_ID(N'{MarkerTable}', N'U') IS NULL SELECT NULL ELSE SELECT TOP 1 DatabaseName FROM {MarkerTable}";
    if (await cmd.ExecuteScalarAsync() is not string name || name != database)
        throw new InvalidOperationException("Refused: the database has no matching P05 disposable marker.");
}

async Task BootstrapAsync()
{
    var userName = Environment.GetEnvironmentVariable("P05_ADMIN_USERNAME");
    var password = Environment.GetEnvironmentVariable("P05_ADMIN_PASSWORD");
    if (string.IsNullOrWhiteSpace(userName) || string.IsNullOrWhiteSpace(password))
        throw new InvalidOperationException("Refused: P05_ADMIN_USERNAME and P05_ADMIN_PASSWORD are required for bootstrap.");

    var services = new ServiceCollection();
    services.AddIdentityPersistence(connection);
    await using var provider = services.BuildServiceProvider();
    await using var scope = provider.CreateAsyncScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
    await dbContext.Database.MigrateAsync();
    var now = DateTimeOffset.UtcNow;
    await scope.ServiceProvider.GetRequiredService<IdentityCatalogSeeder>().SeedAsync(now);

    var email = $"{IdentityNormalization.NormalizeUserName(userName).ToLowerInvariant()}@example.test";
    var user = new IdentityUser
    {
        SubjectId = Guid.NewGuid(),
        UserName = userName,
        DisplayName = "P05 Synthetic Portal Admin",
        Email = email,
        NormalizedEmail = IdentityNormalization.NormalizeEmail(email),
        Status = UserStatus.Active,
        CredentialState = CredentialState.None,
        CreatedUtc = now,
        UpdatedUtc = now,
    };
    dbContext.Users.Add(user);
    await dbContext.SaveChangesAsync();
    await new IdentityPasswordService(dbContext).SetPasswordAsync(user.SubjectId, password, temporary: false, now);
    var portalAdmin = await dbContext.Roles.SingleAsync(item => item.Code == "portal:admin");
    dbContext.UserRoleGrants.Add(new UserRoleGrant
    {
        GrantId = Guid.NewGuid(),
        SubjectId = user.SubjectId,
        RoleId = portalAdmin.RoleId,
        ApplicationId = portalAdmin.ApplicationId,
        GrantSource = "P05LocalBootstrap",
        GrantedUtc = now,
    });
    await dbContext.SaveChangesAsync();
    var eq = await dbContext.Applications.AsNoTracking().SingleAsync(item => item.Code == "eq-maintenance");
    if (eq.IsEnabled) throw new InvalidOperationException("Refused: eq-maintenance must start disabled.");
}
