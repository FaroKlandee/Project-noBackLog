using NoBacklog.Api.Models;

namespace NoBacklog.Api.Services.Interfaces;

public interface ISignUpService
{
    /* The saved mode, or Open when no admin has saved one. */
    Task<SignUpMode> GetModeAsync();

    /* Saves the mode for everyone. */
    Task<SignUpMode> SetModeAsync(SignUpMode mode);

    /*
     * Whether this email may register now, with this (optional) invite token.
     * The very first account is always allowed, so a new installation can get
     * its admin whatever the mode.
     */
    Task<SignUpDecision> DecideAsync(string email, string? inviteToken);

    /* Marks an invite used, after its account was created. */
    Task MarkUsedAsync(Invite invite);

    /* The unused, unexpired invite with this token, or null. */
    Task<Invite?> FindUsableInviteAsync(string? token);

    /* Unused, unexpired invites, newest first. */
    Task<IReadOnlyList<InviteSummary>> GetPendingInvitesAsync();

    /*
     * Makes an invite for the email, replacing any pending one for it.
     * InvalidOperationException when an account already has the email.
     */
    Task<CreatedInvite> CreateInviteAsync(string email);

    /* Deletes a pending invite; false when there is none with that ID. */
    Task<bool> RevokeInviteAsync(int id);
}
