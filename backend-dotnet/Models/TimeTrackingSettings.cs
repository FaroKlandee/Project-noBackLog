using System.ComponentModel.DataAnnotations;

namespace NoBacklog.Api.Models;

/*
 * The time-tracking limits an admin has saved: a single row (Id 1) in
 * time_tracking_settings. Until an admin saves for the first time there is no
 * row, and the limits come from TimeTrackingOptions (config) instead; see
 * TimeTrackingSettingsService.
 */
public class TimeTrackingSettings
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;

    public int MaxEntriesPerCard { get; set; }

    public int MaxRunningTimers { get; set; }

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/* The limits in effect, as GET /api/timelogs/settings returns them. */
public record TimeTrackingLimits(int MaxEntriesPerCard, int MaxRunningTimers);

/*
 * Body of PUT /api/admin/settings/time-tracking. A missing field binds as 0
 * and fails its range, so both are effectively required.
 */
public class TimeTrackingSettingsRequest
{
    public const int MaxEntriesPerCardLimit = 100;
    public const int MaxRunningTimersLimit = 20;

    [Range(1, MaxEntriesPerCardLimit, ErrorMessage = "Entries per card must be between 1 and 100.")]
    public int MaxEntriesPerCard { get; set; }

    [Range(1, MaxRunningTimersLimit, ErrorMessage = "Running timers must be between 1 and 20.")]
    public int MaxRunningTimers { get; set; }
}

/* Body of PUT /api/admin/users/{id}/admin. */
public class AdminRoleRequest
{
    [Required(ErrorMessage = "isAdmin is required.")]
    public bool? IsAdmin { get; set; }
}
