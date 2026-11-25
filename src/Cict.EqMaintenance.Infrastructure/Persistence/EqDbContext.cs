using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

public sealed partial class EqDbContext(DbContextOptions<EqDbContext> options) : DbContext(options)
{
    public const string Schema = "eq";
    public const string MigrationsHistoryTable = "__EFMigrationsHistory";

    public DbSet<UserProfile> UserProfiles => Set<UserProfile>();
    public DbSet<UserProfileRole> UserProfileRoles => Set<UserProfileRole>();
    public DbSet<ProvisioningEvent> ProvisioningEvents => Set<ProvisioningEvent>();
    public DbSet<AuditEntry> AuditEntries => Set<AuditEntry>();

    /// <summary>
    /// P07 (D-286): every DateTime in this schema is a UTC audit instant (DATA_CONTRACT s1). Values read back from datetime2 are
    /// marked DateTimeKind.Utc so the API writes ISO 8601 with "Z" and clients convert them to Asia/Colombo correctly. Business dates
    /// are DateOnly and unaffected. The stored values and the schema do not change.
    /// </summary>
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcKindConverter>();
        configurationBuilder.Properties<DateTime?>().HaveConversion<UtcKindConverter>();
    }

    private sealed class UtcKindConverter() : Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Local ? v.ToUniversalTime() : v,
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<UserProfile>(e =>
        {
            e.ToTable("UserProfile", t =>
            {
                t.HasCheckConstraint("CK_UserProfile_StateHash", "LEN([PortalStateHash]) = 64");
                t.HasCheckConstraint("CK_UserProfile_EngineeringHierarchy", "([EngineeringSection] IS NULL OR [EngineeringSection] IN ('EQ', 'FAC')) AND ([EngineeringLevel] = 'user' OR ([EngineeringLevel] IN ('sectionHead', 'hod') AND [EngineeringSection] IS NOT NULL))");
            });
            e.HasKey(x => x.ProfileId);
            e.Property(x => x.ProfileId).ValueGeneratedNever();
            e.Property(x => x.PortalSubjectId).IsRequired();
            e.HasIndex(x => x.PortalSubjectId).IsUnique();
            e.Property(x => x.UserName).HasMaxLength(256).IsRequired();
            e.Property(x => x.NormalizedUserName).HasMaxLength(256).IsRequired();
            e.HasIndex(x => x.NormalizedUserName).IsUnique();
            e.Property(x => x.DisplayName).HasMaxLength(256).IsRequired();
            e.Property(x => x.Email).HasMaxLength(320);
            e.Property(x => x.PortalStateHash).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.CreatedUtc).HasColumnType("datetime2(3)");
            e.Property(x => x.UpdatedUtc).HasColumnType("datetime2(3)");
            e.Property(x => x.EngineeringSection).HasMaxLength(3).IsUnicode(false);
            e.Property(x => x.EngineeringLevel).HasMaxLength(16).IsUnicode(false).HasDefaultValue(EngineeringHierarchy.User);
            e.Property(x => x.HierarchyVersion).IsConcurrencyToken();
            e.HasIndex(x => x.EngineeringLevel, "UX_UserProfile_ActiveEngineeringHod").IsUnique().HasFilter("[IsActive] = 1 AND [EngineeringLevel] = 'hod'");
            e.HasIndex(x => x.EngineeringSection, "UX_UserProfile_ActiveEngineeringSectionHead").IsUnique().HasFilter("[IsActive] = 1 AND [EngineeringLevel] = 'sectionHead'");
            e.HasMany(x => x.Roles).WithOne().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UserProfileRole>(e =>
        {
            var allowed = string.Join(", ", EqRoles.All.Select(r => $"'{r}'"));
            e.ToTable("UserProfileRole", t => t.HasCheckConstraint("CK_UserProfileRole_Code", $"[RoleCode] IN ({allowed})"));
            e.HasKey(x => new { x.ProfileId, x.RoleCode });
            e.Property(x => x.RoleCode).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.GrantedUtc).HasColumnType("datetime2(3)");
        });

        modelBuilder.Entity<ProvisioningEvent>(e =>
        {
            e.ToTable("ProvisioningEvent", t =>
            {
                t.HasCheckConstraint("CK_ProvisioningEvent_Outcome", "[Outcome] IN ('created', 'updated', 'unchanged', 'rejected')");
                t.HasCheckConstraint("CK_ProvisioningEvent_Failure", "([Outcome] = 'rejected' AND [FailureCode] IS NOT NULL) OR ([Outcome] <> 'rejected' AND [FailureCode] IS NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).UseIdentityColumn();
            e.Property(x => x.Outcome).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.StateHash).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.RolesJson).HasMaxLength(400).IsUnicode(false).IsRequired();
            e.Property(x => x.CorrelationId).HasMaxLength(128).IsUnicode(false).IsRequired();
            e.Property(x => x.FailureCode).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.OccurredUtc).HasColumnType("datetime2(3)");
            e.HasIndex(x => new { x.SubjectId, x.Id });
        });

        modelBuilder.Entity<AuditEntry>(e =>
        {
            e.ToTable("AuditEntry");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).UseIdentityColumn();
            e.Property(x => x.OccurredUtc).HasColumnType("datetime2(3)");
            e.Property(x => x.Action).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.EntityType).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.EntityId).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.CorrelationId).HasMaxLength(128).IsUnicode(false).IsRequired();
            e.Property(x => x.IdempotencyKey).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.Reason).HasMaxLength(1000);
            e.Property(x => x.BeforeJson).HasMaxLength(AuditEntry.MaxJsonLength);
            e.Property(x => x.AfterJson).HasMaxLength(AuditEntry.MaxJsonLength);
            e.HasIndex(x => new { x.EntityType, x.EntityId, x.Id });
            e.HasIndex(x => x.OccurredUtc);
            e.HasIndex(x => new { x.EquipmentId, x.Id });
        });

        ConfigureDomain(modelBuilder);
        ConfigureDocuments(modelBuilder);
        ConfigureFac(modelBuilder);
        ConfigureApprovals(modelBuilder);
    }
}

/// <summary>
/// Design-time only (dotnet ef). It never connects to anything when adding a migration; the placeholder name is not a real target.
/// A real connection for design-time operations comes from EQ_DESIGN_TIME_CONNECTION, never from source.
/// </summary>
public sealed class EqDbContextDesignFactory : IDesignTimeDbContextFactory<EqDbContext>
{
    public EqDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("EQ_DESIGN_TIME_CONNECTION")
            ?? "Server=(localdb)\\placeholder;Database=EqMaintenanceDisposable_DesignTime;Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EqDbContext>()
            .UseSqlServer(connection, sql => sql.MigrationsHistoryTable(EqDbContext.MigrationsHistoryTable, EqDbContext.Schema))
            .Options;
        return new EqDbContext(options);
    }
}

public sealed class UserProfileStore(EqDbContext db) : IUserProfileReader
{
    public Task<UserProfile?> FindBoundAsync(Guid profileId, Guid portalSubjectId, CancellationToken ct) =>
        db.UserProfiles.AsNoTracking().Include(p => p.Roles)
            .FirstOrDefaultAsync(p => p.ProfileId == profileId && p.PortalSubjectId == portalSubjectId, ct);
}
