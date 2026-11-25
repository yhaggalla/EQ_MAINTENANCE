using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

// Explicit disposable-database tooling (ARCHITECTURE s10, D-08, D-23). Every command refuses a target that is not provably
// disposable: database name EqMaintenanceDisposable_*, local server, and (except create) the matching marker table.
// The connection string is read from an environment variable and never printed. Nothing here runs at host startup.
const string defaultVar = "ConnectionStrings__EqMaintenance";

var command = args.Length > 0 ? args[0].ToLowerInvariant() : "help";
var varName = defaultVar;
var root = Directory.GetCurrentDirectory();
string? dir = null;
string? source = null;
string? storageRoot = Environment.GetEnvironmentVariable("EqStorage__RootPath");
var resolutions = new Dictionary<string, string>(StringComparer.Ordinal);
for (var i = 1; i < args.Length - 1; i++)
{
    switch (args[i])
    {
        case "--connection-env": varName = args[++i]; break;
        case "--root": root = Path.GetFullPath(args[++i]); break;
        case "--dir": dir = args[++i]; break;
        case "--source": source = args[++i]; break;
        case "--storage-root": storageRoot = args[++i]; break;
        case "--resolve":
            var parts = args[++i].Split('=', 2);
            if (parts.Length == 2) resolutions[parts[0]] = parts[1];
            break;
    }
}

if (command is "help" or "-h" or "--help")
{
    Console.WriteLine("""
        Cict.EqMaintenance.AdminCli <command> [--connection-env VARIABLE] [--root REPOSITORY]
          create-disposable        create an empty EqMaintenanceDisposable_* database on a local server and write the marker
          migrate                  apply EF Core migrations (disposable target only)
          check                    verify the target is disposable (no change)
          drop                     drop the disposable database
          import-equipment-types   create the reference types QC, RTG and ES when absent (no fleet facts)
          import-mechanisms        import documents/prompt-pack/reference/mechanisms-approved.json (checksum + invariant checks)
                                   [--resolve CODE=keep-admin|take-source ...] explicit decision for a reported conflict
          import-parameters        import the J526A drawing-family observations (major-parameters.json + assets/reference/*.json)
          register-scene-version   register a generated scene version [--dir artifacts/models/cict-j526a-sts-scene/1]
          promote-scene-assets     copy a registered version's GLB + manifest into protected storage (checksums must match the
                                   registration) [--dir artifacts/models/cict-j526a-sts-scene/1] --storage-root ABSOLUTE_PATH
          seed-fixtures            67 development assets (QC01-QC14, RTG01-RTG46, ES01-ES07), disposable databases only
          seed-demo                replay U1 EQ and FAC demo records and bind all QC/RTG scenes after seed-fixtures, disposable databases only
                                   --storage-root ABSOLUTE_PATH (or EqStorage__RootPath)
          import-drawings          register the supplied drawings, rasters and manuals listed in assets/reference/document-import.json
                                   --source "Drawings and manuals" (read only) --storage-root ABSOLUTE_PATH (or EqStorage__RootPath);
                                   checksums verified, Thumbs.db/~$* never imported, content stored once by sha256
        The connection string is read from the environment variable (default ConnectionStrings__EqMaintenance).
        Reports are printed as JSON; they contain no connection details.
        """);
    return 0;
}

var connection = Environment.GetEnvironmentVariable(varName);
if (string.IsNullOrWhiteSpace(connection))
{
    Console.Error.WriteLine($"Environment variable {varName} is not set.");
    return 2;
}

var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true };
EqDbContext NewContext() => new(new DbContextOptionsBuilder<EqDbContext>()
    .UseSqlServer(connection, sql => sql.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema).EnableRetryOnFailure())
    .Options);
string Ref(string relative) => Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar));
const string runBy = "AdminCli";

try
{
    using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(10));
    var clock = new SystemClock();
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
        case "import-equipment-types":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            await using var db = NewContext();
            Console.WriteLine(JsonSerializer.Serialize(await new ReferenceImporter(db, clock).ImportEquipmentTypesAsync(runBy, cts.Token), json));
            break;
        }
        case "import-mechanisms":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            await using var db = NewContext();
            var report = await new MechanismImporter(db, clock).ImportAsync(
                Ref("documents/prompt-pack/reference/mechanisms-approved.json"), Ref("documents/prompt-pack/reference/mechanisms-original.txt"),
                resolutions, runBy, cts.Token);
            Console.WriteLine(JsonSerializer.Serialize(report, json));
            if (report.Conflicts > 0) return 4;
            break;
        }
        case "import-parameters":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            await using var db = NewContext();
            var report = await new ReferenceImporter(db, clock).ImportParametersAsync(
                Ref("documents/prompt-pack/reference/major-parameters.json"), Ref("assets/reference/qc-component-parameters.json"),
                Ref("assets/reference/source-map-observations.json"), Ref("artifacts/models/cict-j526a-sts-scene/1/manifest.json"), runBy, cts.Token);
            Console.WriteLine(JsonSerializer.Serialize(report, json));
            break;
        }
        case "register-scene-version":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            await using var db = NewContext();
            var relative = dir ?? "artifacts/models/cict-j526a-sts-scene/1";
            var report = await new SceneRegistrar(db, clock).RegisterAsync(Ref(relative), relative.Replace('\\', '/'), runBy, cts.Token);
            Console.WriteLine(JsonSerializer.Serialize(report, json));
            break;
        }
        case "promote-scene-assets":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            var relative = dir ?? "artifacts/models/cict-j526a-sts-scene/1";
            var problems = Cict.EqMaintenance.Infrastructure.Storage.StoragePathValidator.Validate(storageRoot, Ref(relative), Ref("src/Cict.EqMaintenance.Api/wwwroot"), root);
            if (problems.Count > 0) { foreach (var p in problems) Console.Error.WriteLine(p.Replace("application content root and web root", "model folder, repository and web root")); return 2; }
            await using var db = NewContext();
            var store = new Cict.EqMaintenance.Infrastructure.Storage.FileSystemFileStore(storageRoot!);
            var report = await new Cict.EqMaintenance.Infrastructure.Files.SceneAssetPromoter(db, store, clock).PromoteAsync(Ref(relative), relative.Replace('\\', '/'), runBy, cts.Token);
            Console.WriteLine(JsonSerializer.Serialize(report, json));
            break;
        }
        case "seed-fixtures":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            await using var db = NewContext();
            Console.WriteLine(JsonSerializer.Serialize(await new FixtureSeeder(db, clock).SeedAsync(runBy, cts.Token), json));
            break;
        }
        case "seed-demo":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            if (!OperatingSystem.IsWindows())
                throw new ImportRefusedException("Refused: seed-demo needs the Windows FAC image processor.");
            var problems = Cict.EqMaintenance.Infrastructure.Storage.StoragePathValidator.Validate(storageRoot, root);
            if (problems.Count > 0)
            {
                foreach (var problem in problems)
                    Console.Error.WriteLine(problem.Replace("application content root and web root", "repository and web root"));
                return 2;
            }
            await using var db = NewContext();
            var store = new Cict.EqMaintenance.Infrastructure.Storage.FileSystemFileStore(storageRoot!);
            var sourceBytes = await File.ReadAllBytesAsync(Ref("assets/demo/u1-records.json"), cts.Token);
            var demo = new DemoSeeder(db, clock, store);
            await demo.CheckTargetAsync(cts.Token);
            var registrar = new SceneRegistrar(db, clock);
            var promoter = new Cict.EqMaintenance.Infrastructure.Files.SceneAssetPromoter(db, store, clock);
            foreach (var modelDir in new[] { "artifacts/models/cict-j526a-sts-scene/1", RtgModelReference.Directory })
            {
                var manifestSha = Cict.EqMaintenance.Infrastructure.Admin.Hashing.Sha256Hex(
                    await File.ReadAllBytesAsync(Path.Combine(Ref(modelDir), "manifest.json"), cts.Token));
                var version = await db.SceneModelVersions.AsNoTracking().SingleOrDefaultAsync(v => v.ManifestSha256 == manifestSha, cts.Token);
                if (version is null)
                {
                    var registration = await registrar.RegisterAsync(Ref(modelDir), modelDir, runBy, cts.Token);
                    if (registration.Status != "validated")
                        throw new ImportRefusedException($"Refused: {modelDir} did not pass registration: {string.Join(", ", registration.Errors)}.");
                }
                await promoter.PromoteAsync(Ref(modelDir), modelDir, runBy, cts.Token);
            }
            Console.WriteLine(JsonSerializer.Serialize(await demo.SeedAsync(sourceBytes, runBy, cts.Token), json));
            break;
        }
        case "import-drawings":
        {
            await DisposableGuard.EnsureDisposableAsync(connection, cts.Token);
            if (source is null) { Console.Error.WriteLine("--source FOLDER is required."); return 2; }
            var sourceFull = Path.GetFullPath(Path.IsPathRooted(source) ? source : Path.Combine(root, source));
            var problems = Cict.EqMaintenance.Infrastructure.Storage.StoragePathValidator.Validate(storageRoot, sourceFull, Ref("src/Cict.EqMaintenance.Api/wwwroot"), root);
            if (problems.Count > 0) { foreach (var p in problems) Console.Error.WriteLine(p.Replace("application content root and web root", "source folder, repository and web root")); return 2; }
            await using var db = NewContext();
            var store = new Cict.EqMaintenance.Infrastructure.Storage.FileSystemFileStore(storageRoot!);
            var report = await new DrawingImporter(db, store, clock).ImportAsync(sourceFull, Ref("assets/reference/document-import.json"),
                Ref("documents/prompt-pack/reference/drawing-register.json"), runBy, cts.Token);
            Console.WriteLine(JsonSerializer.Serialize(report, json));
            break;
        }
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
catch (ImportRefusedException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 5;
}
catch (EqProblemException ex)
{
    Console.Error.WriteLine($"Refused: {ex.Code}: {ex.Message}");
    return 5;
}
catch (Exception ex)
{
    // Type only: SQL messages can echo server names. Re-run with a debugger for details.
    Console.Error.WriteLine($"Failed: {ex.GetType().Name}");
    return 1;
}
