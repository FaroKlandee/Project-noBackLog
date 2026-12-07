using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using NoBacklog.Api.Models;

namespace NoBacklog.Api.Authorization;

/*
 * The "Admin" policy: the signed-in user holds the Admin role.
 *
 * Checked against the database on each request rather than against a role
 * claim in the cookie. A claim is written when the user signs in and would
 * keep a revoked admin's access until their cookie is refreshed; reading the
 * role here makes a grant or revoke take effect on the very next request.
 * Admin requests are rare, so the extra query costs nothing noticeable.
 */
public sealed class AdminRequirement : IAuthorizationRequirement
{
    public const string PolicyName = "Admin";
}

public sealed class AdminRequirementHandler : AuthorizationHandler<AdminRequirement>
{
    private readonly UserManager<IdentityUser> _users;

    public AdminRequirementHandler(UserManager<IdentityUser> users)
    {
        _users = users;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, AdminRequirement requirement)
    {
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return;

        var user = await _users.FindByIdAsync(userId);
        if (user is not null && await _users.IsInRoleAsync(user, Roles.Admin))
            context.Succeed(requirement);
    }
}
