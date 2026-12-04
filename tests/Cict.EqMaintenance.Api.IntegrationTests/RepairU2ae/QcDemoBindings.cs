using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ae;

/// <summary>
/// Repair-U2ae (D-544) test setup: the demo seed moves each new QC binding to scene version 4 after the workbook import. A test that
/// simulates a database from before Repair-U2ae (every version 3 position node bound, the import's D-503 remap on version 3) makes each
/// QC's superseded version 3 binding active again; the version 4 binding becomes superseded. Bindings never change positions or history.
/// </summary>
internal static class QcDemoBindings
{
    private const string QcScene = "cict-j526a-sts-scene";

    public static async Task<int> RestoreVersion3Async(EqDbContext db)
    {
        var versions = await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
                              where s.Code == QcScene && (v.Version == 3 || v.Version == 4) select new { v.Id, v.Version }).ToListAsync();
        var (v3, v4) = (versions.Single(v => v.Version == 3).Id, versions.Single(v => v.Version == 4).Id);
        var moved = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.Status == BindingStatuses.Active && b.SceneModelVersionId == v4)
            .Select(b => new { b.Id, b.EquipmentId }).ToListAsync();
        foreach (var binding in moved)
        {
            var earlier = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.EquipmentId == binding.EquipmentId && b.SceneModelVersionId == v3
                && b.Status == BindingStatuses.Superseded).OrderByDescending(b => b.ActivatedUtc).Select(b => b.Id).FirstAsync();
            // Superseded first: one active binding per equipment (filtered unique index).
            await db.EquipmentSceneBindings.Where(b => b.Id == binding.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Superseded));
            await db.EquipmentSceneBindings.Where(b => b.Id == earlier).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Active));
        }
        db.ChangeTracker.Clear();
        return moved.Count;
    }
}
