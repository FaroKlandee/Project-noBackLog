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

/* Body of POST /api/auth/change-password. Passwords are checked as typed (not trimmed). */
public class ChangePasswordRequest
{
    [Required(ErrorMessage = "Current password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be 128 characters or fewer.")]
    [JsonConverter(typeof(UntrimmedStringConverter))]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required(ErrorMessage = "New password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be 128 characters or fewer.")]
    [JsonConverter(typeof(UntrimmedStringConverter))]
    public string NewPassword { get; set; } = string.Empty;
}

/* Body of POST /api/auth/delete-account. The password is checked as typed (not trimmed). */
public class DeleteAccountRequest
{
    [Required(ErrorMessage = "Password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be 128 characters or fewer.")]
    [JsonConverter(typeof(UntrimmedStringConverter))]
    public string Password { get; set; } = string.Empty;
}

/* Body of POST /api/auth/forgot-password. */
public class ForgotPasswordRequest
{
    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Enter a valid email address.")]
    [MaxLength(256, ErrorMessage = "Email must be 256 characters or fewer.")]
    public string Email { get; set; } = string.Empty;
}

/* Body of POST /api/auth/reset-password: the user and token from the emailed link, and the new password. */
public class ResetPasswordRequest
{
    [Required(ErrorMessage = "This reset link is incomplete.")]
    [MaxLength(100, ErrorMessage = "This reset link is invalid.")]
    public string UserId { get; set; } = string.Empty;

    [Required(ErrorMessage = "This reset link is incomplete.")]
    [MaxLength(2000, ErrorMessage = "This reset link is invalid.")]
    public string Token { get; set; } = string.Empty;

    [Required(ErrorMessage = "New password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be 128 characters or fewer.")]
    [JsonConverter(typeof(UntrimmedStringConverter))]
    public string NewPassword { get; set; } = string.Empty;
}
