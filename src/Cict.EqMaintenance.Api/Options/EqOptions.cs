using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Storage;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.Options;

public static class EqPaths
{
    /// <summary>Fixed browser base path (APPROVED_REQUIREMENTS s8). Not configurable.</summary>
    public const string PathBase = "/eq-maintenance";
    public const string ApiBase = "/api/v1";
}

public sealed class EqHostOptions
{
    public const string Section = "EqHost";
    public string CanonicalOrigin { get; set; } = "";
}

public sealed class EqStorageOptions
{
    public const string Section = "EqStorage";
    public string? RootPath { get; set; }
    /// <summary>P08: maximum EQ work-evidence file size (DATA s3.9: 20 MiB, configurable between 1 and 100 MiB).</summary>
    public long MaxEvidenceBytes { get; set; } = 20L * 1024 * 1024;
}

/// <summary>
/// Server-to-server convergence from the Portal (API_CONTRACT s5). Disabled by default; when enabled the route
/// <c>PUT /eq-maintenance/internal/provisioning/users/{subjectId}</c> is mapped and accepts only the runtime credential in
/// <see cref="CredentialHeader"/> (the same header Identity's connector sends). The credential never comes from source.
/// </summary>
public sealed class EqProvisioningOptions
{
    public const string Section = "EqProvisioning";
    public const string CredentialHeader = "X-CICT-Provisioning-Credential";
    public const int MinimumCredentialLength = 32;
    public bool Enabled { get; set; }
    public string? Credential { get; set; }
}

public sealed class EqUiOptions
{
    public const string Section = "EqUi";
    public int FleetRefreshSeconds { get; set; } = 60;
    public int FacDashboardRefreshSeconds { get; set; } = 60;
}

public sealed class EqDatabaseOptions
{
    public const string ConnectionName = "EqMaintenance";
    public string ConnectionString { get; set; } = "";
}

internal static class Validation
{
    public static ValidateOptionsResult Result(List<string> problems) =>
        problems.Count == 0 ? ValidateOptionsResult.Success : ValidateOptionsResult.Fail(problems);
}

/// <summary>Startup validation (ARCHITECTURE s5 step 1). Messages name the setting, never its value.</summary>
public sealed class EqHostOptionsValidator(IHostEnvironment env) : IValidateOptions<EqHostOptions>
{
    public ValidateOptionsResult Validate(string? name, EqHostOptions o)
    {
        var problems = new List<string>();
        if (!Uri.TryCreate(o.CanonicalOrigin, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            || uri.AbsolutePath != "/" || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment) || !string.IsNullOrEmpty(uri.UserInfo))
            problems.Add("EqHost:CanonicalOrigin must be an absolute http(s) origin without path, query or credentials.");
        else if (!env.IsDevelopment() && !env.IsEnvironment("Testing") && uri.Scheme != Uri.UriSchemeHttps)
            problems.Add("EqHost:CanonicalOrigin must use https outside development.");
        return Validation.Result(problems);
    }
}

public sealed class EqStorageOptionsValidator(IHostEnvironment env, IWebHostEnvironment web) : IValidateOptions<EqStorageOptions>
{
    public ValidateOptionsResult Validate(string? name, EqStorageOptions o)
    {
        var problems = StoragePathValidator.Validate(o.RootPath, env.ContentRootPath, web.WebRootPath).ToList();
        if (o.MaxEvidenceBytes is < 1024 * 1024 or > 100L * 1024 * 1024) problems.Add("EqStorage:MaxEvidenceBytes must be between 1 MiB and 100 MiB.");
        return Validation.Result(problems);
    }
}

public sealed class EqProvisioningOptionsValidator : IValidateOptions<EqProvisioningOptions>
{
    public ValidateOptionsResult Validate(string? name, EqProvisioningOptions o)
    {
        var problems = new List<string>();
        if (o.Enabled && (o.Credential is null || o.Credential.Trim().Length < EqProvisioningOptions.MinimumCredentialLength || o.Credential != o.Credential.Trim()))
            problems.Add("EqProvisioning:Credential must be at least 32 characters without surrounding spaces when provisioning is enabled.");
        return Validation.Result(problems);
    }
}

public sealed class EqUiOptionsValidator : IValidateOptions<EqUiOptions>
{
    public ValidateOptionsResult Validate(string? name, EqUiOptions o)
    {
        var problems = new List<string>();
        if (o.FleetRefreshSeconds is < 15 or > 3600) problems.Add("EqUi:FleetRefreshSeconds must be between 15 and 3600.");
        if (o.FacDashboardRefreshSeconds is < 15 or > 3600) problems.Add("EqUi:FacDashboardRefreshSeconds must be between 15 and 3600.");
        return Validation.Result(problems);
    }
}

/// <summary>
/// The connection comes only from external configuration. In Development and Testing the target must be provably disposable by name
/// and local server (D-08): the host never talks to an unknown database while developing. Production targets are validated in P12.
/// </summary>
public sealed class EqDatabaseOptionsValidator(IHostEnvironment env) : IValidateOptions<EqDatabaseOptions>
{
    public ValidateOptionsResult Validate(string? name, EqDatabaseOptions o)
    {
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(o.ConnectionString))
            problems.Add("ConnectionStrings:EqMaintenance is required (set it outside source control).");
        else if (env.IsDevelopment() || env.IsEnvironment("Testing"))
        {
            try { DisposableGuard.EnsureNameAndServer(o.ConnectionString); }
            catch (DisposableGuardException ex) { problems.Add("ConnectionStrings:EqMaintenance: " + ex.Message); }
        }
        return Validation.Result(problems);
    }
}
