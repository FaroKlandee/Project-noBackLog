using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Options;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Services;

public class TimeTrackingSettingsServiceTests : IDisposable
{
    private readonly TestDb _db = new();

    public void Dispose() => _db.Dispose();

    private static TimeTrackingSettingsService CreateService(AppDbContext context) =>
        new(context, Options.Create(new TimeTrackingOptions { MaxEntriesPerCard = 7, MaxRunningTimers = 3 }));

    [Fact]
    public async Task Get_NothingSaved_ReturnsConfigDefaults()
    {
        var limits = await CreateService(_db.NewContext()).GetAsync();

        Assert.Equal(new TimeTrackingLimits(7, 3), limits);
    }

    [Fact]
    public async Task Update_FirstSave_InsertsTheRowThatGetThenReturns()
    {
        var saved = await CreateService(_db.NewContext()).UpdateAsync(10, 4);

        Assert.Equal(new TimeTrackingLimits(10, 4), saved);
        Assert.Equal(new TimeTrackingLimits(10, 4), await CreateService(_db.NewContext()).GetAsync());
    }

    [Fact]
    public async Task Update_Again_OverwritesTheSingleRow()
    {
        await CreateService(_db.NewContext()).UpdateAsync(10, 4);

        await CreateService(_db.NewContext()).UpdateAsync(2, 1);

        using var context = _db.NewContext();
        var row = Assert.Single(context.TimeTrackingSettings);
        Assert.Equal((2, 1), (row.MaxEntriesPerCard, row.MaxRunningTimers));
    }

    [Fact]
    public async Task Update_LosesTheFirstSaveRace_RetriesAsAnUpdate()
    {
        // Another admin's first save lands after this one found no row but before it inserts.
        var service = CreateService(_db.NewContext(new BeforeSaveInterceptor(() =>
        {
            using var other = _db.NewContext();
            other.TimeTrackingSettings.Add(new TimeTrackingSettings { MaxEntriesPerCard = 50, MaxRunningTimers = 9 });
            other.SaveChanges();
        })));

        var saved = await service.UpdateAsync(10, 4);

        Assert.Equal(new TimeTrackingLimits(10, 4), saved);
        using var context = _db.NewContext();
        var row = Assert.Single(context.TimeTrackingSettings);
        Assert.Equal((10, 4), (row.MaxEntriesPerCard, row.MaxRunningTimers));
    }

    [Fact]
    public async Task SavedLimits_AreWhatTimeLogServiceEnforces()
    {
        var card = _db.AddCardWithParents();
        await CreateService(_db.NewContext()).UpdateAsync(1, 3);
        _db.AddTimeLog(card.Id, new DateTime(2026, 1, 1, 9, 0, 0, DateTimeKind.Utc), new DateTime(2026, 1, 1, 10, 0, 0, DateTimeKind.Utc));

        using var context = _db.NewContext();
        var timeLogs = new TimeLogService(context, CreateService(context));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => timeLogs.StartTimeLogAsync(card.Id));
        Assert.Equal("Time log limit reached (1 per card). Delete an entry to log more.", ex.Message);
    }

    /* Runs an action once, just before the first SaveChanges on its context. */
    private sealed class BeforeSaveInterceptor(Action action) : SaveChangesInterceptor
    {
        private bool _ran;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (!_ran)
            {
                _ran = true;
                action();
            }
            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }
}
