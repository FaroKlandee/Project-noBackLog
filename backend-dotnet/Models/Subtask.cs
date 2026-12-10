using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace NoBacklog.Api.Models;

/*
 * One item on a card's checklist: a title and whether it is done.
 *
 * Subtasks keep the order they were added in (Position, an increasing
 * integer). Reordering them is a later follow-up, so a plain integer is
 * enough; cards need the string ranks in CardService because they move.
 */
public class Subtask
{
    /// <summary>Longest subtask title accepted.</summary>
    public const int TitleMaxLength = 500;

    public int Id { get; set; }

    [Required]
    public int CardId { get; set; }

    [Required(ErrorMessage = "Subtask title is required.")]
    [MaxLength(TitleMaxLength, ErrorMessage = "Subtask title must be 500 characters or fewer.")]
    public string Title { get; set; } = string.Empty;

    public bool IsDone { get; set; }

    public int Position { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Navigation property, used by the ownership query filter; never serialised.
    [ForeignKey(nameof(CardId))]
    [JsonIgnore]
    public Card? Card { get; set; }
}

/*
 * How far through its checklist a card is, sent with each card in
 * GET /api/cards so the board can show "2/5" without fetching every
 * card's subtasks.
 */
public record SubtaskProgress(int Done, int Total);
