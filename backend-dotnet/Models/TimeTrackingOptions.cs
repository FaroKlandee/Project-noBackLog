namespace NoBacklog.Api.Models;

/*
 * The starting time-tracking limits, bound from the "TimeTracking" config
 * section (appsettings / env vars). Defaults live here in code because both
 * appsettings files are gitignored.
 *
 * These apply only until an admin saves limits in the settings page; after
 * that the saved values in the database win (TimeTrackingSettingsService).
 *
 *   MaxEntriesPerCard — stored entries per card; a running entry counts toward it.
 *   MaxRunningTimers  — timers one user has running at the same time, across all
 *                       of their cards (AppDbContext scopes the count to the user).
 */
public class TimeTrackingOptions
{
    public const string SectionName = "TimeTracking";

    public int MaxEntriesPerCard { get; set; } = 5;

    public int MaxRunningTimers { get; set; } = 2;
}
