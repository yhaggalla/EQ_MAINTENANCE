using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Domain.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

public sealed partial class EqDbContext
{
    public DbSet<ApprovalRequest> ApprovalRequests => Set<ApprovalRequest>();

    private static void ConfigureApprovals(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ApprovalRequest>(entity =>
        {
            entity.ToTable("ApprovalRequest", table =>
            {
                table.HasCheckConstraint("CK_ApprovalRequest_Section", "[Section] IN ('EQ', 'FAC')");
                table.HasCheckConstraint("CK_ApprovalRequest_State", "[State] IN ('pending', 'approved', 'rejected', 'withdrawn', 'selfAuthorised')");
                table.HasCheckConstraint("CK_ApprovalRequest_Decision", "([State] = 'pending' AND [DecidedById] IS NULL AND [DecidedUtc] IS NULL) OR ([State] <> 'pending' AND [DecidedById] IS NOT NULL AND [DecidedUtc] IS NOT NULL AND ([State] NOT IN ('approved', 'rejected') OR [RequestedById] <> [DecidedById]))");
            });
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.Operation).HasMaxLength(64).IsUnicode(false);
            entity.Property(x => x.TargetKey).HasMaxLength(240).IsUnicode(false);
            entity.Property(x => x.Label).HasMaxLength(512);
            entity.Property(x => x.Section).HasMaxLength(3).IsUnicode(false);
            entity.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsConcurrencyToken();
            entity.Property(x => x.Reason).HasMaxLength(Domain.Common.Rules.ReasonMax);
            entity.Property(x => x.DecisionReason).HasMaxLength(Domain.Common.Rules.ReasonMax);
            entity.HasOne<UserProfile>().WithMany().HasForeignKey(x => x.RequestedById).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<UserProfile>().WithMany().HasForeignKey(x => x.DecidedById).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(x => new { x.State, x.Section, x.RequestedUtc });
            entity.HasIndex(x => new { x.RequestedById, x.RequestedUtc });
            entity.HasIndex(x => new { x.TargetKey, x.State });
        });
    }
}
