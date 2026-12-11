using System.ComponentModel.DataAnnotations;

namespace NoBacklog.Api.Models;

/*
 * Who may create an account. Serialized by name ("Open", "InviteOnly",
 * "Closed") like every enum in the API (Program.cs).
 */
public enum SignUpMode
{
    /* Anyone can register. */
    Open,

    /* Only someone holding an invite link for their email can register. */
    InviteOnly,

    /* Nobody can register; invite links don't work either. */
    Closed,
}

/*
 * The sign-up mode an admin has saved: a single row (Id 1) in
 * sign_up_settings. Until an admin saves there is no row and sign-up is Open,
 * which is how the app behaved before the policy existed.
 */
public class SignUpSettings
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;

    public SignUpMode Mode { get; set; }

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/*
 * A single-use invitation for one email address. Only a SHA-256 hash of the
 * token is stored: the link itself is shown once, to the admin who made it,
 * so a copy of the database can't be used to register.
 */
public class Invite
{
    public int Id { get; set; }

    /* As the admin typed it, for display. */
    public string Email { get; set; } = string.Empty;

    /* Identity's normalized form (upper case), for matching the registering email. */
    public string NormalizedEmail { get; set; } = string.Empty;

    /* Lower-case hex SHA-256 of the token. */
    public string TokenHash { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime ExpiresAt { get; set; }

    /* Set when an account registers with it; a used invite never works again. */
    public DateTime? UsedAt { get; set; }
}

/* A pending invite as the admin page lists it. The token is never included. */
public record InviteSummary(int Id, string Email, DateTime CreatedAt, DateTime ExpiresAt);

/* A newly made invite: the only response that carries the token. */
public record CreatedInvite(int Id, string Email, DateTime CreatedAt, DateTime ExpiresAt, string Token);

/*
 * Whether a registration may go ahead. Refused carries the message for the
 * 403; an allowed one may name the invite to mark used once the account exists.
 */
public record SignUpDecision(bool Allowed, string? Message, Invite? Invite)
{
    public static SignUpDecision Allow(Invite? invite = null) => new(true, null, invite);

    public static SignUpDecision Refuse(string message) => new(false, message, null);
}

/* Body of PUT /api/admin/settings/sign-up. */
public class SignUpSettingsRequest
{
    [Required(ErrorMessage = "Mode is required.")]
    [EnumDataType(typeof(SignUpMode), ErrorMessage = "Mode must be Open, InviteOnly or Closed.")]
    public SignUpMode? Mode { get; set; }
}

/* Body of POST /api/admin/invites. */
public class InviteRequest
{
    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Enter a valid email address.")]
    [MaxLength(256, ErrorMessage = "Email must be 256 characters or fewer.")]
    public string Email { get; set; } = string.Empty;
}

/* Body of POST /api/auth/register: the sign-in fields plus an optional invite token. */
public class RegisterRequest : AuthRequest
{
    [MaxLength(200, ErrorMessage = "Invite is too long.")]
    public string? Invite { get; set; }
}
