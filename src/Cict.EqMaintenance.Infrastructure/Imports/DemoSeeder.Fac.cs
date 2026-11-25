using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed partial class DemoSeeder
{
    private static readonly DateOnly PrototypeDate = new(2026, 10, 28);

    private async Task ReplayFacAsync(DemoFacJob[] overlay, ReplayClock replayClock, ActorContext actor,
        DateTime started, DateOnly today, List<string> keys, CancellationToken ct)
    {
        var import = new FacImport(db, replayClock, store);
        var bundled = FacImport.Parse(FacImport.BundledBytes());
        var shift = today.DayNumber - PrototypeDate.DayNumber;
        var demo = bundled with
        {
            Jobs = bundled.Jobs!.Select(j => j with
            {
                LastDone = BusinessDate.Text(BusinessDate.Optional(j.LastDone, "lastDone")?.AddDays(shift)),
            }).ToArray(),
        };
        var source = new FacImport.Source("bundledReference", JsonSerializer.SerializeToUtf8Bytes(demo, SeedJson), null);
        var preview = await import.PreviewAsync(source, ct);
        await import.ConfirmAsync(actor, source, new FacImportConfirmBody(default, preview.PreviewHash, []), ct);

        var rows = await db.FacJobs.ToDictionaryAsync(j => (j.SourceRow!.Value, j.SourceSplitIndex), ct);
        var query = new FacQuery(db, replayClock);
        var photos = new FacPhotos(db, replayClock, store, new WindowsFacImageProcessor());
        var fac = new FacWork(db, replayClock, query, photos);
        var admin = new FacAdmin(db, replayClock, query, fac);
        var midnightUtc = today.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddMinutes(-BusinessDate.ColomboOffsetMinutes);
        foreach (var seed in overlay)
        {
            var row = rows[(seed.Row, seed.Split)];
            replayClock.UtcNow = started.AddDays(-26);
            if (seed.Due is { } due)
                await admin.DueDateAsync(actor, row.Id, new FacDueDateBody(Versions.Token(row.RowVersion),
                    RelativeDate(today, due), "U1 demo schedule"), ct);

            foreach (var update in seed.Updates)
            {
                var workDate = today.AddDays(update.Date);
                var plannedRecordTime = started.AddMinutes(update.RecordedMinutes);
                var sameDayFloor = midnightUtc.AddDays(update.Date);
                replayClock.UtcNow = plannedRecordTime < sameDayFloor ? sameDayFloor : plannedRecordTime;
                var photoIds = new List<Guid>();
                for (var i = 0; i < update.Photos; i++)
                    photoIds.Add(await StagePhotoAsync(photos, actor, seed.Row * 10 + i, row.Name, keys, ct));

                if (update.Kind is FacUpdateKinds.DoneToday or FacUpdateKinds.DoneThisWeek)
                {
                    var days = update.Kind == FacUpdateKinds.DoneToday ? 1 : 7;
                    // A relative weekly date must stay in the seed week's Monday-Sunday period.
                    var period = FacRules.PeriodStart(today, days);
                    if (workDate < period)
                    {
                        replayClock.UtcNow = midnightUtc.AddDays(period.DayNumber - today.DayNumber);
                        workDate = period;
                    }
                    await fac.DoneAsync(actor, row.Id, new FacDoneBody(
                        BusinessDate.Text(FacRules.PeriodStart(workDate, days)), null, update.Note, [.. photoIds]), update.Kind, ct);
                    continue;
                }

                var cycle = await db.FacCycles.SingleOrDefaultAsync(c => c.FacJobId == row.Id && c.Basis == FacCycleBases.Rolling
                    && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress), ct);
                await fac.ProgressAsync(actor, row.Id, new FacProgressBody(cycle?.Id,
                    cycle is null ? null : Versions.Token(cycle.RowVersion), null, update.Quantity, update.Completed,
                    BusinessDate.Text(workDate), update.Note, [.. photoIds], update.Completed, null), ct);
            }

            replayClock.UtcNow = started;
            if (seed.Hold is not null)
                await fac.HoldAsync(actor, row.Id, new FacVersionReason(Versions.Token(row.RowVersion), seed.Hold), ct);
            if (seed.Picture)
            {
                var picture = await StagePhotoAsync(photos, actor, seed.Row, row.Name, keys, ct);
                await fac.JobPictureAsync(actor, row.Id, new FacJobPictureBody(Versions.Token(row.RowVersion), picture), ct);
            }
        }
    }

    private static async Task<Guid> StagePhotoAsync(FacPhotos photos, ActorContext actor, int number, string name,
        List<string> keys, CancellationToken ct)
    {
        using var image = DemoImage(number, name);
        var staged = await photos.StageAsync(image, $"demo-{number}.png", "image/png", ct);
        keys.Add(staged.FullKey);
        keys.Add(staged.ThumbKey);
        await photos.RecordStagedAsync(actor, staged, ct);
        return staged.UploadId;
    }

    private static MemoryStream DemoImage(int number, string name)
    {
        using var bitmap = new Bitmap(640, 400);
        using var graphics = Graphics.FromImage(bitmap);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        var sky = Color.FromArgb(120 + (number * 23 % 90), 157 + (number * 7 % 60), 190 + (number * 13 % 60));
        using var gradient = new LinearGradientBrush(new Rectangle(0, 0, 640, 400), sky, Color.FromArgb(56, 74, 99), 90f);
        graphics.FillRectangle(gradient, 0, 0, 640, 400);
        var left = 66 + (number * 37 % 120);
        graphics.FillRectangle(Brushes.SlateGray, left, 128, 151, 154);
        graphics.DrawRectangle(Pens.WhiteSmoke, left, 128, 151, 154);
        graphics.FillRectangle(Brushes.DarkSlateGray, 300 + (number * 41 % 75), 184, 184, 98);
        graphics.FillEllipse(Brushes.WhiteSmoke, 529, 55, 69, 69);
        graphics.FillRectangle(Brushes.DarkSlateGray, 0, 324, 640, 76);
        using var heading = new Font("Segoe UI", 19, FontStyle.Bold);
        using var caption = new Font("Segoe UI", 14);
        graphics.DrawString("DEMO IMAGE", heading, Brushes.White, 18, 333);
        graphics.DrawString(name, caption, Brushes.WhiteSmoke, new RectangleF(18, 364, 604, 32));
        var output = new MemoryStream();
        bitmap.Save(output, ImageFormat.Png);
        output.Position = 0;
        return output;
    }
}
