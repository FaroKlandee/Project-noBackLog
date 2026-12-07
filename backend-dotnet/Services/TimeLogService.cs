using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

public class TimeLogService : ITimeLogService
{
    private readonly AppDbContext _context;
    private readonly ITimeTrackingSettingsService _settings;

    public TimeLogService(AppDbContext context, ITimeTrackingSettingsService settings)
    {
        _context = context;
        _settings = settings;
    }

    /* Every running timer of the current user (AppDbContext's filter), with its card's title for display. */
    public async Task<IEnumerable<RunningTimerSummary>> GetRunningTimersAsync()
    {
        return await _context.TimeLogs
            .Where(t => t.EndTime == null)
            .OrderBy(t => t.StartTime)
            .Select(t => new RunningTimerSummary(t.Id, t.CardId, t.Card!.Title, t.StartTime))
            .ToListAsync();
    }

    public async Task<IEnumerable<TimeLog>> GetAllTimeLogsAsync(int? cardId)
    {
        var query = _context.TimeLogs.AsQueryable();

        if (cardId.HasValue)
            query = query.Where(t => t.CardId == cardId.Value);

        return await query
            .OrderBy(t => t.StartTime)
            .ToListAsync();
    }

    public async Task<TimeLog?> GetTimeLogByIdAsync(int id)
    {
        return await _context.TimeLogs
            .Include(t => t.Card)
            .FirstOrDefaultAsync(t => t.Id == id);
    }

    public async Task<TimeLog> CreateTimeLogAsync(TimeLog timeLog)
    {
        var cardExists = await _context.Cards.AnyAsync(c => c.Id == timeLog.CardId);
        if (!cardExists)
            throw new KeyNotFoundException($"Card with ID {timeLog.CardId} not found.");

        var limits = await _settings.GetAsync();

        if (!timeLog.EndTime.HasValue)
        {
            await EnsureNoRunningTimerAsync(timeLog.CardId);
            await EnsureBelowRunningLimitAsync(limits);
        }

        await EnsureBelowEntryLimitAsync(timeLog.CardId, limits);

        if (timeLog.EndTime.HasValue && timeLog.EndTime <= timeLog.StartTime)
            throw new ArgumentException("End time must be after start time.");

        if (timeLog.EndTime.HasValue)
            timeLog.Duration = (long)(timeLog.EndTime.Value - timeLog.StartTime).TotalMilliseconds;

        timeLog.CreatedAt = DateTime.UtcNow;
        timeLog.UpdatedAt = DateTime.UtcNow;

        await AddTimeLogAsync(timeLog);

        return timeLog;
    }

    /*
     * Manually correct an entry's start and/or end time (null = unchanged),
     * recomputing Duration. Returns null when the entry doesn't exist.
     *
     * Rules: the end must follow the start, neither may lie in the future
     * (beyond a minute of client/server clock skew), and a running entry's
     * end can't be set here — only its start (see TimeLogUpdateRequest).
     */
    public async Task<TimeLog?> UpdateTimeLogAsync(int id, TimeLogUpdateRequest request)
    {
        var timeLog = await _context.TimeLogs.FindAsync(id);
        if (timeLog is null) return null;

        if (request.EndTime.HasValue && !timeLog.EndTime.HasValue)
            throw new InvalidOperationException("Finish this timer before editing its end time.");

        var newStartTime = request.StartTime.HasValue ? ToUtc(request.StartTime.Value) : timeLog.StartTime;
        var newEndTime = request.EndTime.HasValue ? ToUtc(request.EndTime.Value) : timeLog.EndTime;

        var latest = DateTime.UtcNow.Add(ClockSkewTolerance);
        if (newStartTime > latest || newEndTime > latest)
            throw new ArgumentException("Time entries can't be in the future.");

        if (newEndTime.HasValue && newEndTime <= newStartTime)
            throw new ArgumentException("End time must be after start time.");

        timeLog.StartTime = newStartTime;
        timeLog.EndTime = newEndTime;

        if (newEndTime.HasValue)
            timeLog.Duration = (long)(newEndTime.Value - newStartTime).TotalMilliseconds;

        timeLog.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return timeLog;
    }

    private static readonly TimeSpan ClockSkewTolerance = TimeSpan.FromMinutes(1);

    /*
     * Timestamps are stored as UTC. A client time with an offset binds as
     * Local, and one with no offset as Unspecified, which is taken to be UTC.
     */
    private static DateTime ToUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
    };

    public async Task<bool> DeleteTimeLogAsync(int id)
    {
        var timeLog = await _context.TimeLogs.FindAsync(id);
        if (timeLog is null) return false;

        _context.TimeLogs.Remove(timeLog);
        await _context.SaveChangesAsync();

        return true;
    }

    /*
     * Start a timer on a card. The start time is stamped here, not supplied by
     * the client. A card may have at most one running (EndTime == null) entry,
     * its total entry count — running included — is capped by MaxEntriesPerCard,
     * and the number of timers the user has running across all their cards is
     * capped by MaxRunningTimers (both from ITimeTrackingSettingsService).
     */
    public async Task<TimeLog> StartTimeLogAsync(int cardId)
    {
        var cardExists = await _context.Cards.AnyAsync(c => c.Id == cardId);
        if (!cardExists)
            throw new KeyNotFoundException($"Card with ID {cardId} not found.");

        var limits = await _settings.GetAsync();
        await EnsureNoRunningTimerAsync(cardId);
        await EnsureBelowEntryLimitAsync(cardId, limits);
        await EnsureBelowRunningLimitAsync(limits);

        var now = DateTime.UtcNow;
        var timeLog = new TimeLog
        {
            CardId = cardId,
            StartTime = now,
            CreatedAt = now,
            UpdatedAt = now,
        };

        await AddTimeLogAsync(timeLog);

        return timeLog;
    }

    /*
     * Stop a running timer, stamping its end time and computing Duration (ms).
     * Returns null when the entry doesn't exist; throws if it's already finished.
     */
    public async Task<TimeLog?> FinishTimeLogAsync(int id)
    {
        var timeLog = await _context.TimeLogs.FindAsync(id);
        if (timeLog is null) return null;

        if (timeLog.EndTime.HasValue)
            throw new InvalidOperationException("This timer has already been finished.");

        var now = DateTime.UtcNow;
        timeLog.EndTime = now;
        timeLog.Duration = (long)(now - timeLog.StartTime).TotalMilliseconds;
        timeLog.UpdatedAt = now;

        await _context.SaveChangesAsync();

        return timeLog;
    }

    /*
     * Insert a new entry. EnsureNoRunningTimerAsync is a read-then-write check, so
     * two concurrent starts on one card can both pass it; the second insert is then
     * rejected by the ix_time_logs_card_id_running unique index. That case is
     * reported as the same conflict the check raises, not as a database error.
     */
    private async Task AddTimeLogAsync(TimeLog timeLog)
    {
        _context.TimeLogs.Add(timeLog);
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException) when (timeLog.EndTime is null)
        {
            _context.Entry(timeLog).State = EntityState.Detached;

            var hasRunning = await _context.TimeLogs.AnyAsync(t => t.CardId == timeLog.CardId && t.EndTime == null);
            if (hasRunning)
                throw new InvalidOperationException("A timer is already running on this card.");

            throw;
        }
    }

    private async Task EnsureNoRunningTimerAsync(int cardId)
    {
        var hasRunning = await _context.TimeLogs.AnyAsync(t => t.CardId == cardId && t.EndTime == null);
        if (hasRunning)
            throw new InvalidOperationException("A timer is already running on this card.");
    }

    private async Task EnsureBelowRunningLimitAsync(TimeTrackingLimits limits)
    {
        var max = limits.MaxRunningTimers;
        var running = await _context.TimeLogs.CountAsync(t => t.EndTime == null);
        if (running >= max)
            throw new InvalidOperationException(
                $"Running timer limit reached ({max} at a time). Finish another timer first.");
    }

    private async Task EnsureBelowEntryLimitAsync(int cardId, TimeTrackingLimits limits)
    {
        var max = limits.MaxEntriesPerCard;
        var count = await _context.TimeLogs.CountAsync(t => t.CardId == cardId);
        if (count >= max)
            throw new InvalidOperationException(
                $"Time log limit reached ({max} per card). Delete an entry to log more.");
    }
}
