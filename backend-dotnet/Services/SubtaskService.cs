using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

/*
 * A card's checklist. Ownership comes from AppDbContext's query filters, as
 * for time logs: another user's card or subtask simply isn't found.
 */
public class SubtaskService : ISubtaskService
{
    private readonly AppDbContext _context;

    public SubtaskService(AppDbContext context)
    {
        _context = context;
    }

    /* In the order they were added; Id breaks a tie between equal positions. */
    public async Task<IEnumerable<Subtask>> GetSubtasksAsync(int cardId)
    {
        return await _context.Subtasks
            .Where(s => s.CardId == cardId)
            .OrderBy(s => s.Position)
            .ThenBy(s => s.Id)
            .ToListAsync();
    }

    public async Task<Subtask> CreateSubtaskAsync(int cardId, string title)
    {
        var cardExists = await _context.Cards.AnyAsync(c => c.Id == cardId);
        if (!cardExists)
            throw new KeyNotFoundException($"Card with ID {cardId} not found.");

        var lastPosition = await _context.Subtasks
            .Where(s => s.CardId == cardId)
            .MaxAsync(s => (int?)s.Position);

        var subtask = new Subtask
        {
            CardId = cardId,
            Title = title,
            Position = (lastPosition ?? -1) + 1,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        };

        _context.Subtasks.Add(subtask);
        await _context.SaveChangesAsync();

        return subtask;
    }

    public async Task<Subtask?> UpdateSubtaskAsync(int id, SubtaskUpdateRequest request)
    {
        var subtask = await _context.Subtasks.FindAsync(id);
        if (subtask is null) return null;

        subtask.Title = request.Title ?? subtask.Title;
        subtask.IsDone = request.IsDone ?? subtask.IsDone;
        subtask.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return subtask;
    }

    public async Task<bool> DeleteSubtaskAsync(int id)
    {
        var subtask = await _context.Subtasks.FindAsync(id);
        if (subtask is null) return false;

        _context.Subtasks.Remove(subtask);
        await _context.SaveChangesAsync();

        return true;
    }

    /* Done and total counts for each of the given cards that has any subtasks. */
    public async Task<IReadOnlyDictionary<int, SubtaskProgress>> GetProgressAsync(IEnumerable<int> cardIds)
    {
        var ids = cardIds.ToList();
        if (ids.Count == 0) return new Dictionary<int, SubtaskProgress>();

        var rows = await _context.Subtasks
            .Where(s => ids.Contains(s.CardId))
            .GroupBy(s => s.CardId)
            .Select(g => new { CardId = g.Key, Done = g.Count(s => s.IsDone), Total = g.Count() })
            .ToListAsync();

        return rows.ToDictionary(r => r.CardId, r => new SubtaskProgress(r.Done, r.Total));
    }
}
