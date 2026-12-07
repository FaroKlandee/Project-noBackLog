using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using NoBacklog.Api.Json;

namespace NoBacklog.Api.Models;

/* Body of POST /api/auth/register and POST /api/auth/login. */
public class AuthRequest
{
    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Enter a valid email address.")]
    [MaxLength(256, ErrorMessage = "Email must be 256 characters or fewer.")]
    public string Email { get; set; } = string.Empty;

    /*
     * Not trimmed (unlike every other inbound string), so a password with
     * leading or trailing spaces is stored and checked as typed. The length
     * rules are Identity's (Program.cs); MaxLength only stops absurd payloads.
     */
    [Required(ErrorMessage = "Password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be 128 characters or fewer.")]
    [JsonConverter(typeof(UntrimmedStringConverter))]
    public string Password { get; set; } = string.Empty;
}
