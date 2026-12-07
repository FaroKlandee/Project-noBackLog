namespace NoBacklog.Api.Models;

/*
 * App-wide Identity roles. There is one: Admin, which may change the
 * time-tracking limits and grant or revoke Admin for other accounts
 * (AdminController). Everyone else is a regular user.
 *
 * The role row is seeded with a fixed ID (AppDbContext) so migrations and the
 * first-admin grant can refer to it.
 */
public static class Roles
{
    public const string Admin = "Admin";

    public const string AdminRoleId = "3d6f1c2a-8b4e-4f0a-9c7d-2e5b8a1f6c90";
}
