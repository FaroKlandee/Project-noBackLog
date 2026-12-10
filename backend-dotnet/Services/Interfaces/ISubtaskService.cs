using NoBacklog.Api.Models;

namespace NoBacklog.Api.Services.Interfaces;

public interface ISubtaskService
{
    Task<IEnumerable<Subtask>> GetSubtasksAsync(int cardId);
    Task<Subtask> CreateSubtaskAsync(int cardId, string title);
    Task<Subtask?> UpdateSubtaskAsync(int id, SubtaskUpdateRequest request);
    Task<bool> DeleteSubtaskAsync(int id);
    Task<IEnumerable<Subtask>> ReorderSubtasksAsync(int cardId, IReadOnlyList<int> orderedSubtaskIds);
    Task<IReadOnlyDictionary<int, SubtaskProgress>> GetProgressAsync(IEnumerable<int> cardIds);
}
