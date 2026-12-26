using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Models;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * Removing accounts: an admin removing someone (DELETE /api/admin/users/:id)
 * and a user deleting their own (POST /api/auth/delete-account). These use the
 * real cookie flow, because what happens to open sessions matters.
 */
public class DeleteAccountTests : IDisposable
{
    private const string Password = "correct horse battery";

    private readonly ApiFactory _api = new();
    private readonly List<HttpClient> _clients = [];
    private readonly HttpClient _admin;
    private readonly HttpClient _member;

    /* Ada registers first, so she is the admin. */
    public DeleteAccountTests()
    {
        _admin = Register("ada@example.com");
        _member = Register("bob@example.com");
    }

    public void Dispose()
    {
        foreach (var client in _clients) client.Dispose();
        _api.Dispose();
    }

    private HttpClient Client()
    {
        var client = _api.CreateClient();
        _clients.Add(client);
        return client;
    }

    private HttpClient Register(string email)
    {
        var client = Client();
        client.PostAsJsonAsync("/api/auth/register", new { email, password = Password })
            .GetAwaiter().GetResult().EnsureSuccessStatusCode();
        return client;
    }

    private async Task<HttpClient> SignIn(string email)
    {
        var client = Client();
        await ApiAssert.Success(await client.PostAsJsonAsync("/api/auth/login", new { email, password = Password }));
        return client;
    }

    private string IdOf(string email)
    {
        using var context = _api.Db.NewContext();
        return context.Users.Single(u => u.Email == email).Id;
    }

    private bool Exists(string email)
    {
        using var context = _api.Db.NewContext();
        return context.Users.Any(u => u.Email == email);
    }

    private static Task<HttpResponseMessage> DeleteOwn(HttpClient client, string password = Password) =>
        client.PostAsJsonAsync("/api/auth/delete-account", new { password });

    /* A board with one of everything under it. */
    private void SeedBoard(string ownerEmail)
    {
        var board = _api.Db.AddBoard($"Board of {ownerEmail}", IdOf(ownerEmail));
        var card = _api.Db.AddCard(_api.Db.AddList(board.Id).Id);
        _api.Db.AddSubtask(card.Id);
        _api.Db.AddTimeLog(card.Id, new DateTime(2026, 1, 1, 9, 0, 0, DateTimeKind.Utc));
    }

    private (int Boards, int Lists, int Cards, int Subtasks, int TimeLogs) Counts()
    {
        using var context = _api.Db.NewContext();
        return (context.Boards.Count(), context.Lists.Count(), context.Cards.Count(),
            context.Subtasks.Count(), context.TimeLogs.Count());
    }

    /* ---- An admin removing someone ---- */

    [Fact]
    public async Task AdminDelete_RemovesTheAccountAndOnlyItsBoards()
    {
        SeedBoard("ada@example.com");
        SeedBoard("bob@example.com");
        SeedBoard("bob@example.com");

        await ApiAssert.Success(await _admin.DeleteAsync($"/api/admin/users/{IdOf("bob@example.com")}"));

        Assert.False(Exists("bob@example.com"));
        Assert.Equal((1, 1, 1, 1, 1), Counts());
        using var context = _api.Db.NewContext();
        Assert.Equal("Board of ada@example.com", context.Boards.Single().Name);
    }

    [Fact]
    public async Task AdminDelete_EndsThePersonsSessionsAndSignIn()
    {
        await ApiAssert.Success(await _member.GetAsync("/api/auth/me"));

        await ApiAssert.Success(await _admin.DeleteAsync($"/api/admin/users/{IdOf("bob@example.com")}"));

        await ApiAssert.Failure(await _member.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
        await ApiAssert.Failure(await _member.PostAsJsonAsync("/api/boards", new { name = "Ghost" }), HttpStatusCode.Unauthorized);
        await ApiAssert.Failure(
            await Client().PostAsJsonAsync("/api/auth/login", new { email = "bob@example.com", password = Password }),
            HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task AdminDelete_AlsoDeletesInvitesForThatEmailOnly()
    {
        using (var context = _api.Db.NewContext())
        {
            foreach (var email in new[] { "bob@example.com", "carol@example.com" })
                context.Invites.Add(new Invite
                {
                    Email = email,
                    NormalizedEmail = email.ToUpperInvariant(),
                    TokenHash = email,
                    CreatedAt = DateTime.UtcNow,
                    ExpiresAt = DateTime.UtcNow.AddDays(7),
                });
            context.SaveChanges();
        }

        await ApiAssert.Success(await _admin.DeleteAsync($"/api/admin/users/{IdOf("bob@example.com")}"));

        using var after = _api.Db.NewContext();
        Assert.Equal("carol@example.com", Assert.Single(after.Invites.AsNoTracking()).Email);
    }

    [Fact]
    public async Task AdminDelete_AnotherAdmin_Succeeds()
    {
        _api.Db.MakeAdmin(IdOf("bob@example.com"));

        await ApiAssert.Success(await _admin.DeleteAsync($"/api/admin/users/{IdOf("bob@example.com")}"));

        Assert.False(Exists("bob@example.com"));
    }

    [Fact]
    public async Task AdminDelete_Self_Returns409EvenWithAnotherAdmin()
    {
        _api.Db.MakeAdmin(IdOf("bob@example.com"));

        var message = await ApiAssert.Failure(
            await _admin.DeleteAsync($"/api/admin/users/{IdOf("ada@example.com")}"), HttpStatusCode.Conflict);

        Assert.Equal("Delete your own account from the account menu.", message);
        Assert.True(Exists("ada@example.com"));
    }

    [Fact]
    public async Task AdminDelete_UnknownUser_Returns404()
    {
        Assert.Equal("User not found.",
            await ApiAssert.Failure(await _admin.DeleteAsync("/api/admin/users/no-such-user"), HttpStatusCode.NotFound));
    }

    [Fact]
    public async Task AdminDelete_ByAMemberOrSignedOut_IsRefused()
    {
        var url = $"/api/admin/users/{IdOf("ada@example.com")}";

        await ApiAssert.Failure(await _member.DeleteAsync(url), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await Client().DeleteAsync(url), HttpStatusCode.Unauthorized);

        Assert.True(Exists("ada@example.com"));
    }

    [Fact]
    public async Task GetUsers_CountsEveryonesBoards()
    {
        SeedBoard("bob@example.com");
        SeedBoard("bob@example.com");

        var users = await ApiAssert.Success(await _admin.GetAsync("/api/admin/users"));

        Assert.Equal([("ada@example.com", 0), ("bob@example.com", 2)],
            users.EnumerateArray().Select(u => (u.GetProperty("email").GetString(), u.GetProperty("boardCount").GetInt32())));
    }

    /* ---- Deleting your own account ---- */

    [Fact]
    public async Task DeleteOwn_RemovesTheAccountAndSignsOutEverywhere()
    {
        SeedBoard("ada@example.com");
        SeedBoard("bob@example.com");
        var otherDevice = await SignIn("bob@example.com");

        await ApiAssert.Success(await DeleteOwn(_member));

        Assert.False(Exists("bob@example.com"));
        Assert.Equal((1, 1, 1, 1, 1), Counts());
        await ApiAssert.Failure(await _member.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
        await ApiAssert.Failure(await otherDevice.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
        await ApiAssert.Success(await _admin.GetAsync("/api/auth/me"));
    }

    [Theory]
    [InlineData("wrong")]
    [InlineData(Password + " ")]
    public async Task DeleteOwn_WrongPassword_Returns400AndDeletesNothing(string password)
    {
        SeedBoard("bob@example.com");

        Assert.Equal("Password is incorrect.",
            await ApiAssert.Failure(await DeleteOwn(_member, password), HttpStatusCode.BadRequest));

        Assert.True(Exists("bob@example.com"));
        Assert.Equal((1, 1, 1, 1, 1), Counts());
        await ApiAssert.Success(await _member.GetAsync("/api/auth/me"));
    }

    [Fact]
    public async Task DeleteOwn_MissingPassword_Returns400()
    {
        var (message, _) = await ApiAssert.ValidationFailure(
            await _member.PostAsJsonAsync("/api/auth/delete-account", new { }));

        Assert.Equal("Password is required.", message);
    }

    [Fact]
    public async Task DeleteOwn_OnlyAdmin_Returns409AndStaysSignedIn()
    {
        Assert.StartsWith("You're the only admin.",
            await ApiAssert.Failure(await DeleteOwn(_admin), HttpStatusCode.Conflict));

        Assert.True(Exists("ada@example.com"));
        await ApiAssert.Success(await _admin.GetAsync("/api/admin/users"));
    }

    [Fact]
    public async Task DeleteOwn_AdminWithAnotherAdmin_Succeeds()
    {
        _api.Db.MakeAdmin(IdOf("bob@example.com"));

        await ApiAssert.Success(await DeleteOwn(_admin));

        Assert.False(Exists("ada@example.com"));
        await ApiAssert.Success(await _member.GetAsync("/api/admin/users"));
    }

    [Fact]
    public async Task DeleteOwn_SignedOut_Returns401()
    {
        await ApiAssert.Failure(await DeleteOwn(Client()), HttpStatusCode.Unauthorized);
    }
}
