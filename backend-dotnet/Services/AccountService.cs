using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

/*
 * Deleting an account, for an admin removing someone (AdminController) and
 * for a user removing their own (AuthController).
 *
 * The database's foreign keys cascade from the user row to their roles,
 * boards and everything on them. Sessions end by themselves: every request
 * looks up the cookie's user (Program.cs), so the next one gets a 401.
 */
public class AccountService : IAccountService
{
    private readonly AppDbContext _context;

    public AccountService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<DeleteAccountResult> DeleteAsync(string userId)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();

        /*
         * An update that changes nothing, to lock the Admin role's row until the
         * transaction ends, so deletions run one at a time. Otherwise two admins
         * deleting each other could both pass the check below, and with no admin
         * left the next person to register would become one.
         */
        await _context.Roles
            .Where(r => r.Id == Roles.AdminRoleId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(r => r.Name, r => r.Name));

        var user = await _context.Users
            .Where(u => u.Id == userId)
            .Select(u => new { u.NormalizedEmail })
            .FirstOrDefaultAsync();
        if (user is null)
            return DeleteAccountResult.NotFound;

        var admins = await _context.UserRoles
            .Where(r => r.RoleId == Roles.AdminRoleId)
            .Select(r => r.UserId)
            .ToListAsync();
        if (admins.Count == 1 && admins[0] == userId)
            return DeleteAccountResult.LastAdmin;

        /* A leftover invite would let a removed person straight back in. */
        await _context.Invites
            .Where(i => i.NormalizedEmail == user.NormalizedEmail)
            .ExecuteDeleteAsync();
        await _context.Users
            .Where(u => u.Id == userId)
            .ExecuteDeleteAsync();

        await transaction.CommitAsync();
        return DeleteAccountResult.Deleted;
    }
}
