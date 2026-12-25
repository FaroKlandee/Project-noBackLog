using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Controllers;

/*
 * Email-and-password accounts (ASP.NET Identity) with a cookie session.
 *
 * A cookie, chosen over bearer tokens, because the only client is the
 * browser SPA: the cookie is HttpOnly, so script on the page can't read it,
 * and the browser handles storage and expiry. The cookie's settings and the
 * 401/403 responses for signed-out requests are in Program.cs.
 *
 * Every other route requires a signed-in user (the fallback policy in
 * Program.cs); register, login, logout, the sign-up check and the two
 * forgotten-password routes opt out with [AllowAnonymous].
 *
 * Whether someone may register is the sign-up policy an admin sets
 * (SignUpService): open, invite-only or closed.
 */
[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly UserManager<IdentityUser> _users;
    private readonly SignInManager<IdentityUser> _signIn;
    private readonly AppDbContext _context;
    private readonly ISignUpService _signUp;
    private readonly IEmailService _email;
    private readonly IAccountService _accounts;
    private readonly ILogger<AuthController> _logger;

    public const string ForgotPasswordMessage =
        "If an account uses that email, a reset link is on its way. It works for 1 hour.";
    public const string InvalidResetLinkMessage =
        "This reset link is invalid, used or expired. Ask for a new one.";

    public AuthController(UserManager<IdentityUser> users, SignInManager<IdentityUser> signIn, AppDbContext context,
        ISignUpService signUp, IEmailService email, IAccountService accounts, ILogger<AuthController> logger)
    {
        _users = users;
        _signIn = signIn;
        _context = context;
        _signUp = signUp;
        _email = email;
        _accounts = accounts;
        _logger = logger;
    }

    // GET /api/auth/sign-up?invite=TOKEN
    // What the create-account page needs: { mode, invite: { email } | null }.
    // mode is Open while there are no accounts yet, since the first one is always allowed.
    // invite is the email a usable invite token is for, so the page can fill it in.
    [AllowAnonymous]
    [HttpGet("sign-up")]
    public async Task<IActionResult> SignUpStatus([FromQuery] string? invite)
    {
        var mode = await _context.Users.AnyAsync() ? await _signUp.GetModeAsync() : SignUpMode.Open;
        var usable = mode == SignUpMode.Closed ? null : await _signUp.FindUsableInviteAsync(invite);

        return Ok(new
        {
            success = true,
            data = new { mode, invite = usable is null ? null : new { email = usable.Email } },
        });
    }

    // POST /api/auth/register
    // Body: { email, password, invite? }. Creates the account and signs it in.
    // 403 when the sign-up policy refuses it (closed, or invite-only without a usable invite for this email).
    [AllowAnonymous]
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request)
    {
        var decision = await _signUp.DecideAsync(request.Email, request.Invite);
        if (!decision.Allowed)
            return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = decision.Message });

        var user = new IdentityUser { UserName = request.Email, Email = request.Email };
        var result = await _users.CreateAsync(user, request.Password);

        if (!result.Succeeded)
        {
            /*
             * UserName is the email, so a taken address fails both the unique
             * user-name and unique-email checks; report it once, as a conflict.
             */
            if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.DuplicateEmail)))
                return Conflict(new { success = false, message = "An account with this email already exists." });

            var message = string.Join(" ", result.Errors.Select(e => e.Description));
            return BadRequest(new { success = false, message });
        }

        if (decision.Invite is not null)
            await _signUp.MarkUsedAsync(decision.Invite);

        await ClaimOwnerlessBoardsAsync(user);
        await GrantAdminIfNoneAsync(user);
        await _signIn.SignInAsync(user, isPersistent: true);

        return StatusCode(StatusCodes.Status201Created,
            new { success = true, message = "Account created.", data = await UserPayloadAsync(user) });
    }

    // POST /api/auth/login
    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] AuthRequest request)
    {
        var user = await _users.FindByEmailAsync(request.Email);
        if (user is null)
            return Unauthorized(new { success = false, message = "Email or password is incorrect." });

        /* lockoutOnFailure: repeated wrong passwords lock the account for a while (Program.cs). */
        var result = await _signIn.PasswordSignInAsync(user, request.Password, isPersistent: true, lockoutOnFailure: true);

        if (result.IsLockedOut)
            return Unauthorized(new { success = false, message = "Too many failed attempts. Try again in a few minutes." });

        if (!result.Succeeded)
            return Unauthorized(new { success = false, message = "Email or password is incorrect." });

        return Ok(new { success = true, message = "Signed in.", data = await UserPayloadAsync(user) });
    }

    // POST /api/auth/logout
    // Allowed signed out too, so a second logout (or one after the cookie expired) still succeeds.
    [AllowAnonymous]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await _signIn.SignOutAsync();
        return Ok(new { success = true, message = "Signed out." });
    }

    // GET /api/auth/me
    // The signed-in user ({ email, isAdmin }); a signed-out request gets the fallback policy's 401.
    // isAdmin is read fresh each time, so the frontend sees a grant or revoke on its next check.
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var user = await _users.GetUserAsync(User);
        if (user is null)
            return Unauthorized(new { success = false, message = "Sign in to continue." });

        return Ok(new { success = true, data = await UserPayloadAsync(user) });
    }

    // POST /api/auth/change-password
    // Body: { currentPassword, newPassword }. Keeps this session signed in; the
    // account's other sessions are signed out (the security stamp changes).
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var user = await _users.GetUserAsync(User);
        if (user is null)
            return Unauthorized(new { success = false, message = "Sign in to continue." });

        var result = await _users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch)))
                return BadRequest(new { success = false, message = "Current password is incorrect." });

            return BadRequest(new { success = false, message = string.Join(" ", result.Errors.Select(e => e.Description)) });
        }

        await _signIn.RefreshSignInAsync(user);
        return Ok(new { success = true, message = "Password changed. Your other devices are signed out." });
    }

    // POST /api/auth/delete-account
    // Body: { password }. Deletes the signed-in user's account and all their
    // boards, and signs them out everywhere. Can't be undone, so it asks for
    // the password again. 409 for the only admin.
    [HttpPost("delete-account")]
    public async Task<IActionResult> DeleteAccount([FromBody] DeleteAccountRequest request)
    {
        var user = await _users.GetUserAsync(User);
        if (user is null)
            return Unauthorized(new { success = false, message = "Sign in to continue." });

        if (!await _users.CheckPasswordAsync(user, request.Password))
            return BadRequest(new { success = false, message = "Password is incorrect." });

        if (await _accounts.DeleteAsync(user.Id) == DeleteAccountResult.LastAdmin)
            return Conflict(new
            {
                success = false,
                message = "You're the only admin. Make someone else an admin before deleting your account.",
            });

        await _signIn.SignOutAsync();
        return Ok(new { success = true, message = "Your account and boards are deleted." });
    }

    // POST /api/auth/forgot-password
    // Body: { email }. Emails a reset link when an account has the email. The
    // answer is the same either way, so it doesn't tell anyone which emails
    // have accounts (register's 409 still does while sign-up is open).
    [AllowAnonymous]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        var user = await _users.FindByEmailAsync(request.Email);
        if (user is not null)
        {
            var token = await _users.GeneratePasswordResetTokenAsync(user);
            var link = $"{_email.LinkBaseUrl}/reset-password?user={Uri.EscapeDataString(user.Id)}&token={Uri.EscapeDataString(token)}";
            var body =
                "Someone asked to reset the password for your noBacklog account.\n\n" +
                $"Choose a new password here (the link works once, for 1 hour):\n{link}\n\n" +
                "If it wasn't you, ignore this email: your password stays as it is.\n";

            /* A failed send is logged, not reported: an error here would reveal that the account exists. */
            try
            {
                await _email.SendAsync(user.Email!, "Reset your noBacklog password", body);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Couldn't send the password reset email");
            }
        }

        return Ok(new { success = true, message = ForgotPasswordMessage });
    }

    // POST /api/auth/reset-password
    // Body: { userId, token, newPassword } (userId and token from the emailed link).
    // Sets the new password, ends every session of the account and lifts a lockout.
    // Doesn't sign in: the page sends the user to sign in with the new password.
    [AllowAnonymous]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        var user = await _users.FindByIdAsync(request.UserId);
        if (user is null)
            return BadRequest(new { success = false, message = InvalidResetLinkMessage });

        var result = await _users.ResetPasswordAsync(user, request.Token, request.NewPassword);
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken)))
                return BadRequest(new { success = false, message = InvalidResetLinkMessage });

            return BadRequest(new { success = false, message = string.Join(" ", result.Errors.Select(e => e.Description)) });
        }

        await _users.ResetAccessFailedCountAsync(user);
        await _users.SetLockoutEndDateAsync(user, null);

        return Ok(new { success = true, message = "Password changed. Sign in with your new password." });
    }

    private async Task<object> UserPayloadAsync(IdentityUser user) => new
    {
        email = user.Email,
        isAdmin = await _users.IsInRoleAsync(user, Roles.Admin),
    };

    /*
     * The first account becomes the admin, so a new installation has someone
     * who can reach the settings page. Checked as "no admin yet" rather than
     * "first user", which also covers a database whose accounts predate roles
     * if the AddRolesAndTimeTrackingSettings migration found no one to promote.
     * Admins can't revoke the last admin (AdminController), so once there is
     * one, later sign-ups stay regular users.
     */
    private async Task GrantAdminIfNoneAsync(IdentityUser user)
    {
        if ((await _users.GetUsersInRoleAsync(Roles.Admin)).Count == 0)
            await _users.AddToRoleAsync(user, Roles.Admin);
    }

    /*
     * Boards made before accounts existed have no owner and are invisible to
     * everyone. The first account to register takes them over, so the
     * existing local data isn't stranded. Later accounts never do: by then
     * there are none left, and a database that starts empty never has any.
     */
    private async Task ClaimOwnerlessBoardsAsync(IdentityUser user)
    {
        if (await _users.Users.CountAsync() != 1)
            return;

        await _context.Boards
            .IgnoreQueryFilters()
            .Where(b => b.OwnerId == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(b => b.OwnerId, user.Id));
    }
}
