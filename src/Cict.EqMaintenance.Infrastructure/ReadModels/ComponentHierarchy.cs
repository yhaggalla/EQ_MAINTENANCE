using System.Text;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Imports;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Cict.EqMaintenance.Infrastructure.ReadModels;

public sealed record ComponentGroupInput(Guid? ParentId, string? Name, bool? Active, string? Version, string? LegacySubCode = null);

public sealed class ComponentHierarchy(EqDbContext db, IClock clock)
{
    // These live views include chains added during the current import. Reuse them so
    // DbSet.Local does not scan every tracked position for each catalogue lookup.
    private LocalView<MainMechanismInstance>? localMains;
    private LocalView<SubMechanismInstance>? localSubs;

    internal static string Clean(string value) => string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    internal static string Normal(string value) => Clean(value).ToUpperInvariant();
    internal static string Identity(string value) => Hashing.Sha256Hex(Encoding.UTF8.GetBytes(Normal(value)));
    internal static string PathKey(params string[] path) => string.Join('\u001f', path.Select(Normal));

    internal static Guid LegacyId(Guid type, string code) => new(Convert.FromHexString(Identity($"{type:D}/{code}")[..32]));

    internal async Task<Dictionary<Guid, ComponentGroup>> GroupsAsync(Guid typeId, bool workbook, bool track, CancellationToken ct)
    {
        var query = db.ComponentGroups.Where(g => g.EquipmentTypeId == typeId);
        var groups = await (track ? query : query.AsNoTracking()).ToDictionaryAsync(g => g.Id, ct);
        if (workbook) return groups;
        var used = await (from equipment in db.Equipment
                          join sub in db.SubMechanismInstances on equipment.Id equals sub.EquipmentId
                          join definition in db.SubMechanismDefinitions on sub.SubDefinitionId equals definition.Id
                          where equipment.EquipmentTypeId == typeId
                          select definition).Distinct().Include(d => d.Main).AsNoTracking().ToListAsync(ct);
        ComponentGroup Resolve(string code, string name, int level, Guid? parent, string? sub = null)
        {
            var id = LegacyId(typeId, code);
            if (groups.TryGetValue(id, out var existing)) return existing;
            var normal = Normal(name);
            var match = groups.Values.FirstOrDefault(g => g.ParentId == parent && g.Level == level && g.NormalizedName == normal);
            if (match is not null) return match;
            var group = new ComponentGroup { Id = id, EquipmentTypeId = typeId, ParentId = parent, Name = name,
                NormalizedName = normal, Level = level, SortOrder = int.Parse(code.Split('/')[0]), LegacySubCode = sub };
            groups.Add(id, group);
            if (track) db.ComponentGroups.Add(group);
            return group;
        }
        foreach (var definition in used.OrderBy(d => d.Code))
        {
            var mechanism = Resolve(definition.Main!.Code, definition.Main.Name, 1, null);
            var assembly = Resolve(definition.Code, definition.Name ?? definition.Code, 2, mechanism.Id, definition.Code);
            Resolve(definition.Code + "/sub", "Components", 3, assembly.Id, definition.Code);
        }
        return groups;
    }

    internal static bool Active(ComponentGroup node, IReadOnlyDictionary<Guid, ComponentGroup> groups) =>
        node.IsActive && (node.ParentId is null || groups.TryGetValue(node.ParentId.Value, out var parent) && Active(parent, groups));

    internal static ComponentGroup? ForPosition(PartPosition position, string? legacySubCode, IReadOnlyDictionary<Guid, ComponentGroup> groups) =>
        position.ComponentSubAssemblyId is { } sub ? groups.GetValueOrDefault(sub) : legacySubCode is null ? null
            : LegacyGroup(legacySubCode, groups);

    internal static ComponentGroup? LegacyGroup(string code, IReadOnlyDictionary<Guid, ComponentGroup> groups) =>
        groups.Values.FirstOrDefault(g => g.Level == 3 && g.LegacySubCode == code && g.Id == LegacyId(g.EquipmentTypeId, code + "/sub"))
        ?? groups.Values.FirstOrDefault(g => g.Level == 3 && g.LegacySubCode == code && g.Name == "Components");

    private static string? ParentLegacyCode(ComponentGroup? parent, IReadOnlyDictionary<Guid, ComponentGroup> groups, Guid? excluding = null) =>
        parent?.LegacySubCode ?? (parent is null ? null : groups.Values
            .Where(g => g.ParentId == parent.Id && g.Id != excluding && g.LegacySubCode != null)
            .OrderBy(g => g.SortOrder).ThenBy(g => g.LegacySubCode).Select(g => g.LegacySubCode).FirstOrDefault());

    internal static string? LegacyCode(ComponentGroup sub, IReadOnlyDictionary<Guid, ComponentGroup> groups) =>
        sub.LegacySubCode ?? ParentLegacyCode(groups[sub.ParentId!.Value], groups, sub.Id);

    internal static string[] Names(ComponentGroup? sub, IReadOnlyDictionary<Guid, ComponentGroup> groups) =>
        sub is null ? [] : [groups[groups[sub.ParentId!.Value].ParentId!.Value].Name, groups[sub.ParentId.Value].Name, sub.Name];

    internal static QcWorkbook.Branch[] Tree(IReadOnlyDictionary<Guid, ComponentGroup> groups, IEnumerable<(PartPosition Position, string? LegacySubCode)> positions, bool workbook)
    {
        var leaves = positions.Where(row => row.Position.State == PositionStates.Active && (!workbook || row.Position.ComponentSubAssemblyId is not null && row.Position.IsMajorSparePart))
            .Select(row => (row.Position, Group: ForPosition(row.Position, workbook ? null : row.LegacySubCode, groups)))
            .Where(row => row.Group is not null).ToLookup(row => row.Group!.Id, row => row.Position);
        var children = groups.Values.Where(g => g.IsActive && g.ParentId is not null).ToLookup(g => g.ParentId!.Value);
        QcWorkbook.Branch[] Build(IEnumerable<ComponentGroup> nodes) => nodes.OrderBy(g => g.SortOrder).ThenBy(g => g.Name).Select(g =>
        {
            var parts = leaves[g.Id].OrderBy(p => p.ComponentWorkbookRow ?? int.MaxValue).ThenBy(p => p.DisplayName).Select(p =>
                new QcWorkbook.Leaf(p.SemanticKey, p.DisplayName, p.Id, p.ComponentWorkbookRow.HasValue, p.IsMajorSparePart, null, p.ComponentWorkbookRow, p.ComponentAnchorKey)).ToArray();
            return new QcWorkbook.Branch(g.Id.ToString(), g.Name, Build(children[g.Id]), parts, g.AnchorKey, g.LegacySubCode);
        }).Where(g => g.Groups.Length > 0 || g.Items.Length > 0).ToArray();
        return Build(groups.Values.Where(g => g.Level == 1 && g.IsActive));
    }

    private Task<bool> HasWorkbookAsync(Guid typeId, CancellationToken ct) =>
        PartWorkbookImporter.WorkbookEquipment(db).AnyAsync(id => db.Equipment.Any(e => e.Id == id && e.EquipmentTypeId == typeId), ct);

    public async Task<object> ForTypeAsync(Guid typeId, bool inactive, CancellationToken ct, bool? workbook = null)
    {
        var type = await db.EquipmentTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == typeId, ct) ?? throw EqProblemException.NotFound();
        var groups = await GroupsAsync(typeId, workbook ?? (type.Code == "QC" || type.Code == "RTG" && await HasWorkbookAsync(typeId, ct)), false, ct);
        var legacySubCodes = inactive ? await db.SubMechanismDefinitions.AsNoTracking().Where(d => d.IsActive && d.Main!.IsActive)
            .OrderBy(d => d.Code).Select(d => new { d.Code, d.Name }).ToListAsync(ct) : [];
        return new { equipmentTypeId = typeId, groups = groups.Values.Where(g => inactive || Active(g, groups))
            .OrderBy(g => g.Level).ThenBy(g => g.SortOrder).ThenBy(g => g.Name).Select(g => View(g, groups)), legacySubCodes };
    }

    private static object View(ComponentGroup group, IReadOnlyDictionary<Guid, ComponentGroup> groups) => new
    {
        group.Id, group.ParentId, group.Name, group.Level, active = group.IsActive, available = Active(group, groups),
        version = group.RowVersion.Length == 0 ? null : Versions.Token(group.RowVersion),
        legacySubCode = group.Level == 3 ? LegacyCode(group, groups) : ParentLegacyCode(group, groups),
    };

    public async Task<CommandOutcome> SaveAsync(ActorContext actor, Guid typeId, Guid? groupId, ComponentGroupInput body, CancellationToken ct)
    {
        var type = await db.EquipmentTypes.SingleOrDefaultAsync(t => t.Id == typeId, ct) ?? throw EqProblemException.NotFound();
        var groups = await GroupsAsync(typeId, type.Code == "QC" || type.Code == "RTG" && await HasWorkbookAsync(typeId, ct), true, ct);
        var group = groupId is { } id ? groups.GetValueOrDefault(id) ?? throw EqProblemException.NotFound() : null;
        var parentId = group is null ? body.ParentId : group.ParentId;
        var parent = parentId is { } pid ? groups.GetValueOrDefault(pid) : null;
        if (group is null && parentId is not null && (parent is null || parent.Level == 3 || !Active(parent, groups)))
            throw EqProblemException.Validation("parentId", "Choose an active mechanism or major assembly of this type.");
        var name = Clean(body.Name ?? group?.Name ?? "");
        if (name.Length is 0 or > 200 || name.Any(char.IsControl)) throw EqProblemException.Validation("name", "Enter a name of up to 200 characters.");
        var normalized = Normal(name);
        var level = (parent?.Level ?? 0) + 1;
        if (groups.Values.Any(g => g.Id != groupId && g.Level == level && g.ParentId == parentId && g.NormalizedName == normalized))
            throw EqProblemException.Conflict("duplicate_component_group", "A group with this name already exists here.");
        var before = group is null ? null : View(group, groups);
        var inherited = level == 3 ? ParentLegacyCode(parent, groups, groupId) : null;
        var legacySubCode = group?.LegacySubCode ?? inherited ?? body.LegacySubCode;
        if (level == 3 && (group is null || body.LegacySubCode is not null) &&
            (legacySubCode is null || !await db.SubMechanismDefinitions.AnyAsync(d => d.Code == legacySubCode && d.IsActive && d.Main!.IsActive, ct)))
            throw EqProblemException.Validation("legacySubCode", "Choose an active catalogue submechanism for the sub assembly.");
        if (group is null)
        {
            group = new ComponentGroup { Id = Guid.CreateVersion7(), EquipmentTypeId = typeId, ParentId = parentId, Level = level,
                SortOrder = groups.Values.Where(g => g.ParentId == parentId).Select(g => g.SortOrder + 1).DefaultIfEmpty(0).Max() };
            groups.Add(group.Id, group);
            db.ComponentGroups.Add(group);
        }
        else if (group.RowVersion.Length > 0) Versions.Check(db, group, body.Version, value => value.RowVersion, () => View(group, groups));
        group.Name = name;
        group.NormalizedName = normalized;
        group.IsActive = body.Active ?? group.IsActive;
        if (level == 3) group.LegacySubCode = legacySubCode;
        AuditLog.Add(db, actor, clock.UtcNow, "componentGroup.save", nameof(ComponentGroup), group.Id.ToString(), before: before, after: View(group, groups));
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(groupId is null ? 201 : 200, View(group, groups));
    }

    internal async Task<(Guid Main, Guid Sub)> EnsureLegacyChainAsync(Equipment equipment, string subCode, DateTime now, Guid? actor, CancellationToken ct)
    {
        var definitions = db.SubMechanismDefinitions.Include(d => d.Main).Where(d => d.IsActive && d.Main!.IsActive);
        var definition = await definitions.SingleOrDefaultAsync(d => d.Code == subCode, ct)
            ?? throw EqProblemException.Unprocessable("missing_catalogue", "The assigned catalogue submechanism is unavailable.");
        var main = (localMains ??= db.MainMechanismInstances.Local).FirstOrDefault(m => m.EquipmentId == equipment.Id && m.MainDefinitionId == definition.Main!.Id)
            ?? await db.MainMechanismInstances.SingleOrDefaultAsync(m => m.EquipmentId == equipment.Id && m.MainDefinitionId == definition.Main!.Id, ct);
        if (main is null)
        {
            main = new MainMechanismInstance { Id = Guid.CreateVersion7(), EquipmentId = equipment.Id, MainDefinitionId = definition.Main!.Id, CreatedUtc = now, CreatedByProfileId = actor };
            db.MainMechanismInstances.Add(main);
        }
        var sub = (localSubs ??= db.SubMechanismInstances.Local).FirstOrDefault(s => s.EquipmentId == equipment.Id && s.SubDefinitionId == definition.Id)
            ?? await db.SubMechanismInstances.SingleOrDefaultAsync(s => s.EquipmentId == equipment.Id && s.SubDefinitionId == definition.Id, ct);
        if (sub is null)
        {
            sub = new SubMechanismInstance { Id = Guid.CreateVersion7(), EquipmentId = equipment.Id, MainInstanceId = main.Id,
                MainDefinitionId = main.MainDefinitionId, SubDefinitionId = definition.Id, CreatedUtc = now, CreatedByProfileId = actor };
            db.SubMechanismInstances.Add(sub);
        }
        return (main.Id, sub.Id);
    }
}
