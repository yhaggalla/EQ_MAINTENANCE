using System.Text.Json;
using Cict.EqMaintenance.Domain.Fleet;

namespace Cict.EqMaintenance.Infrastructure.ReadModels;

/// <summary>The approved C80 display hierarchy projected onto one crane's existing position register.</summary>
internal static class QcWorkbook
{
    private sealed record AppliesTo(string EquipmentType, string ModelCode);
    private sealed record Mechanism(string Id, string Name);
    private sealed record Assembly(string Id, string Name, string MechanismId);
    private sealed record SubAssembly(string Id, string Name, string GroupId, string? Code);
    private sealed record Item(string Key, string Name, string SubgroupId, bool Excel, bool Major, string? Tag,
        int? OrigRow, string? ModelPartKey, string? AnchorKey, string? Code, string? ExcelName);
    private sealed record Placement(Dictionary<string, string> ByKey, Dictionary<string, string> ByCode);
    private sealed record Catalog(AppliesTo AppliesTo, Mechanism[] Mechanisms, Assembly[] Groups, SubAssembly[] Subgroups, Item[] Items, Placement SystemPlacement);

    internal sealed record Branch(string Id, string Name, Branch[] Groups, Leaf[] Items, string? AnchorKey = null, string? LegacySubCode = null)
    {
        public IEnumerable<Leaf> Descendants() => Groups.SelectMany(g => g.Descendants()).Concat(Items);
    }
    internal sealed record Leaf(string Key, string Name, Guid? PositionId, bool Excel, bool Major, string? Tag, int? WorkbookRow, string? AnchorKey);

    private static readonly Catalog Source = Load();
    private static readonly HashSet<string> Subgroups = Source.Subgroups.Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    internal sealed record Mapping(string GroupId, string SubId, string? Key, string? ModelKey, string? AnchorKey, string? Code);

    internal static Dictionary<string, Mapping> ApprovedMappings()
    {
        var mechanisms = Source.Mechanisms.ToDictionary(m => m.Id, m => m.Name);
        var groups = Source.Groups.ToDictionary(g => g.Id);
        var result = new Dictionary<string, Mapping>(StringComparer.Ordinal);
        var exact = Source.Items.Select(i => i.Key).ToHashSet(StringComparer.Ordinal);
        foreach (var sub in Source.Subgroups)
        {
            var group = groups[sub.GroupId];
            var items = Source.Items.Where(i => i.SubgroupId == sub.Id).ToArray();
            var path = ComponentHierarchy.PathKey(mechanisms[group.MechanismId], group.Name, sub.Name);
            result.TryAdd(path, new Mapping(group.Id, sub.Id, null, null, null, sub.Code ?? items.FirstOrDefault(i => i.Code is not null)?.Code));
            foreach (var item in items)
            {
                var mapping = new Mapping(group.Id, sub.Id, item.Key, item.ModelPartKey is { } model && !exact.Contains(model) ? model : null, item.AnchorKey, item.Code);
                result.TryAdd(path + '\u001f' + ComponentHierarchy.Normal(item.Name), mapping);
                if (item.ExcelName is { } name) result.TryAdd(path + '\u001f' + ComponentHierarchy.Normal(name), mapping);
            }
        }
        return result;
    }

    private static Catalog Load()
    {
        using var stream = typeof(QcWorkbook).Assembly.GetManifestResourceStream("Cict.EqMaintenance.QcWorkbook.json")
            ?? throw new InvalidOperationException("The approved QC workbook mapping is missing.");
        return JsonSerializer.Deserialize<Catalog>(stream, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException("The approved QC workbook mapping is empty.");
    }

    internal static bool Applies(string type, string? verifiedModelCode) =>
        type == Source.AppliesTo.EquipmentType && verifiedModelCode == Source.AppliesTo.ModelCode;

    internal static Branch? Find(Branch[] tree, string id)
    {
        foreach (var branch in tree)
        {
            if (branch.Id == id) return branch;
            if (Find(branch.Groups, id) is { } child) return child;
        }
        return null;
    }

    internal static Branch[] Build(IEnumerable<(PartPosition Position, string SubCode)> positions)
    {
        var register = positions.ToDictionary(x => x.Position.SemanticKey, StringComparer.Ordinal);
        var assigned = new HashSet<Guid>();
        var exactKeys = Source.Items.Select(i => i.Key).ToHashSet(StringComparer.Ordinal);
        var placed = new Dictionary<string, List<Leaf>>(StringComparer.Ordinal);

        void Place(string subgroup, Leaf leaf)
        {
            if (!placed.TryGetValue(subgroup, out var list)) placed[subgroup] = list = [];
            list.Add(leaf);
        }

        foreach (var item in Source.Items)
        {
            var position = register.GetValueOrDefault(item.Key).Position;
            // An explicitly mapped physical part can predate a workbook key. It keeps its persisted ID.
            if (position is null && item.ModelPartKey is { } modelKey && !exactKeys.Contains(modelKey))
                position = register.GetValueOrDefault(modelKey).Position;
            if (position is not null && !assigned.Add(position.Id)) position = null;
            if (position is null && !item.Excel) continue;
            Place(item.SubgroupId, new Leaf(item.Key, item.Name, position?.Id, item.Excel, item.Major, item.Tag, item.OrigRow, item.AnchorKey));
        }

        foreach (var (position, code) in register.Values.OrderBy(x => x.Position.DisplayName, StringComparer.OrdinalIgnoreCase))
        {
            if (assigned.Contains(position.Id)) continue;
            var subgroup = Source.SystemPlacement.ByKey.GetValueOrDefault(position.SemanticKey)
                ?? Source.SystemPlacement.ByCode.GetValueOrDefault(code);
            if (subgroup is null || !Subgroups.Contains(subgroup)) subgroup = "sys-171";
            Place(subgroup, new Leaf(position.SemanticKey, position.DisplayName, position.Id, false, false, null, null, null));
        }

        var subs = Source.Subgroups.Where(s => placed.ContainsKey(s.Id)).ToLookup(s => s.GroupId,
            s => new Branch(s.Id, s.Name, [], [.. placed[s.Id]]));
        var assemblies = Source.Groups.Where(g => subs.Contains(g.Id)).ToLookup(g => g.MechanismId,
            g => new Branch(g.Id, g.Name, [.. subs[g.Id]], []));
        return Source.Mechanisms.Where(m => assemblies.Contains(m.Id)).Select(m => new Branch(m.Id, m.Name, [.. assemblies[m.Id]], [])).ToArray();
    }
}
