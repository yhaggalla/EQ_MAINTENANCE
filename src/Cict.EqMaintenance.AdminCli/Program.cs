using Cict.EqMaintenance.Infrastructure.Persistence;

// Explicit disposable-database tooling (ARCHITECTURE s10, D-08, D-23). Every command refuses a target that is not provably
// disposable: database name EqMaintenanceDisposable_*, local server, and (except create) the matching marker table.
// The connection string is read from an environment variable and never printed.
const string defaultVar = "ConnectionStrings__EqMaintenance";

var command = args.Length > 0 ? args[0].ToLowerInvariant() : "help";
var varName = defaultVar;
for (var i = 1; i < args.Length - 1; i++)
    if (args[i] == "--connection-env") varName = args[i + 1];

if (command is "help" or "-h" or "--help")
{
    Console.WriteLine("""
        Cict.EqMaintenance.AdminCli <command> [--connection-env VARIABLE]
          create-disposable   create an empty EqMaintenanceDisposable_* database on a local server and write the marker
          migrate             apply EF Core migrations (disposable target only)
          check               verify the target is disposable (no change)
          drop                drop the disposable database
        The connection string is read from the environment variable (default ConnectionStrings__EqMaintenance).
        Import and fixture commands are not part of P04.
        """);
    return 0;
}

var connection = Environment.GetEnvironmentVariable(varName);
if (string.IsNullOrWhiteSpace(connection))
{
    Console.Error.WriteLine($"Environment variable {varName} is not set.");
    return 2;
}

try
{
    using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(5));
    switch (command)
    {
        case "create-disposable":
            await DisposableDatabase.CreateAsync(connection, cts.Token);
            Console.WriteLine("Created disposable database and marker.");
            break;
        case "migrate":
            await DisposableDatabase.MigrateAsync(connection, cts.Token);
            Console.WriteLine("Migrations applied.");
            break;
        case "check":
            var name = await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            Console.WriteLine($"OK: {name} is a marked disposable database on a local server.");
            break;
        case "drop":
            await DisposableDatabase.DropAsync(connection, cts.Token);
            Console.WriteLine("Dropped disposable database.");
            break;
        default:
            Console.Error.WriteLine($"Unknown command '{command}'. Run with 'help'.");
            return 2;
    }
    return 0;
}
catch (DisposableGuardException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 3;
}
catch (Exception ex)
{
    // Type only: SQL messages can echo server names. Re-run with a debugger for details.
    Console.Error.WriteLine($"Failed: {ex.GetType().Name}");
    return 1;
}
