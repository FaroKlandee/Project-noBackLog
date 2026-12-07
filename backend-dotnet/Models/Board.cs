using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace NoBacklog.Api.Models;

public class Board
{
    public int Id { get; set; }

    [Required(ErrorMessage = "Board name is required.")]
    [MaxLength(100, ErrorMessage = "Board name must be 100 characters or fewer.")]
    public string Name { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    /*
     * The Identity user who owns the board (see AppDbContext). Never read from
     * or written to JSON: BoardService stamps it from the signed-in user, so a
     * request body can't hand a board to someone else.
     */
    [JsonIgnore]
    public string? OwnerId { get; set; }

    // Navigation properties
    public ICollection<List> Lists { get; set; } = new List<List>();
}