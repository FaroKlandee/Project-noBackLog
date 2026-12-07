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
 * Admin-only routes: the app-wide time-tracking limits and who is an admin.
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

    public AdminController(UserManager<IdentityUser> users, AppDbContext context, ITimeTrackingSettingsService settings)
    {
        _users = users;
        _context = context;
        _settings = settings;
    }

    // PUT /api/admin/settings/time-tracking
    // Body: { maxEntriesPerCard, maxRunningTimers }. Applies to every user at once.
    [HttpPut("settings/time-tracking")]
    public async Task<IActionResult> UpdateTimeTrackingSettings([FromBody] TimeTrackingSettingsRequest request)
    {
        var limits = await _settings.UpdateAsync(request.MaxEntriesPerCard, request.MaxRunningTimers);
        return Ok(new { success = true, message = "Time-tracking limits saved.", data = limits });
    }

    // GET /api/admin/users
    // Every account, by email: [{ id, email, isAdmin }].
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers()
    {
        var users = await _context.Users
            .OrderBy(u => u.NormalizedEmail)
            .Select(u => new
            {
                id = u.Id,
                email = u.Email,
                isAdmin = _context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == Roles.AdminRoleId),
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
}
