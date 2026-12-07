using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

/*
 * App-wide time-tracking limits, editable by an admin.
 *
 * The saved values live in one database row. When no admin has saved yet the
 * config values (TimeTrackingOptions, "TimeTracking" section) apply, so a new
 * database works without seeding and appsettings can still set the starting
 * point. Once saved, the row wins and config is no longer read.
 *
 * Lowering a limit never removes anything: entries and running timers above
 * the new limit stay, and only new starts and entries are refused until the
 * count drops below it.
 */
public class TimeTrackingSettingsService : ITimeTrackingSettingsService
{
    private readonly AppDbContext _context;
    private readonly TimeTrackingOptions _defaults;

    public TimeTrackingSettingsService(AppDbContext context, IOptions<TimeTrackingOptions> defaults)
    {
        _context = context;
        _defaults = defaults.Value;
    }

    public async Task<TimeTrackingLimits> GetAsync()
    {
        var saved = await _context.TimeTrackingSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == TimeTrackingSettings.SingletonId);

        return saved is null
            ? new TimeTrackingLimits(_defaults.MaxEntriesPerCard, _defaults.MaxRunningTimers)
            : new TimeTrackingLimits(saved.MaxEntriesPerCard, saved.MaxRunningTimers);
    }

    /*
     * Two admins saving for the very first time at once would both insert row
     * 1; the loser's insert hits the primary key, and it retries once as an
     * update of the row the winner wrote (last save wins, as for any update).
     */
    public async Task<TimeTrackingLimits> UpdateAsync(int maxEntriesPerCard, int maxRunningTimers)
    {
        try
        {
            return await SaveAsync(maxEntriesPerCard, maxRunningTimers);
        }
        catch (DbUpdateException)
        {
            _context.ChangeTracker.Clear();
            return await SaveAsync(maxEntriesPerCard, maxRunningTimers);
        }
    }

    private async Task<TimeTrackingLimits> SaveAsync(int maxEntriesPerCard, int maxRunningTimers)
    {
        var saved = await _context.TimeTrackingSettings.FindAsync(TimeTrackingSettings.SingletonId);
        if (saved is null)
        {
            saved = new TimeTrackingSettings();
            _context.TimeTrackingSettings.Add(saved);
        }

        saved.MaxEntriesPerCard = maxEntriesPerCard;
        saved.MaxRunningTimers = maxRunningTimers;
        saved.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return new TimeTrackingLimits(saved.MaxEntriesPerCard, saved.MaxRunningTimers);
    }
}
