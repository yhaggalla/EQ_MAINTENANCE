using Cict.EqMaintenance.Api.Endpoints;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Application.Provisioning;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Provisioning;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);

// ---- Options: bound from external configuration, validated at host start. No value is ever printed. ----
static void AddValidated<T, TValidator>(IServiceCollection s, Action<OptionsBuilder<T>> bind)
    where T : class where TValidator : class, IValidateOptions<T>
{
    s.AddSingleton<IValidateOptions<T>, TValidator>();
    bind(s.AddOptions<T>().ValidateOnStart());
}

AddValidated<EqHostOptions, EqHostOptionsValidator>(builder.Services, o => o.BindConfiguration(EqHostOptions.Section));
AddValidated<EqStorageOptions, EqStorageOptionsValidator>(builder.Services, o => o.BindConfiguration(EqStorageOptions.Section));
AddValidated<EqProvisioningOptions, EqProvisioningOptionsValidator>(builder.Services, o => o.BindConfiguration(EqProvisioningOptions.Section));
AddValidated<EqUiOptions, EqUiOptionsValidator>(builder.Services, o => o.BindConfiguration(EqUiOptions.Section));
AddValidated<EqDatabaseOptions, EqDatabaseOptionsValidator>(builder.Services,
    o => o.Configure<IConfiguration>((opt, cfg) => opt.ConnectionString = cfg.GetConnectionString(EqDatabaseOptions.ConnectionName) ?? ""));

// ---- Persistence and storage. No migration and no seeding at startup (D-08). ----
builder.Services.AddDbContext<EqDbContext>((sp, o) =>
    o.UseSqlServer(sp.GetRequiredService<IOptions<EqDatabaseOptions>>().Value.ConnectionString,
        sql => sql.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema).EnableRetryOnFailure()));
builder.Services.AddScoped<IUserProfileReader, UserProfileStore>();
builder.Services.AddScoped<IUserProvisioner, UserProfileProvisioner>();
builder.Services.AddSingleton<IFileStore>(sp => new FileSystemFileStore(sp.GetRequiredService<IOptions<EqStorageOptions>>().Value.RootPath!));
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddSingleton<ISpaFiles, WebRootSpaFiles>();
// P06: the Access matrix is stored in the database and cached per process (DATA_CONTRACT s14.3: re-read within 15 seconds).
builder.Services.AddSingleton<IAccessOverrideProvider, SqlAccessOverrideProvider>();
builder.Services.AddScoped<CommandRunner>();
builder.Services.AddScoped<ApprovalWork>();
builder.Services.AddScoped<ApprovalCommands>();
builder.Services.AddScoped<CatalogueAdmin>();
builder.Services.AddScoped<FleetAdmin>();
builder.Services.AddScoped<ParameterAdmin>();
builder.Services.AddScoped<SceneBindingAdmin>();
builder.Services.AddScoped<AccessMatrixAdmin>();
builder.Services.AddScoped<AuditRead>();
// P07: special jobs, manual status and the spare-part register. The completion fault injector is a no-op with no configuration;
// only the integration-test host replaces it (DATA_CONTRACT s5.1, JOB08).
builder.Services.AddSingleton<ICompletionFaultInjector, NoCompletionFaults>();
builder.Services.AddScoped<InstallationEngine>();
builder.Services.AddScoped<SparePartRegister>();
builder.Services.AddScoped<JobWork>();
builder.Services.AddScoped<StatusWork>();
builder.Services.AddScoped<TechnicalDataWork>();
// P08: protected documents, work evidence and scoped history. ProtectedFiles is the shared write/read path P08B reuses for FAC photos.
builder.Services.AddSingleton<Cict.EqMaintenance.Infrastructure.Files.ProtectedFiles>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Files.EvidenceWork>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Files.DocumentRead>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Files.SceneRead>();
builder.Services.AddScoped<HistoryQuery>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.ReadModels.FleetRead>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.ReadModels.ComponentHierarchy>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Imports.QcPartImporter>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Imports.RtgPartImporter>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.ReadModels.FacDashboardRead>();
// P08B: FAC section. Photos are re-encoded through the Windows imaging stack (D-313); other platforms refuse photo uploads (503).
builder.Services.AddSingleton<Cict.EqMaintenance.Infrastructure.Fac.IFacImageProcessor>(_ => OperatingSystem.IsWindows()
    ? new Cict.EqMaintenance.Infrastructure.Fac.WindowsFacImageProcessor()
    : new Cict.EqMaintenance.Infrastructure.Fac.UnavailableFacImageProcessor());
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Fac.FacQuery>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Fac.FacPhotos>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Fac.FacWork>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Fac.FacAdmin>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Fac.FacImport>();
builder.Services.AddScoped<Cict.EqMaintenance.Infrastructure.Exports.ExportService>();

// ---- Authentication: the shared Portal cookie (CictEng.Auth, audience urn:cict-eng:eq-maintenance) is the only scheme ----
builder.Services.AddEqSharedAuthentication(builder.Configuration);
builder.Services.AddScoped<ProvisioningCredentialFilter>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ProfileAuthorizer>();
builder.Services.AddScoped<EqRequestContext>();
builder.Services.AddScoped<IAuthorizationHandler, EqSessionHandler>();
builder.Services.AddScoped<IAuthorizationHandler, FeatureHandler>();
builder.Services.AddSingleton<IAuthorizationPolicyProvider, EqPolicyProvider>();
builder.Services.AddSingleton<IAuthorizationMiddlewareResultHandler, EqAuthorizationResultHandler>();
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(EqPolicyProvider.DenyPolicy())
    .AddPolicy(EqPolicies.Session, p => p.RequireAuthenticatedUser().AddRequirements(new EqSessionRequirement()));

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase);

var app = builder.Build();

// ---- Pipeline (ARCHITECTURE s5) ----
app.UsePathBase(EqPaths.PathBase);
app.UsePathBaseGuard();
app.UseProblemExceptionHandler();
app.UseSecurityHeaders();
app.UseProblemStatusPages();

var contentTypes = new FileExtensionContentTypeProvider();
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = app.Services.GetRequiredService<ISpaFiles>().Provider,
    ContentTypeProvider = contentTypes,
    ServeUnknownFileTypes = false,
    OnPrepareResponse = ctx =>
    {
        var h = ctx.Context.Response.Headers;
        h.CacheControl = ctx.File.Name.Equals("index.html", StringComparison.OrdinalIgnoreCase)
            ? "no-cache"
            : ctx.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "public, max-age=3600";
    },
});

app.UseRouting();
// Static files above only see requests that matched no endpoint; a file-like path that is not a built asset ends here as a JSON 404
// (never index.html, and never the authorization fallback's 401).
app.Use((ctx, next) => ctx.GetEndpoint() is null
    ? ProblemWriter.WriteAsync(ctx, StatusCodes.Status404NotFound, "not_found", "The requested resource was not found.")
    : next(ctx));
app.UseAuthentication();
app.UseMiddleware<BrowserRequestSecurityMiddleware>();
app.UseAuthorization();
app.MapEq();

app.Run();

/// <summary>Entry point type for WebApplicationFactory in the integration test project.</summary>
public partial class Program;
