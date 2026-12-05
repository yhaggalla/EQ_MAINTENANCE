using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Api.IntegrationTests.P08B;
using Cict.EqMaintenance.Domain.Access;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ag;

/// <summary>
/// Repair-U2ag (D-572): the Due filter (due, dueFrom, dueTo, dueOverdue) on FAC Jobs (current cycle due date) and on EQ Jobs > Spare parts
/// condition (next predicted replacement), for the lists, their counts and paging, and both Excel exports, on disposable databases.
/// </summary>
public sealed class FacDueDateFilterTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    private const string A = Fac.A;

    private static string[] Names(JsonElement list) => list.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("name").GetString()!).Order(StringComparer.Ordinal).ToArray();
    private static string[] Expect(params string[] names) => [.. names.Order(StringComparer.Ordinal)];

    [Fact]
    public async Task Fac_jobs_filter_by_due_period_range_overdue_flag_paging_and_export()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        db.SetColombo(2026, 11, 22, 10); // business date 2026-11-22 (Sunday)

        // name -> due date: J1 11-25, J2 10-01 (overdue), J3 11-22 (today), J4 2027-01-22, J5 2027-11-22, J6 2027-11-23, J7 none, J8 daily (today),
        // J9 12-22 (end of 1 month), J10 12-23, J11 2027-04-22.
        await f.CreateJobAsync("monthly", lastDoneOn: "2026-10-25", name: "J1 soon");
        await f.CreateJobAsync("monthly", lastDoneOn: "2026-09-01", name: "J2 overdue");
        await f.CreateJobAsync("monthly", lastDoneOn: "2026-10-22", name: "J3 today");
        await f.CreateJobAsync("quarterly", lastDoneOn: "2026-10-22", name: "J4 two months");
        await f.CreateJobAsync("annually", lastDoneOn: "2026-11-22", name: "J5 twelve months");
        await f.CreateJobAsync("2-years", lastDoneOn: "2025-11-23", name: "J6 twelve months plus one");
        await f.CreateJobAsync("monthly", kind: "oneTime", name: "J7 no due date");
        await f.CreateJobAsync("daily", name: "J8 daily");
        await f.CreateJobAsync("monthly", lastDoneOn: "2026-11-22", name: "J9 one month end");
        await f.CreateJobAsync("quarterly", lastDoneOn: "2026-09-23", name: "J10 one month plus one");
        await f.CreateJobAsync("bi-annually", lastDoneOn: "2026-10-22", name: "J11 five months");

        async Task<JsonElement> List(string qs) => await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?limit=200&{qs}"));
        var all = await List("");
        Assert.Equal(11, all.GetProperty("total").GetInt32());
        // The due date the filter works on is the one the card shows.
        var due = all.GetProperty("items").EnumerateArray().ToDictionary(i => i.GetProperty("name").GetString()!, i => i.GetProperty("currentCycle").GetProperty("dueOn").GetString());
        Assert.Equal("2026-11-25", due["J1 soon"]); Assert.Equal("2026-10-01", due["J2 overdue"]); Assert.Equal("2027-11-22", due["J5 twelve months"]);
        Assert.Equal("2026-12-22", due["J9 one month end"]); Assert.Null(due["J7 no due date"]);

        // Any (no Due) keeps everything, an empty Due value is the same.
        Assert.Equal(11, (await List("due=")).GetProperty("total").GetInt32());

        // Periods start at the business date and end inclusively; overdue items need the checkbox; no due date never matches.
        Assert.Equal(Expect("J1 soon", "J3 today", "J8 daily", "J9 one month end"), Names(await List("due=1m")));
        Assert.Equal(Expect("J1 soon", "J2 overdue", "J3 today", "J8 daily", "J9 one month end"), Names(await List("due=1m&dueOverdue=1")));
        Assert.Equal(Expect("J1 soon", "J3 today", "J4 two months", "J8 daily", "J9 one month end", "J10 one month plus one"), Names(await List("due=3m")));
        Assert.Equal(Expect("J1 soon", "J3 today", "J4 two months", "J8 daily", "J9 one month end", "J10 one month plus one", "J11 five months"), Names(await List("due=6m")));
        var twelve = await List("due=12m");
        Assert.Equal(Expect("J1 soon", "J3 today", "J4 two months", "J5 twelve months", "J8 daily", "J9 one month end", "J10 one month plus one", "J11 five months"), Names(twelve));
        Assert.DoesNotContain("J6 twelve months plus one", Names(twelve));
        Assert.DoesNotContain("J7 no due date", Names(await List("due=12m&dueOverdue=1")));
        Assert.Equal(9, (await List("due=12m&dueOverdue=1")).GetProperty("total").GetInt32());

        // Between two dates: both inclusive; a past From is raised to the business date unless Include overdue adds the overdue ones.
        Assert.Equal(Expect("J1 soon", "J9 one month end", "J10 one month plus one"), Names(await List("due=range&dueFrom=2026-11-25&dueTo=2026-12-23")));
        Assert.Equal(Expect("J3 today", "J8 daily"), Names(await List("due=range&dueFrom=2026-10-01&dueTo=2026-11-24")));
        Assert.Equal(Expect("J2 overdue", "J3 today", "J8 daily"), Names(await List("due=range&dueFrom=2026-10-01&dueTo=2026-11-24&dueOverdue=1")));
        Assert.Equal(Expect("J1 soon", "J3 today", "J8 daily"), Names(await List("due=range&dueTo=2026-11-30")));
        Assert.Equal(Expect("J5 twelve months", "J6 twelve months plus one"), Names(await List("due=range&dueFrom=2027-11-01")));
        Assert.Equal(Expect("J1 soon"), Names(await List("due=range&dueFrom=2026-11-25&dueTo=2026-11-25")));
        Assert.Empty(Names(await List("due=range&dueFrom=2026-10-01&dueTo=2026-10-31")));
        Assert.Equal(Expect("J2 overdue"), Names(await List("due=range&dueFrom=2026-10-01&dueTo=2026-10-31&dueOverdue=1")));

        // The Overdue checkbox adds exactly the items the Overdue flag shows; the Flag filter combines with Due (AND).
        var flagged = Names(await List("flag=overdue"));
        Assert.Equal(Expect("J2 overdue"), flagged);
        Assert.Equal(Expect(["J1 soon", "J3 today", "J4 two months", "J8 daily", "J9 one month end", "J10 one month plus one", .. flagged]), Names(await List("due=3m&dueOverdue=1")));
        Assert.Empty(Names(await List("due=3m&flag=overdue")));
        Assert.Equal(flagged, Names(await List("due=3m&flag=overdue&dueOverdue=1")));
        var soon = await List("due=1m&flag=dueSoon");
        Assert.Equal(Expect("J1 soon", "J3 today", "J8 daily"), Names(soon));
        // The same filter applies on My work, with the status filter and the paged list (counts agree with the pages).
        Assert.Equal(Expect("J1 soon", "J3 today", "J8 daily"), Names(await List("view=mywork&due=1m")));
        var paged = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?due=3m&dueOverdue=1&sort=due&limit=3"));
        Assert.Equal(7, paged.GetProperty("total").GetInt32());
        Assert.Equal(3, paged.GetProperty("items").GetArrayLength());
        var second = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?due=3m&dueOverdue=1&sort=due&limit=3&cursor={paged.GetProperty("nextCursor").GetString()}"));
        var third = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?due=3m&dueOverdue=1&sort=due&limit=3&cursor={second.GetProperty("nextCursor").GetString()}"));
        Assert.Equal(1, third.GetProperty("items").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, third.GetProperty("nextCursor").ValueKind);
        Assert.Equal("J2 overdue", paged.GetProperty("items")[0].GetProperty("name").GetString());

        // Invalid input is a validation problem naming the field.
        foreach (var (qs, field) in new[] { ("due=2m", "due"), ("due=1m&dueFrom=2026-11-25", "dueFrom"), ("due=1m&dueTo=2026-11-25", "dueTo"), ("dueFrom=2026-11-25", "dueFrom"), ("due=range", "dueFrom"),
            ("due=range&dueFrom=2026-12-01&dueTo=2026-11-01", "dueTo"), ("due=range&dueFrom=25-11-2026", "dueFrom"), ("due=range&dueTo=tomorrow", "dueTo"), ("due=1m&dueOverdue=2", "dueOverdue") })
        {
            var (status, body, _) = await f.Api.Get($"{A}/fac/jobs?{qs}");
            Assert.True(status == HttpStatusCode.UnprocessableEntity, $"{qs}: {(int)status} {body}");
            Assert.Equal("validation_failed", P06.Api.Code(body));
            Assert.True(body.GetProperty("errors").TryGetProperty(field, out _), $"{qs}: {body}");
        }

        // Export follows the Due filter like every other filter, with the same validation.
        async Task<int> ExportRows(string qs)
        {
            var res = await f.Api.Get($"{A}/exports/fac-jobs.xlsx?{qs}");
            Assert.Equal(HttpStatusCode.OK, res.Status);
            return int.Parse(res.Raw.Headers.GetValues("X-Export-Rows").Single());
        }
        Assert.Equal(11, await ExportRows(""));
        Assert.Equal(4, await ExportRows("due=1m"));
        Assert.Equal(5, await ExportRows("due=1m&dueOverdue=1"));
        Assert.Equal(7, await ExportRows("due=3m&dueOverdue=1"));
        Assert.Equal(3, await ExportRows("due=range&dueFrom=2026-11-25&dueTo=2026-12-23"));
        Assert.Equal(1, await ExportRows("due=3m&flag=overdue&dueOverdue=1"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await f.Api.Get($"{A}/exports/fac-jobs.xlsx?due=7m")).Status);
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'export.generate' AND EntityId = 'fac-jobs' AND AfterJson LIKE '%\"rows\":5%' AND AfterJson LIKE '%1m%'"));

        // A closed or deactivated job has no due date on its card, so a Due period never lists it.
        var deactivated = await f.CreateJobAsync("monthly", lastDoneOn: "2026-10-25", name: "J12 deactivated");
        await f.Api.Ok(f.Api.Post($"{A}/fac/jobs/{Fac.Id(deactivated)}/deactivate", new { version = Fac.Version(deactivated), reason = "Test" }));
        Assert.DoesNotContain("J12 deactivated", Names(await List("due=1m&state=all")));
    }
}

public sealed class SparePartDueDateFilterTests(P07Database db) : IClassFixture<P07Database>
{
    private const string A = Work.A;

    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330));
    private static string D(DateOnly d) => d.ToString("yyyy-MM-dd");

    [Fact]
    public async Task Spare_part_list_tiles_and_export_follow_the_due_period_range_and_overdue_choice()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var today = Today;

        // Replacement dates give predictions (12 months expected life): -30 days (overdue), +10 days (due soon), +2, +5, +11, +12 months, none.
        var wanted = new (string Name, DateOnly? ReplacedOn)[]
        {
            ("overdue", today.AddMonths(-12).AddDays(-30)), ("soon", today.AddMonths(-12).AddDays(10)), ("two months", today.AddMonths(-10)),
            ("five months", today.AddMonths(-7)), ("eleven months", today.AddMonths(-1)), ("twelve months", today), ("no prediction", null),
        };
        var predicted = new Dictionary<Guid, DateOnly?>();
        var names = new Dictionary<Guid, string>();
        foreach (var (name, replacedOn) in wanted)
        {
            var p = await db.Next("QC01");
            object body = replacedOn is null
                ? new { positionId = p.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "original", itemDescription = name }
                : new { positionId = p.Id, sparePartTypeId = db.SpareTypeId, expectedLifeMonthsOverride = 12, condition = "replaced", itemDescription = name, replacedOn = D(replacedOn.Value) };
            var row = await w.Api.Ok(w.Api.Post($"{A}/equipment/{qc1}/spare-parts", body));
            predicted[p.Id] = row.GetProperty("nextPredictedReplacement").ValueKind == JsonValueKind.String ? DateOnly.Parse(row.GetProperty("nextPredictedReplacement").GetString()!) : null;
            names[p.Id] = name;
        }
        Assert.Null(predicted[names.Single(n => n.Value == "no prediction").Key]);
        Assert.True(predicted[names.Single(n => n.Value == "overdue").Key] < today);

        // The expected members are computed from the returned predictions with the contract's own definition.
        HashSet<string> Expected(DateOnly? lower, DateOnly upper, bool overdue) => predicted.Where(x => x.Value is { } d && (d >= (lower ?? today) && d <= upper || overdue && d < today)).Select(x => names[x.Key]).ToHashSet();
        static string[] Sorted(IEnumerable<string> s) => [.. s.Order(StringComparer.Ordinal)];
        async Task<JsonElement> List(string qs) => await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={qc1}&{qs}"));
        static string[] Rows(JsonElement list) => Sorted(list.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("itemDescription").GetString()!));

        Assert.Equal(7, (await List("")).GetProperty("counts").GetProperty("total").GetInt32());
        Assert.Equal(7, (await List("due=")).GetProperty("counts").GetProperty("total").GetInt32());
        foreach (var (qs, upper, overdue) in new[] { ("due=1m", today.AddMonths(1), false), ("due=1m&dueOverdue=1", today.AddMonths(1), true), ("due=3m", today.AddMonths(3), false), ("due=6m", today.AddMonths(6), false),
            ("due=12m", today.AddMonths(12), false), ("due=12m&dueOverdue=1", today.AddMonths(12), true) })
        {
            var expected = Sorted(Expected(null, upper, overdue));
            var list = await List(qs);
            Assert.Equal(expected, Rows(list));
            // The tiles count over the filtered set.
            Assert.Equal(expected.Length, list.GetProperty("counts").GetProperty("total").GetInt32());
            Assert.Equal(expected.Count(n => n == "overdue"), list.GetProperty("counts").GetProperty("overdue").GetInt32());
        }
        Assert.Equal(["soon"], Rows(await List("due=1m")));
        Assert.Equal(["overdue", "soon"], Rows(await List("due=1m&dueOverdue=1")));
        Assert.DoesNotContain("no prediction", Rows(await List("due=12m&dueOverdue=1")));
        Assert.Contains("twelve months", Rows(await List("due=12m")));            // the period end is inclusive
        Assert.Equal(Sorted(["eleven months", "five months", "twelve months"]), Rows(await List($"due=range&dueFrom={D(today.AddMonths(4))}&dueTo={D(today.AddMonths(12))}")));
        Assert.Equal(["soon"], Rows(await List($"due=range&dueFrom={D(today.AddDays(-400))}&dueTo={D(today.AddDays(15))}")));
        Assert.Equal(["overdue", "soon"], Rows(await List($"due=range&dueFrom={D(today.AddDays(-400))}&dueTo={D(today.AddDays(15))}&dueOverdue=1")));
        Assert.Equal(Sorted(["overdue", "soon", "two months"]), Rows(await List($"due=range&dueTo={D(today.AddMonths(3))}&dueOverdue=1")));
        // The existing Flag filter combines with Due (AND); Include overdue adds exactly what the Overdue flag shows.
        Assert.Empty(Rows(await List("due=3m&flag=overdue")));
        Assert.Equal(["overdue"], Rows(await List("due=3m&flag=overdue&dueOverdue=1")));
        Assert.Equal(Sorted(["soon", "two months"]), Rows(await List("due=3m&flag=dueSoon")));   // due soon = within 90 days
        Assert.Equal(["overdue"], Rows(await List("flag=overdue")));

        foreach (var (qs, field) in new[] { ("due=9m", "due"), ("due=3m&dueFrom=2026-01-01", "dueFrom"), ("dueTo=2026-01-01", "dueTo"), ("due=range", "dueFrom"), ("due=range&dueFrom=2027-01-02&dueTo=2027-01-01", "dueTo"),
            ("due=range&dueFrom=bad", "dueFrom"), ("due=1m&dueOverdue=yes", "dueOverdue") })
        {
            var (status, body, _) = await w.Api.Get($"{A}/spare-parts?equipmentId={qc1}&{qs}");
            Assert.True(status == HttpStatusCode.UnprocessableEntity, $"{qs}: {(int)status} {body}");
            Assert.True(body.GetProperty("errors").TryGetProperty(field, out _), $"{qs}: {body}");
        }

        // The export holds the same rows (Any = unchanged).
        async Task<int> ExportRows(string qs)
        {
            var res = await w.Api.Get($"{A}/exports/spare-parts.xlsx?equipmentId={qc1}&{qs}");
            Assert.Equal(HttpStatusCode.OK, res.Status);
            return int.Parse(res.Raw.Headers.GetValues("X-Export-Rows").Single());
        }
        Assert.Equal(7, await ExportRows(""));
        Assert.Equal(1, await ExportRows("due=1m"));
        Assert.Equal(2, await ExportRows("due=1m&dueOverdue=1"));
        Assert.Equal(Expected(null, today.AddMonths(12), true).Count, await ExportRows("due=12m&dueOverdue=1"));
        Assert.Equal(1, await ExportRows("due=3m&flag=overdue&dueOverdue=1"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await w.Api.Get($"{A}/exports/spare-parts.xlsx?due=9m")).Status);
    }
}
