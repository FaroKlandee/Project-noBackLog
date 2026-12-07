using NoBacklog.Api.Models;

namespace NoBacklog.Api.Services.Interfaces;

public interface ITimeTrackingSettingsService
{
    /* The limits in effect: the saved row, or the config defaults when none is saved. */
    Task<TimeTrackingLimits> GetAsync();

    /* Saves new limits for everyone. Callers validate the ranges (TimeTrackingSettingsRequest). */
    Task<TimeTrackingLimits> UpdateAsync(int maxEntriesPerCard, int maxRunningTimers);
}
