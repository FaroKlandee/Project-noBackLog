using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Authorization;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Controllers;

/*
 * Admin-only routes: the app-wide time-tracking limits, the sign-up policy
 * and its invites, who is an admin, and removing accounts.
 *
 * Every route needs the "Admin" policy (Program.cs): signed out → 401,
 * signed in without the Admin role → 403, both in the usual envelope.
 * Reading the limits stays open to everyone at GET /api/timelogs/settings,
 * because every user's time-tracking UI needs them.
 */
[ApiController]
[Route("api/admin")]
[Authorize(Policy = AdminRequirement.PolicyName)]
public class AdminController : ControllerBase
{
    private readonly UserManager<IdentityUser> _users;
    private readonly AppDbContext _context;
    private readonly ITimeTrackingSettingsService _settings;
    private readonly ISignUpService _signUp;
    private readonly IAccountService _accounts;

    public AdminController(UserManager<IdentityUser> users, AppDbContext context, ITimeTrackingSettingsService settings,
        ISignUpService signUp, IAccountService accounts)
    {
        _users = users;
        _context = context;
        _settings = settings;
        _signUp = signUp;
        _accounts = accounts;
    }

    // PUT /api/admin/settings/time-tracking
    // Body: { maxEntriesPerCard, maxRunningTimers }. Applies to every user at once.
    [HttpPut("settings/time-tracking")]
    public async Task<IActionResult> UpdateTimeTrackingSettings([FromBody] TimeTrackingSettingsRequest request)
    {
        var limits = await _settings.UpdateAsync(request.MaxEntriesPerCard, request.MaxRunningTimers);
        return Ok(new { success = true, message = "Time-tracking limits saved.", data = limits });
    }

    // GET /api/admin/settings/sign-up
    // The saved mode: { mode } (Open until an admin saves one).
    [HttpGet("settings/sign-up")]
    public async Task<IActionResult> GetSignUpSettings() =>
        Ok(new { success = true, data = new { mode = await _signUp.GetModeAsync() } });

    // PUT /api/admin/settings/sign-up
    // Body: { mode }: "Open", "InviteOnly" or "Closed". Existing accounts are unaffected.
    [HttpPut("settings/sign-up")]
    public async Task<IActionResult> UpdateSignUpSettings([FromBody] SignUpSettingsRequest request)
    {
        var mode = await _signUp.SetModeAsync(request.Mode!.Value);
        return Ok(new { success = true, message = "Sign-up setting saved.", data = new { mode } });
    }

    // GET /api/admin/invites
    // Pending invites, newest first: [{ id, email, createdAt, expiresAt }]. Tokens are never listed.
    [HttpGet("invites")]
    public async Task<IActionResult> GetInvites() =>
        Ok(new { success = true, data = await _signUp.GetPendingInvitesAsync() });

    // POST /api/admin/invites
    // Body: { email }. 201 with { id, email, createdAt, expiresAt, token }: the only time the token is shown.
    // Replaces any pending invite for the same email. 409 when an account already has it.
    [HttpPost("invites")]
    public async Task<IActionResult> CreateInvite([FromBody] InviteRequest request)
    {
        try
        {
            var invite = await _signUp.CreateInviteAsync(request.Email);
            return StatusCode(StatusCodes.Status201Created,
                new { success = true, message = "Invite created.", data = invite });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { success = false, message = ex.Message });
        }
    }

    // DELETE /api/admin/invites/:id
    // Revokes a pending invite, so its link stops working. 404 when there is no pending invite with that ID.
    [HttpDelete("invites/{id:int}")]
    public async Task<IActionResult> RevokeInvite(int id)
    {
        if (!await _signUp.RevokeInviteAsync(id))
            return NotFound(new { success = false, message = "Invite not found." });

        return Ok(new { success = true, message = "Invite revoked." });
    }

    // GET /api/admin/users
    // Every account, by email: [{ id, email, isAdmin, boardCount }].
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers()
    {
        /* IgnoreQueryFilters: boards are otherwise limited to the admin's own. */
        var users = await _context.Users
            .IgnoreQueryFilters()
            .OrderBy(u => u.NormalizedEmail)
            .Select(u => new
            {
                id = u.Id,
                email = u.Email,
                isAdmin = _context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == Roles.AdminRoleId),
                boardCount = _context.Boards.Count(b => b.OwnerId == u.Id),
            })
            .ToListAsync();

        return Ok(new { success = true, data = users });
    }

    // PUT /api/admin/users/:id/admin
    // Body: { isAdmin }. Grants or revokes the Admin role; setting what is already true is a no-op.
    [HttpPut("users/{id}/admin")]
    public async Task<IActionResult> SetAdmin(string id, [FromBody] AdminRoleRequest request)
    {
        var user = await _users.FindByIdAsync(id);
        if (user is null)
            return NotFound(new { success = false, message = "User not found." });

        var isAdmin = await _users.IsInRoleAsync(user, Roles.Admin);
        var makeAdmin = request.IsAdmin!.Value;

        if (makeAdmin && !isAdmin)
        {
            await _users.AddToRoleAsync(user, Roles.Admin);
        }
        else if (!makeAdmin && isAdmin)
        {
            /*
             * Someone must always be able to reach the settings page. Two admins
             * revoking each other at the same instant could still both pass this
             * check; with a handful of admins that is accepted rather than locked.
             */
            if ((await _users.GetUsersInRoleAsync(Roles.Admin)).Count <= 1)
                return Conflict(new { success = false, message = "There must be at least one admin." });

            await _users.RemoveFromRoleAsync(user, Roles.Admin);
        }

        return Ok(new { success = true, data = new { id = user.Id, email = user.Email, isAdmin = makeAdmin } });
    }

    // DELETE /api/admin/users/:id
    // Removes someone's account and all their boards; can't be undone. An admin's
    // own account is refused (409): that goes through POST /api/auth/delete-account,
    // which asks for the password.
    [HttpDelete("users/{id}")]
    public async Task<IActionResult> DeleteUser(string id)
    {
        if (id == _users.GetUserId(User))
            return Conflict(new { success = false, message = "Delete your own account from the account menu." });

        return await _accounts.DeleteAsync(id) switch
        {
            DeleteAccountResult.NotFound => NotFound(new { success = false, message = "User not found." }),
            DeleteAccountResult.LastAdmin => Conflict(new { success = false, message = "There must be at least one admin." }),
            _ => Ok(new { success = true, message = "Account removed." }),
        };
    }
}
