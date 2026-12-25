namespace NoBacklog.Api.Services.Interfaces;

public enum DeleteAccountResult
{
    Deleted,
    NotFound,

    /* Refused: the site would be left without an admin. */
    LastAdmin,
}

public interface IAccountService
{
    /*
     * Deletes the account with everything it owns (boards, lists, cards, time
     * entries and subtasks) and any invite for its email. Can't be undone.
     */
    Task<DeleteAccountResult> DeleteAsync(string userId);
}
