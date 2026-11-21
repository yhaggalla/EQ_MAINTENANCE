using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

public sealed class EqDbContext(DbContextOptions<EqDbContext> options) : DbContext(options)
{
    public const string Schema = "eq";
    public const string MigrationsHistoryTable = "__EFMigrationsHistory";

    public DbSet<UserProfile> UserProfiles => Set<UserProfile>();
    public DbSet<UserProfileRole> UserProfileRoles => Set<UserProfileRole>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<UserProfile>(e =>
        {
            e.ToTable("UserProfile", t =>
            {
                t.HasCheckConstraint("CK_UserProfile_StateHash", "LEN([PortalStateHash]) = 64");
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
            e.HasMany(x => x.Roles).WithOne().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UserProfileRole>(e =>
        {
            var allowed = string.Join(", ", EqRoles.All.Select(r => $"'{r}'"));
            e.ToTable("UserProfileRole", t => t.HasCheckConstraint("CK_UserProfileRole_Code", $"[RoleCode] IN ({allowed})"));
            e.HasKey(x => new { x.ProfileId, x.RoleCode });
            e.Property(x => x.RoleCode).HasMaxLength(64).IsUnicode(false).IsRequired();
        });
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
