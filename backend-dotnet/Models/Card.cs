using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace NoBacklog.Api.Models;


public enum Priority
{
    Low,
    Medium,
    High
}

public class Card
{
    public int Id { get; set; }

    [Required]
    public int ListId { get; set; }

    [Required(ErrorMessage = "Position is required.")]
    public string Position { get; set; } = string.Empty;

    /// <summary>
    /// Longest card title accepted. Generous on purpose: titles are effectively
    /// unlimited for people, and the cap only stops absurd payloads. Matches the
    /// description's limit.
    /// </summary>
    public const int TitleMaxLength = 2000;

    [Required(ErrorMessage = "Card title is required.")]
    [MaxLength(Card.TitleMaxLength, ErrorMessage = "Card title must be 2000 characters or fewer.")]
    public string Title { get; set; } = string.Empty;

    [MaxLength(2000, ErrorMessage = "Description must be 2000 characters or fewer.")]
    public string? Description { get; set; }

    public Priority Priority { get; set; } = Priority.Medium;

    [MaxLength(50, ErrorMessage = "Time estimate must be 50 characters or fewer.")]
    public string? TimeEstimate { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Navigation properties
    [ForeignKey(nameof(ListId))]
    public List? List { get; set; }

    public ICollection<TimeLog> TimeLogs { get; set; } = new List<TimeLog>();

    /*
     * Not stored: filled in only by GET /api/cards (CardsController.GetAll)
     * for a card with subtasks. Left out of the JSON when null, so another
     * card response (an update, say) never tells the client a card has no
     * subtasks when it simply wasn't counted.
     */
    [NotMapped]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SubtaskProgress? SubtaskProgress { get; set; }
}
