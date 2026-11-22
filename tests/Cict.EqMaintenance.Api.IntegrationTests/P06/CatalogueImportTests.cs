using System.Text.Json.Nodes;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Imports;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P06;

/// <summary>SRC01-SRC03, ADM05: explicit mechanism import into an empty disposable database; retry; refusals.</summary>
public class CatalogueImportTests(P06EmptyDatabase db) : IClassFixture<P06EmptyDatabase>
{
    private static readonly string Approved = P06Database.Ref("documents/prompt-pack/reference/mechanisms-approved.json");
    private static readonly string Original = P06Database.Ref("documents/prompt-pack/reference/mechanisms-original.txt");

    [Fact]
    public async Task Import_creates_exactly_the_approved_catalogue_and_a_retry_changes_nothing()
    {
        db.RequireDb();
        await using (var ctx = db.NewContext())
        {
            var first = await new MechanismImporter(ctx, new SystemClock()).ImportAsync(Approved, Original, null, "test", default);
            Assert.True(first.Outcome is "applied" or "noChange");
        }
        await using (var ctx = db.NewContext())
        {
            var mains = await ctx.MainMechanismDefinitions.AsNoTracking().ToListAsync();
            var subs = await ctx.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).ToListAsync();
            Assert.Equal(16, mains.Count);
            Assert.Equal(43, subs.Count);
            Assert.Equal(41, subs.Count(s => s.IsActive));
            Assert.Equal(["048", "063"], subs.Where(s => s.IsReserved).Select(s => s.Code).Order(StringComparer.Ordinal));
            Assert.All(subs.Where(s => s.IsReserved), s => { Assert.False(s.IsActive); Assert.Null(s.Name); });
            Assert.DoesNotContain(mains, m => m.Code == "10");
            Assert.Contains(mains, m => m.Code == "01");
            Assert.DoesNotContain(mains, m => m.Code == "1");          // leading zeroes are significant, codes are strings
            var s061 = subs.Single(s => s.Code == "061");
            Assert.Equal("Spreader", s061.Name);
            Assert.Equal("lp", s061.SourceName);                       // original label retained
            Assert.Equal("Headblock", subs.Single(s => s.Code == "062").Name);
            Assert.Equal(["01", "02", "03"], new[] { "015", "024", "033" }.Select(c => subs.Single(s => s.Code == c).Main!.Code));
            foreach (var code in new[] { "011", "031", "081", "151", "153" })
            {
                var s = subs.Single(x => x.Code == code);
                Assert.False(string.IsNullOrWhiteSpace(s.SourceDescription));
                Assert.Equal(s.SourceDescription, s.Description);
                Assert.NotNull(s.SourceLine);
            }
        }
        await using (var ctx = db.NewContext())
        {
            var again = await new MechanismImporter(ctx, new SystemClock()).ImportAsync(Approved, Original, null, "test", default);
            Assert.Equal("noChange", again.Outcome);
            Assert.Equal(0, again.Created + again.Updated + again.Conflicts);
            Assert.Equal(59, again.Unchanged);
        }
        Assert.Equal(16, await db.ScalarAsync("SELECT COUNT(*) FROM eq.MainMechanismDefinition"));
        Assert.Equal(43, await db.ScalarAsync("SELECT COUNT(*) FROM eq.SubMechanismDefinition"));
        Assert.True(await db.ScalarAsync("SELECT COUNT(*) FROM eq.ReferenceImportBatch WHERE Kind = 'mechanisms'") >= 2);
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment"));    // no fleet rows from reference imports
    }

    [Fact]
    public async Task A_tampered_source_or_broken_invariant_is_refused_before_anything_is_written()
    {
        db.RequireDb();
        var dir = Directory.CreateTempSubdirectory("eq-p06-import-").FullName;
        try
        {
            var original = Path.Combine(dir, "mechanisms-original.txt");
            await File.WriteAllTextAsync(original, await File.ReadAllTextAsync(Original) + "\n");
            await using (var ctx = db.NewContext())
                await Assert.ThrowsAsync<ImportRefusedException>(() => new MechanismImporter(ctx, new SystemClock()).ImportAsync(Approved, original, null, "test", default));

            var json = JsonNode.Parse(await File.ReadAllTextAsync(Approved))!;
            ((JsonArray)json["mainMechanisms"]!).Add(new JsonObject { ["code"] = "10", ["name"] = "Invented", ["active"] = true });
            json["counts"]!["main"] = 17;
            var badJson = Path.Combine(dir, "bad.json");
            await File.WriteAllTextAsync(badJson, json.ToJsonString());
            await using (var ctx = db.NewContext())
                await Assert.ThrowsAsync<ImportRefusedException>(() => new MechanismImporter(ctx, new SystemClock()).ImportAsync(badJson, Original, null, "test", default));

            var renamed = JsonNode.Parse(await File.ReadAllTextAsync(Approved))!;
            foreach (var s in (JsonArray)renamed["subMechanisms"]!) if ((string)s!["code"]! == "062") s["name"] = "Head block frame";
            var renamedJson = Path.Combine(dir, "renamed.json");
            await File.WriteAllTextAsync(renamedJson, renamed.ToJsonString());
            await using (var ctx = db.NewContext())
                await Assert.ThrowsAsync<ImportRefusedException>(() => new MechanismImporter(ctx, new SystemClock()).ImportAsync(renamedJson, Original, null, "test", default));
            Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.MainMechanismDefinition WHERE Code = '10'"));
        }
        finally { Directory.Delete(dir, true); }
    }
}

/// <summary>ADM05: an import over Admin-edited data reports a conflict and changes nothing until an explicit per-code decision.</summary>
public class CatalogueImportConflictTests(P06EmptyDatabase db) : IClassFixture<P06EmptyDatabase>
{
    [Fact]
    public async Task Admin_edits_are_never_overwritten_without_an_explicit_resolution()
    {
        db.RequireDb();
        var approved = P06Database.Ref("documents/prompt-pack/reference/mechanisms-approved.json");
        var original = P06Database.Ref("documents/prompt-pack/reference/mechanisms-original.txt");
        var clock = new SystemClock();
        await using (var ctx = db.NewContext()) await new MechanismImporter(ctx, clock).ImportAsync(approved, original, null, "test", default);

        // Admin edits 011 (name) and 031 (description) through the Admin service.
        var actor = new ActorContext(Guid.Empty, Guid.Empty, "test");
        await using (var ctx = db.NewContext())
        {
            var s011 = await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "011");
            await new CatalogueAdmin(ctx, clock).EditSubAsync(actor, s011.Id, new EditDefinition(Versions.Token(s011.RowVersion), "Hoist drive (site name)", s011.Description, "test"), default);
            var s031 = await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "031");
            await new CatalogueAdmin(ctx, clock).EditSubAsync(actor, s031.Id, new EditDefinition(Versions.Token(s031.RowVersion), s031.Name, "Boom structure (site description)", "test"), default);
        }

        // A later source changes 011, 031 and 012 (012 was not edited by Admin).
        var dir = Directory.CreateTempSubdirectory("eq-p06-conflict-").FullName;
        try
        {
            var json = JsonNode.Parse(await File.ReadAllTextAsync(approved))!;
            foreach (var s in (JsonArray)json["subMechanisms"]!)
            {
                var code = (string)s!["code"]!;
                if (code is "011" or "031" or "012") s["description"] = (string?)s["description"] + " (revised source)";
            }
            var changed = Path.Combine(dir, "mechanisms-approved.json");
            await File.WriteAllTextAsync(changed, json.ToJsonString());

            MechanismImportReport report;
            await using (var ctx = db.NewContext()) report = await new MechanismImporter(ctx, clock).ImportAsync(changed, original, null, "test", default);
            Assert.Equal("conflicts", report.Outcome);
            Assert.Equal(["011", "031"], report.Items.Where(i => i.Action == "conflict").Select(i => i.Code).Order(StringComparer.Ordinal));
            Assert.Equal("updated", report.Items.Single(i => i.Code == "012").Action);
            await using (var ctx = db.NewContext())
            {
                Assert.Equal("Hoist drive (site name)", (await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "011")).Name);       // kept
                Assert.Equal("Boom structure (site description)", (await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "031")).Description);
                Assert.EndsWith("(revised source)", (await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "012")).Description);
            }

            // Explicit decisions: keep the Admin edit of 011, take the source for 031.
            var resolutions = new Dictionary<string, string> { ["011"] = MechanismImporter.KeepAdmin, ["031"] = MechanismImporter.TakeSource };
            await using (var ctx = db.NewContext()) report = await new MechanismImporter(ctx, clock).ImportAsync(changed, original, resolutions, "test", default);
            Assert.Equal(0, report.Conflicts);
            Assert.Equal("resolved-keep-admin", report.Items.Single(i => i.Code == "011").Action);
            Assert.Equal("resolved-take-source", report.Items.Single(i => i.Code == "031").Action);
            await using (var ctx = db.NewContext())
            {
                Assert.Equal("Hoist drive (site name)", (await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "011")).Name);
                Assert.EndsWith("(revised source)", (await ctx.SubMechanismDefinitions.SingleAsync(s => s.Code == "031")).Description);
            }
            // A retry after the decisions is clean.
            await using (var ctx = db.NewContext()) report = await new MechanismImporter(ctx, clock).ImportAsync(changed, original, null, "test", default);
            Assert.Equal(0, report.Conflicts);
            Assert.Equal("noChange", report.Outcome);
            Assert.Equal(16, await db.ScalarAsync("SELECT COUNT(*) FROM eq.MainMechanismDefinition"));
            Assert.Equal(43, await db.ScalarAsync("SELECT COUNT(*) FROM eq.SubMechanismDefinition"));
            Assert.True(await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'import.mechanisms'") >= 3);
        }
        finally { Directory.Delete(dir, true); }
    }
}
