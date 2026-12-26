using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Tests.Postgres;

/*
 * Deleting accounts against a real Postgres: the parts SQLite can't show are
 * the migrations' own cascades, and two deletions running at the same time.
 * Skipped without Docker, like PostgresOrderingTests.
 */
public class PostgresAccountTests : IClassFixture<PostgresFixture>
{
    private readonly PostgresFixture _db;

    public PostgresAccountTests(PostgresFixture db) => _db = db;

    private AppDbContext NewContext() => new(_db.Options);

    private async Task<string> AddUser(bool admin)
    {
        await using var context = NewContext();
        var email = $"{Guid.NewGuid()}@test.local";
        var user = new IdentityUser { UserName = email, Email = email, NormalizedEmail = email.ToUpperInvariant() };
        context.Users.Add(user);
        if (admin)
            context.UserRoles.Add(new IdentityUserRole<string> { UserId = user.Id, RoleId = Roles.AdminRoleId });
        await context.SaveChangesAsync();
        return user.Id;
    }

    private async Task<DeleteAccountResult> Delete(string userId)
    {
        await using var context = NewContext();
        return await new AccountService(context).DeleteAsync(userId);
    }

    [SkippableFact]
    public async Task Delete_CascadesToEverythingTheUserOwns()
    {
        Skip.If(_db.Unavailable is not null, _db.Unavailable);
        var userId = await AddUser(admin: false);
        await using var context = NewContext();
        var now = DateTime.UtcNow;
        var card = new Card { Title = "Card", Position = "a" };
        var board = new Board { Name = "Board", OwnerId = userId, Lists = [new List { Name = "List", Cards = [card] }] };
        context.Boards.Add(board);
        await context.SaveChangesAsync();
        context.Subtasks.Add(new Subtask { CardId = card.Id, Title = "Subtask" });
        context.TimeLogs.Add(new TimeLog { CardId = card.Id, StartTime = now });
        await context.SaveChangesAsync();

        Assert.Equal(DeleteAccountResult.Deleted, await Delete(userId));

        Assert.False(await context.Users.AnyAsync(u => u.Id == userId));
        Assert.False(await context.Boards.AnyAsync(b => b.Id == board.Id));
        Assert.False(await context.Cards.AnyAsync(c => c.Id == card.Id));
        Assert.False(await context.Subtasks.AnyAsync(s => s.CardId == card.Id));
        Assert.False(await context.TimeLogs.AnyAsync(t => t.CardId == card.Id));
    }

    [SkippableFact]
    public async Task Delete_EveryAdminAtOnce_KeepsExactlyOne()
    {
        Skip.If(_db.Unavailable is not null, _db.Unavailable);
        var ids = new List<string>();

        for (var round = 0; round < 5; round++)
        {
            /* The previous round's survivor is deleted along with five new admins. */
            while (ids.Count < 6) ids.Add(await AddUser(admin: true));

            var results = await Task.WhenAll(ids.Select(id => Task.Run(() => Delete(id))));

            Assert.Single(results, DeleteAccountResult.LastAdmin);
            await using var context = NewContext();
            ids = await context.UserRoles.Where(r => r.RoleId == Roles.AdminRoleId).Select(r => r.UserId).ToListAsync();
            Assert.Single(ids);
        }
    }
}
