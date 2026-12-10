using System.ComponentModel.DataAnnotations;

namespace NoBacklog.Api.Models;

/* Request body for POST /api/subtasks. New subtasks start not done, at the end of the list. */
public class SubtaskCreateRequest
{
    [Required(ErrorMessage = "Card ID is required.")]
    public int? CardId { get; set; }

    [Required(ErrorMessage = "Subtask title is required.")]
    [MaxLength(Subtask.TitleMaxLength, ErrorMessage = "Subtask title must be 500 characters or fewer.")]
    public string Title { get; set; } = string.Empty;
}

/* Request body for PUT /api/subtasks/:id. A field left out (null) is unchanged. */
public class SubtaskUpdateRequest
{
    [MaxLength(Subtask.TitleMaxLength, ErrorMessage = "Subtask title must be 500 characters or fewer.")]
    public string? Title { get; set; }

    public bool? IsDone { get; set; }
}
