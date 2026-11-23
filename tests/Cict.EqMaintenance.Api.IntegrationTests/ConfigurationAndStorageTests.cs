using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Storage;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>Safe configuration validation: unsafe or missing settings stop the host and no value is echoed.</summary>
public class StartupValidationTests
{
    private static string Message(Func<EqFactory> make)
    {
        using var factory = make();
        var ex = Assert.ThrowsAny<Exception>(() => factory.CreateClient());
        var messages = new List<string>();
        for (Exception? e = ex; e is not null; e = e.InnerException) messages.Add(e.Message);
        return string.Join(" | ", messages);
    }

    [Fact]
    public void A_valid_configuration_starts()
    {
        using var f = new EqFactory();
        using var c = f.CreateClient();
    }

    [Fact]
    public void Missing_connection_string_stops_the_host()
    {
        var m = Message(() => new EqFactory { ConnectionString = null });
        Assert.Contains("ConnectionStrings:EqMaintenance is required", m);
    }

    [Theory]
    [InlineData("Server=(localdb)\\MSSQLLocalDB;Database=CictEqMaintenance;Integrated Security=true", "database name")]
    [InlineData("Server=prod-sql.example.internal;Database=EqMaintenanceDisposable_X;User Id=sa;Password=Sup3rSecretValue!", "local to this machine")]
    [InlineData("not a connection string", "not valid")]
    public void Development_style_environments_refuse_a_target_that_is_not_provably_disposable(string connection, string expectedFragment)
    {
        var m = Message(() => new EqFactory { ConnectionString = connection });
        Assert.Contains(expectedFragment, m);
        Assert.DoesNotContain("Sup3rSecretValue", m);
        Assert.DoesNotContain("prod-sql", m);
    }

    [Theory]
    [InlineData("relative\\path")]
    [InlineData("")]
    public void Storage_root_must_be_absolute(string root)
    {
        var m = Message(() => new EqFactory { StorageRoot = root });
        Assert.Contains("EqStorage:RootPath", m);
    }

    [Fact]
    public void Storage_root_inside_the_application_content_root_is_refused()
    {
        var inside = Path.Combine(P06.P06Database.RepoRoot, "src", "Cict.EqMaintenance.Api", "files"); // same folder as before, independent of the build output location (Repair-U2)
        var m = Message(() => new EqFactory { StorageRoot = Path.GetFullPath(inside) });
        Assert.Contains("outside the application content root and web root", m);
    }

    [Fact]
    public void Storage_root_inside_the_web_root_is_refused()
    {
        using var probe = new EqFactory();
        var problems = StoragePathValidator.Validate(Path.Combine(probe.WebRoot, "files"), AppContext.BaseDirectory, probe.WebRoot);
        Assert.NotEmpty(problems);
        Assert.DoesNotContain(probe.WebRoot, string.Join(' ', problems));
    }

    [Fact]
    public void Enabled_provisioning_needs_a_long_credential_and_never_echoes_it()
    {
        var m = Message(() =>
        {
            var f = new EqFactory();
            f.ExtraSettings["EqProvisioning:Enabled"] = "true";
            f.ExtraSettings["EqProvisioning:Credential"] = "short-secret";
            return f;
        });
        Assert.Contains("EqProvisioning:Credential must be at least 32 characters", m);
        Assert.DoesNotContain("short-secret", m);
    }

    [Fact]
    public void Canonical_origin_must_be_an_origin_and_https_outside_development()
    {
        var bad = Message(() => { var f = new EqFactory(); f.ExtraSettings["EqHost:CanonicalOrigin"] = "http://127.0.0.1:5310/eq-maintenance"; return f; });
        Assert.Contains("EqHost:CanonicalOrigin", bad);
        var plain = Message(() => new EqFactory { Environment = "Production", ConnectionString = "Server=x;Database=Y" }.WithOrigin("http://portal.example"));
        Assert.Contains("must use https", plain);
    }

    [Fact]
    public async Task Startup_never_creates_or_migrates_a_database()
    {
        // A valid disposable-looking but non-existent LocalDB name starts fine (no connection is made at startup) and nothing is created.
        using var f = new EqFactory { ConnectionString = "Server=(localdb)\\MSSQLLocalDB;Database=EqMaintenanceDisposable_NeverCreated;Integrated Security=true;Connect Timeout=2" };
        using var c = f.CreateClient();
        Assert.True((await c.GetAsync("/eq-maintenance/health/live")).IsSuccessStatusCode);
    }
}

internal static class FactoryExtensions
{
    public static EqFactory WithOrigin(this EqFactory f, string origin)
    {
        f.ExtraSettings["EqHost:CanonicalOrigin"] = origin;
        return f;
    }
}

public sealed class FileStoreTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("eq-store-").FullName;
    private readonly FileSystemFileStore _store;

    public FileStoreTests() => _store = new FileSystemFileStore(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    [Theory]
    [InlineData("sources/ab/abcdef0123")]
    [InlineData("evidence/2026/doc-0001.pdf")]
    [InlineData("models/v1/scene.glb")]
    [InlineData("fac-photos/2026/p1/thumb.jpg")]
    public void Server_generated_keys_are_valid(string key) => Assert.True(FileSystemFileStore.IsValidKey(key));

    [Theory]
    [InlineData("")]
    [InlineData("../outside")]
    [InlineData("a/../b")]
    [InlineData("a/./b")]
    [InlineData("/absolute")]
    [InlineData("C:/windows/win.ini")]
    [InlineData("C:\\windows\\win.ini")]
    [InlineData("a\\b")]
    [InlineData("a//b")]
    [InlineData("A/Upper")]
    [InlineData("name with space")]
    [InlineData("trailing/")]
    [InlineData("a/b.")]
    [InlineData("a/b.toolongextension")]
    [InlineData("a/b:stream")]
    [InlineData("a/%2e%2e/b")]
    [InlineData("con/../x")]
    public void Client_style_or_traversal_keys_are_refused(string key)
    {
        Assert.False(FileSystemFileStore.IsValidKey(key));
        Assert.Throws<FileStoreException>(() => _store.ExistsAsync(key, default).GetAwaiter().GetResult());
    }

    [Fact]
    public async Task Write_read_overwrite_delete_stay_inside_the_root()
    {
        await _store.WriteAsync("evidence/2026/doc-1.txt", new MemoryStream("one"u8.ToArray()), default);
        await _store.WriteAsync("evidence/2026/doc-1.txt", new MemoryStream("two"u8.ToArray()), default);
        await using (var s = await _store.OpenReadAsync("evidence/2026/doc-1.txt", default))
            Assert.Equal("two", await new StreamReader(s!).ReadToEndAsync());
        Assert.True(File.Exists(Path.Combine(_root, "evidence", "2026", "doc-1.txt")));
        Assert.Empty(Directory.GetFiles(_root, "*.tmp", SearchOption.AllDirectories));
        Assert.True(await _store.DeleteAsync("evidence/2026/doc-1.txt", default));
        Assert.False(await _store.DeleteAsync("evidence/2026/doc-1.txt", default));
        Assert.Null(await _store.OpenReadAsync("evidence/2026/doc-1.txt", default));
    }

    [Fact]
    public async Task Availability_probe_reports_writable_root_and_missing_root()
    {
        Assert.True(await _store.IsAvailableAsync(default));
        Assert.False(await new FileSystemFileStore(Path.Combine(_root, "missing")).IsAvailableAsync(default));
    }

    [Fact]
    public void A_relative_root_is_refused() => Assert.Throws<FileStoreException>(() => new FileSystemFileStore("relative"));

    [Fact]
    public void Storage_path_validator_rules()
    {
        var content = Path.Combine(Path.GetTempPath(), "eq-content");
        var web = Path.Combine(content, "wwwroot");
        Assert.NotEmpty(StoragePathValidator.Validate(null, content, web));
        Assert.NotEmpty(StoragePathValidator.Validate("relative", content, web));
        Assert.NotEmpty(StoragePathValidator.Validate(Path.Combine(content, "files"), content, web));
        Assert.NotEmpty(StoragePathValidator.Validate(web, content, web));
        Assert.NotEmpty(StoragePathValidator.Validate(Path.GetTempPath(), content, web)); // parent of the content root
        Assert.NotEmpty(StoragePathValidator.Validate(Path.Combine(Path.GetTempPath(), "x", "..", "y"), content, web));
        Assert.Empty(StoragePathValidator.Validate(Path.Combine(Path.GetTempPath(), "eq-protected-store"), content, web));
    }
}

public class DisposableGuardNameTests
{
    [Theory]
    [InlineData("EqMaintenanceDisposable_P04", true)]
    [InlineData("EqMaintenanceDisposable_a1_B2", true)]
    [InlineData("EqMaintenanceDisposable_", false)]
    [InlineData("CictEqMaintenance", false)]
    [InlineData("master", false)]
    [InlineData("eqmaintenancedisposable_x ", false)]
    [InlineData("EqMaintenanceDisposable_x]; DROP DATABASE master;--", false)]
    [InlineData("EqMaintenanceDisposable_x-y", false)]
    [InlineData("", false)]
    public void Name_rule(string name, bool expected) => Assert.Equal(expected, DisposableGuard.IsDisposableName(name));

    [Theory]
    [InlineData("(localdb)\\MSSQLLocalDB", true)]
    [InlineData(".\\SQLEXPRESS", true)]
    [InlineData("localhost", true)]
    [InlineData("tcp:localhost,1433", true)]
    [InlineData("127.0.0.1", true)]
    [InlineData("prod-sql01", false)]
    [InlineData("10.0.0.5", false)]
    [InlineData("tcp:db.example.com", false)]
    [InlineData("np:\\\\remote\\pipe\\sql\\query", false)]
    [InlineData("", false)]
    public void Server_rule(string dataSource, bool expected) => Assert.Equal(expected, DisposableGuard.IsLocalServer(dataSource));

    [Fact]
    public void Static_guard_refuses_a_production_style_name_without_connecting() =>
        Assert.Throws<DisposableGuardException>(() => DisposableGuard.EnsureNameAndServer("Server=(localdb)\\MSSQLLocalDB;Database=CictEqMaintenance;Integrated Security=true"));

    [Fact]
    public async Task Create_migrate_and_drop_refuse_non_disposable_targets_before_any_connection()
    {
        const string prod = "Server=prod-sql01;Database=CictEqMaintenance;Integrated Security=true;Connect Timeout=1";
        await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.CreateAsync(prod, default));
        await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.MigrateAsync(prod, default));
        await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.DropAsync(prod, default));
        const string remoteDisposable = "Server=prod-sql01;Database=EqMaintenanceDisposable_X;Integrated Security=true;Connect Timeout=1";
        await Assert.ThrowsAsync<DisposableGuardException>(() => DisposableDatabase.DropAsync(remoteDisposable, default));
    }
}
