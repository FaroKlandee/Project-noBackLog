using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

/*
 * The sign-up policy: whether new accounts are open, invite-only or closed,
 * and the single-use invites that let one email register while invite-only.
 *
 * An invite also works while sign-up is open (it is simply marked used), and
 * never while closed: closed means nobody.
 */
public class SignUpService : ISignUpService
{
    public static readonly TimeSpan InviteLifetime = TimeSpan.FromDays(7);

    public const string ClosedMessage = "New accounts aren't being created right now.";
    public const string InviteRequiredMessage = "Sign-up is by invitation only. Ask an admin for an invite link.";
    public const string InvalidInviteMessage = "This invite link is invalid, used or expired. Ask an admin for a new one.";
    public const string WrongEmailMessage = "This invite is for a different email address.";

    private readonly AppDbContext _context;
    private readonly ILookupNormalizer _normalizer;

    public SignUpService(AppDbContext context, ILookupNormalizer normalizer)
    {
        _context = context;
        _normalizer = normalizer;
    }

    public async Task<SignUpMode> GetModeAsync()
    {
        var saved = await _context.SignUpSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == SignUpSettings.SingletonId);

        return saved?.Mode ?? SignUpMode.Open;
    }

    /* Two admins saving the first row at once: the loser retries as an update, as for the time-tracking limits. */
    public async Task<SignUpMode> SetModeAsync(SignUpMode mode)
    {
        try
        {
            return await SaveModeAsync(mode);
        }
        catch (DbUpdateException)
        {
            _context.ChangeTracker.Clear();
            return await SaveModeAsync(mode);
        }
    }

    private async Task<SignUpMode> SaveModeAsync(SignUpMode mode)
    {
        var saved = await _context.SignUpSettings.FindAsync(SignUpSettings.SingletonId);
        if (saved is null)
        {
            saved = new SignUpSettings();
            _context.SignUpSettings.Add(saved);
        }

        saved.Mode = mode;
        saved.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        return saved.Mode;
    }

    public async Task<SignUpDecision> DecideAsync(string email, string? inviteToken)
    {
        if (!await _context.Users.AnyAsync())
            return SignUpDecision.Allow();

        var mode = await GetModeAsync();
        if (mode == SignUpMode.Closed)
            return SignUpDecision.Refuse(ClosedMessage);

        var invite = await FindUsableInviteAsync(inviteToken);

        if (mode == SignUpMode.Open)
            return SignUpDecision.Allow(invite is not null && Matches(invite, email) ? invite : null);

        if (string.IsNullOrEmpty(inviteToken))
            return SignUpDecision.Refuse(InviteRequiredMessage);
        if (invite is null)
            return SignUpDecision.Refuse(InvalidInviteMessage);
        if (!Matches(invite, email))
            return SignUpDecision.Refuse(WrongEmailMessage);

        return SignUpDecision.Allow(invite);
    }

    public async Task MarkUsedAsync(Invite invite)
    {
        await _context.Invites
            .Where(i => i.Id == invite.Id && i.UsedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(i => i.UsedAt, DateTime.UtcNow));
    }

    public async Task<Invite?> FindUsableInviteAsync(string? token)
    {
        if (string.IsNullOrEmpty(token))
            return null;

        var hash = Hash(token);
        var now = DateTime.UtcNow;
        return await _context.Invites
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.TokenHash == hash && i.UsedAt == null && i.ExpiresAt > now);
    }

    public async Task<IReadOnlyList<InviteSummary>> GetPendingInvitesAsync()
    {
        var now = DateTime.UtcNow;
        return await _context.Invites
            .AsNoTracking()
            .Where(i => i.UsedAt == null && i.ExpiresAt > now)
            .OrderByDescending(i => i.CreatedAt).ThenByDescending(i => i.Id)
            .Select(i => new InviteSummary(i.Id, i.Email, i.CreatedAt, i.ExpiresAt))
            .ToListAsync();
    }

    public async Task<CreatedInvite> CreateInviteAsync(string email)
    {
        var normalized = _normalizer.NormalizeEmail(email);

        if (await _context.Users.AnyAsync(u => u.NormalizedEmail == normalized))
            throw new InvalidOperationException("An account with this email already exists.");

        /* One live link per email: a new invite replaces any unused one, so an old link stops working. */
        await _context.Invites
            .Where(i => i.NormalizedEmail == normalized && i.UsedAt == null)
            .ExecuteDeleteAsync();

        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var now = DateTime.UtcNow;
        var invite = new Invite
        {
            Email = email,
            NormalizedEmail = normalized,
            TokenHash = Hash(token),
            CreatedAt = now,
            ExpiresAt = now.Add(InviteLifetime),
        };
        _context.Invites.Add(invite);
        await _context.SaveChangesAsync();

        return new CreatedInvite(invite.Id, invite.Email, invite.CreatedAt, invite.ExpiresAt, token);
    }

    public async Task<bool> RevokeInviteAsync(int id)
    {
        var deleted = await _context.Invites
            .Where(i => i.Id == id && i.UsedAt == null)
            .ExecuteDeleteAsync();
        return deleted > 0;
    }

    private bool Matches(Invite invite, string email) =>
        invite.NormalizedEmail == _normalizer.NormalizeEmail(email);

    private static string Hash(string token) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
