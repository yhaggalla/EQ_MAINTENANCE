using System.Reflection;
using System.Text.RegularExpressions;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Xunit;

namespace Cict.EqMaintenance.Architecture.Tests;

public class ArchitectureTests
{
    private static readonly Assembly Domain = typeof(EqRoles).Assembly;
    private static readonly Assembly Application = typeof(AccessEvaluator).Assembly;
    private static readonly Assembly Infrastructure = typeof(EqDbContext).Assembly;
    private static readonly Assembly Api = typeof(EqAuthentication).Assembly;

    private static IEnumerable<string> Refs(Assembly a) =>
        a.GetReferencedAssemblies().Select(r => r.Name!).Where(n => n.StartsWith("Cict.EqMaintenance", StringComparison.Ordinal));

    [Fact]
    public void Domain_has_no_project_or_framework_dependencies()
    {
        Assert.Empty(Refs(Domain));
        Assert.DoesNotContain(Domain.GetReferencedAssemblies(), r => r.Name!.StartsWith("Microsoft.EntityFrameworkCore") || r.Name.StartsWith("Microsoft.AspNetCore"));
    }

    [Fact]
    public void Application_depends_only_on_Domain()
    {
        Assert.Equal(["Cict.EqMaintenance.Domain"], Refs(Application).Distinct().Order());
        Assert.DoesNotContain(Application.GetReferencedAssemblies(), r => r.Name!.StartsWith("Microsoft.EntityFrameworkCore") || r.Name.StartsWith("Microsoft.AspNetCore"));
    }

    [Fact]
    public void Infrastructure_does_not_depend_on_the_host() =>
        Assert.DoesNotContain("Cict.EqMaintenance.Api", Refs(Infrastructure));

    [Fact]
    public void Api_does_not_depend_on_the_admin_cli() =>
        Assert.DoesNotContain("Cict.EqMaintenance.AdminCli", Refs(Api));

    [Fact]
    public void The_runtime_host_defines_no_authentication_handler_of_its_own()
    {
        // P05: the only scheme is the shared CictEng.Auth cookie scheme from the contract package. Test authentication handlers
        // live only in test projects (Master control, AUTH06).
        var handlers = Api.GetTypes().Where(t => !t.IsAbstract && typeof(IAuthenticationHandler).IsAssignableFrom(t)).Select(t => t.Name).ToList();
        Assert.Empty(handlers);
        Assert.Contains(Api.GetReferencedAssemblies(), r => r.Name == "CictEng.Auth");
        Assert.DoesNotContain(Api.GetTypes(), t => t.Name.Contains("TestAuth", StringComparison.OrdinalIgnoreCase) || t.Name.Contains("Bypass", StringComparison.OrdinalIgnoreCase));
    }

    private static string RepoRoot()
    {
        // Repair-U2: EQ_REPO_ROOT names the repository when the tests run from an isolated --artifacts-path build outside it.
        if (Environment.GetEnvironmentVariable("EQ_REPO_ROOT") is { Length: > 0 } explicitRoot && File.Exists(Path.Combine(explicitRoot, "Cict.EqMaintenance.sln"))) return Path.GetFullPath(explicitRoot);
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Cict.EqMaintenance.sln"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Repository root not found");
    }

    private static IEnumerable<string> SourceFiles(params string[] extensions)
    {
        var src = Path.Combine(RepoRoot(), "src");
        var skip = new[] { "node_modules", $"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}", $"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", "wwwroot", "dist", "dist-prototype", "package-lock.json" };
        return Directory.EnumerateFiles(src, "*", SearchOption.AllDirectories)
            .Where(f => extensions.Contains(Path.GetExtension(f), StringComparer.OrdinalIgnoreCase) && !skip.Any(s => f.Contains(s, StringComparison.OrdinalIgnoreCase)));
    }

    [Fact]
    public void Source_contains_no_cmms_integration()
    {
        // CMMS integration is withdrawn (revision 7). Only exact saved-link redirect literals are permitted (AM07);
        // these do not call an API. Web regression tests deliberately exercise those removed links.
        static string RuntimeText(string f)
        {
            var text = File.ReadAllText(f);
            if (Path.GetRelativePath(RepoRoot(), f).Replace('\\', '/') == "src/eq-web/src/app/routes.tsx")
                foreach (var path in new[] { "eq/jobs/cmms", "cmms", "cmms/*", "admin/cmms", "admin/cmms/*", "admin/eq/cmms", "admin/eq/cmms/*" })
                    text = text.Replace("'" + path + "'", "''", StringComparison.Ordinal);
            return text;
        }
        var hits = SourceFiles(".cs", ".ts", ".tsx", ".json", ".mjs", ".css", ".html")
            .Where(f => Path.GetFileName(f) != "check-bundle.mjs") // the bundle guard names the withdrawn host to forbid it
            .Where(f => !f.EndsWith(".test.ts", StringComparison.Ordinal) && !f.EndsWith(".test.tsx", StringComparison.Ordinal))
            .Where(f => Regex.IsMatch(RuntimeText(f), @"zmms\.lk|cmms", RegexOptions.IgnoreCase))
            .Select(f => Path.GetRelativePath(RepoRoot(), f)).ToList();
        Assert.Empty(hits);
    }

    [Fact]
    public void Authentication_handlers_and_anonymous_endpoints_are_confined_to_known_files()
    {
        var all = SourceFiles(".cs").ToList();
        var handlerFiles = all.Where(f => Regex.IsMatch(File.ReadAllText(f), @":\s*AuthenticationHandler<")).Select(Path.GetFileName).ToList();
        Assert.Empty(handlerFiles);
        var anon = all.Where(f => File.ReadAllText(f).Contains("AllowAnonymous", StringComparison.Ordinal)).Select(Path.GetFileName).Order().ToList();
        Assert.Equal(["Endpoints.cs"], anon);
    }

    [Fact]
    public void No_secret_like_literals_are_committed_in_source_or_example_configuration()
    {
        var pattern = new Regex(@"(Password|Pwd)\s*=\s*[^;<""\s]+|Bearer\s+[A-Za-z0-9\-_]{20,}|eyJ[A-Za-z0-9_\-]{20,}\.", RegexOptions.IgnoreCase);
        var hits = SourceFiles(".cs", ".ts", ".tsx", ".json").Where(f => pattern.IsMatch(File.ReadAllText(f))).Select(f => Path.GetRelativePath(RepoRoot(), f)).ToList();
        Assert.Empty(hits);
    }

    [Fact]
    public void The_production_web_entry_never_imports_prototype_code()
    {
        var web = Path.Combine(RepoRoot(), "src", "eq-web", "src");
        var hits = Directory.EnumerateFiles(web, "*.ts*", SearchOption.AllDirectories)
            .Where(f => !f.EndsWith(".test.ts") && !f.EndsWith(".test.tsx"))
            .Where(f => Regex.IsMatch(File.ReadAllText(f), @"from\s+['""][^'""]*prototype/"))
            .Select(f => Path.GetRelativePath(RepoRoot(), f)).ToList();
        Assert.Empty(hits);
    }

    [Fact]
    public void Every_toggleable_cell_has_a_known_role_and_feature() =>
        Assert.All(AccessCeiling.ToggleableCells(), c => { Assert.True(EqRoles.IsKnown(c.Role)); Assert.True(EqFeatures.IsKnown(c.Feature)); });
}
