using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * The sign-up policy end to end: an admin sets the mode and makes invites
 * (/api/admin), and POST /api/auth/register obeys them. Registering clients
 * are signed out, like the browser on the create-account page.
 */
public class SignUpPolicyTests : IDisposable
{
    private const string Password = "correct horse battery";

    private readonly ApiFactory _api = new();
    private readonly HttpClient _anonymous;
    private HttpClient? _admin;
    private HttpClient? _member;

    public SignUpPolicyTests() => _anonymous = _api.CreateClient();

    public void Dispose()
    {
        _anonymous.Dispose();
        _admin?.Dispose();
        _member?.Dispose();
        _api.Dispose();
    }

    /* Seeds an admin (so the database isn't empty) and returns a client signed in as them. */
    private HttpClient Admin() => _admin ??= _api.CreateClientAs(_api.Db.AddAdmin("admin@example.com").Id);

    private HttpClient Member() => _member ??= _api.CreateClientAs(_api.Db.AddUser("member@example.com").Id);

    private Task<HttpResponseMessage> Register(string email, string? invite = null) =>
        _anonymous.PostAsJsonAsync("/api/auth/register", new { email, password = Password, invite });

    private async Task SetMode(string mode) =>
        await ApiAssert.Success(await Admin().PutAsJsonAsync("/api/admin/settings/sign-up", new { mode }));

    private async Task<string> CreateInvite(string email)
    {
        var data = await ApiAssert.Success(
            await Admin().PostAsJsonAsync("/api/admin/invites", new { email }), HttpStatusCode.Created);
        return data.GetProperty("token").GetString()!;
    }

    private bool AccountExists(string email)
    {
        using var context = _api.Db.NewContext();
        return context.Users.Any(u => u.NormalizedEmail == email.ToUpperInvariant());
    }

    /* ---- Register ---- */

    [Fact]
    public async Task NoSavedMode_SignUpIsOpen()
    {
        Admin();

        await ApiAssert.Success(await Register("new@example.com"), HttpStatusCode.Created);
    }

    [Fact]
    public async Task FirstAccount_IsAllowedEvenWhenClosed()
    {
        using (var context = _api.Db.NewContext())
        {
            context.SignUpSettings.Add(new SignUpSettings { Mode = SignUpMode.Closed });
            context.SaveChanges();
        }

        var data = await ApiAssert.Success(await Register("first@example.com"), HttpStatusCode.Created);

        Assert.True(data.GetProperty("isAdmin").GetBoolean());
    }

    [Fact]
    public async Task Closed_RefusesAndCreatesNothing()
    {
        await SetMode("Closed");

        var message = await ApiAssert.Failure(await Register("new@example.com"), HttpStatusCode.Forbidden);

        Assert.Equal(SignUpService.ClosedMessage, message);
        Assert.False(AccountExists("new@example.com"));
    }

    [Fact]
    public async Task Closed_InviteDoesNotWorkEither()
    {
        var token = await CreateInvite("new@example.com");
        await SetMode("Closed");

        await ApiAssert.Failure(await Register("new@example.com", token), HttpStatusCode.Forbidden);
        Assert.False(AccountExists("new@example.com"));
    }

    [Fact]
    public async Task InviteOnly_WithoutInvite_Refuses()
    {
        await SetMode("InviteOnly");

        var message = await ApiAssert.Failure(await Register("new@example.com"), HttpStatusCode.Forbidden);

        Assert.Equal(SignUpService.InviteRequiredMessage, message);
        Assert.False(AccountExists("new@example.com"));
    }

    [Fact]
    public async Task InviteOnly_WithInvite_RegistersOnceOnly()
    {
        await SetMode("InviteOnly");
        var token = await CreateInvite("new@example.com");

        var data = await ApiAssert.Success(await Register("NEW@example.com", token), HttpStatusCode.Created);
        Assert.False(data.GetProperty("isAdmin").GetBoolean());

        await _anonymous.PostAsync("/api/auth/logout", null);
        var message = await ApiAssert.Failure(await Register("other@example.com", token), HttpStatusCode.Forbidden);
        Assert.Equal(SignUpService.InvalidInviteMessage, message);

        var pending = await ApiAssert.Success(await Admin().GetAsync("/api/admin/invites"));
        Assert.Equal(0, pending.GetArrayLength());
    }

    [Fact]
    public async Task InviteOnly_InviteForAnotherEmail_Refuses()
    {
        await SetMode("InviteOnly");
        var token = await CreateInvite("invited@example.com");

        var message = await ApiAssert.Failure(await Register("someone@example.com", token), HttpStatusCode.Forbidden);

        Assert.Equal(SignUpService.WrongEmailMessage, message);
        Assert.False(AccountExists("someone@example.com"));
    }

    [Fact]
    public async Task InviteOnly_ExpiredInvite_Refuses()
    {
        await SetMode("InviteOnly");
        var token = await CreateInvite("new@example.com");
        using (var context = _api.Db.NewContext())
        {
            context.Invites.ExecuteUpdate(s => s.SetProperty(i => i.ExpiresAt, DateTime.UtcNow.AddMinutes(-1)));
        }

        var message = await ApiAssert.Failure(await Register("new@example.com", token), HttpStatusCode.Forbidden);

        Assert.Equal(SignUpService.InvalidInviteMessage, message);
    }

    [Fact]
    public async Task InviteOnly_MadeUpToken_Refuses()
    {
        await SetMode("InviteOnly");

        var message = await ApiAssert.Failure(await Register("new@example.com", "not-a-real-token"), HttpStatusCode.Forbidden);

        Assert.Equal(SignUpService.InvalidInviteMessage, message);
    }

    [Fact]
    public async Task Open_WithInvite_RegistersAndUsesTheInvite()
    {
        var token = await CreateInvite("new@example.com");

        await ApiAssert.Success(await Register("new@example.com", token), HttpStatusCode.Created);

        using var context = _api.Db.NewContext();
        Assert.NotNull(context.Invites.Single().UsedAt);
    }

    [Fact]
    public async Task ExistingAccounts_CanStillSignInWhenClosed()
    {
        await ApiAssert.Success(await Register("first@example.com"), HttpStatusCode.Created);
        await _anonymous.PostAsync("/api/auth/logout", null);
        using (var context = _api.Db.NewContext())
        {
            context.SignUpSettings.Add(new SignUpSettings { Mode = SignUpMode.Closed });
            context.SaveChanges();
        }

        await ApiAssert.Success(await _anonymous.PostAsJsonAsync("/api/auth/login",
            new { email = "first@example.com", password = Password }));
    }

    /* ---- GET /api/auth/sign-up ---- */

    [Fact]
    public async Task Status_NoAccountsYet_IsOpenWhateverIsSaved()
    {
        using (var context = _api.Db.NewContext())
        {
            context.SignUpSettings.Add(new SignUpSettings { Mode = SignUpMode.InviteOnly });
            context.SaveChanges();
        }

        var data = await ApiAssert.Success(await _anonymous.GetAsync("/api/auth/sign-up"));

        Assert.Equal("Open", data.GetProperty("mode").GetString());
    }

    [Fact]
    public async Task Status_ShowsModeAndTheInvitesEmail()
    {
        await SetMode("InviteOnly");
        var token = await CreateInvite("Invited@Example.com");

        var data = await ApiAssert.Success(await _anonymous.GetAsync($"/api/auth/sign-up?invite={token}"));

        Assert.Equal("InviteOnly", data.GetProperty("mode").GetString());
        Assert.Equal("Invited@Example.com", data.GetProperty("invite").GetProperty("email").GetString());
    }

    [Theory]
    [InlineData("InviteOnly", "bogus")]
    [InlineData("InviteOnly", null)]
    [InlineData("Closed", "valid")]
    public async Task Status_NoUsableInvite_InviteIsNull(string mode, string? invite)
    {
        var token = await CreateInvite("invited@example.com");
        await SetMode(mode);
        var query = invite switch { null => "", "valid" => $"?invite={token}", _ => $"?invite={invite}" };

        var data = await ApiAssert.Success(await _anonymous.GetAsync("/api/auth/sign-up" + query));

        Assert.Equal(mode, data.GetProperty("mode").GetString());
        Assert.Equal(System.Text.Json.JsonValueKind.Null, data.GetProperty("invite").ValueKind);
    }

    /* ---- Admin: mode ---- */

    [Fact]
    public async Task AdminMode_DefaultsToOpenAndSaves()
    {
        var before = await ApiAssert.Success(await Admin().GetAsync("/api/admin/settings/sign-up"));
        Assert.Equal("Open", before.GetProperty("mode").GetString());

        await SetMode("InviteOnly");

        var after = await ApiAssert.Success(await Admin().GetAsync("/api/admin/settings/sign-up"));
        Assert.Equal("InviteOnly", after.GetProperty("mode").GetString());
    }

    [Fact]
    public async Task AdminMode_UnknownValue_Returns400()
    {
        var response = await Admin().PutAsJsonAsync("/api/admin/settings/sign-up", new { mode = "Sometimes" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task AdminMode_Missing_Returns400()
    {
        var response = await Admin().PutAsJsonAsync("/api/admin/settings/sign-up", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Member_IsForbiddenFromSignUpRoutes()
    {
        Admin();
        var member = Member();

        await ApiAssert.Failure(await member.GetAsync("/api/admin/settings/sign-up"), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await member.PutAsJsonAsync("/api/admin/settings/sign-up", new { mode = "Closed" }), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await member.GetAsync("/api/admin/invites"), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await member.PostAsJsonAsync("/api/admin/invites", new { email = "x@example.com" }), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await member.DeleteAsync("/api/admin/invites/1"), HttpStatusCode.Forbidden);

        using var context = _api.Db.NewContext();
        Assert.Empty(context.SignUpSettings);
        Assert.Empty(context.Invites);
    }

    /* ---- Admin: invites ---- */

    [Fact]
    public async Task CreateInvite_ReturnsTokenOnceAndStoresOnlyItsHash()
    {
        var created = await ApiAssert.Success(
            await Admin().PostAsJsonAsync("/api/admin/invites", new { email = "new@example.com" }), HttpStatusCode.Created);
        var token = created.GetProperty("token").GetString()!;
        Assert.True(token.Length >= 40);

        var list = await ApiAssert.Success(await Admin().GetAsync("/api/admin/invites"));
        var listed = Assert.Single(list.EnumerateArray());
        Assert.Equal("new@example.com", listed.GetProperty("email").GetString());
        Assert.False(listed.TryGetProperty("token", out _));

        using var context = _api.Db.NewContext();
        var stored = context.Invites.Single();
        Assert.NotEqual(token, stored.TokenHash);
        Assert.Equal(64, stored.TokenHash.Length);
        Assert.InRange(stored.ExpiresAt - stored.CreatedAt, TimeSpan.FromDays(7) - TimeSpan.FromSeconds(1), TimeSpan.FromDays(7));
    }

    [Fact]
    public async Task CreateInvite_ForAnExistingAccount_Returns409()
    {
        Member();

        var message = await ApiAssert.Failure(
            await Admin().PostAsJsonAsync("/api/admin/invites", new { email = "MEMBER@example.com" }), HttpStatusCode.Conflict);

        Assert.Equal("An account with this email already exists.", message);
    }

    [Fact]
    public async Task CreateInvite_InvalidEmail_Returns400()
    {
        var response = await Admin().PostAsJsonAsync("/api/admin/invites", new { email = "not an email" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CreateInvite_AgainForTheSameEmail_ReplacesTheOldLink()
    {
        await SetMode("InviteOnly");
        var oldToken = await CreateInvite("new@example.com");
        var newToken = await CreateInvite("new@example.com");

        var list = await ApiAssert.Success(await Admin().GetAsync("/api/admin/invites"));
        Assert.Equal(1, list.GetArrayLength());

        await ApiAssert.Failure(await Register("new@example.com", oldToken), HttpStatusCode.Forbidden);
        await ApiAssert.Success(await Register("new@example.com", newToken), HttpStatusCode.Created);
    }

    [Fact]
    public async Task RevokeInvite_StopsTheLinkWorking()
    {
        await SetMode("InviteOnly");
        var token = await CreateInvite("new@example.com");
        var id = (await ApiAssert.Success(await Admin().GetAsync("/api/admin/invites")))[0].GetProperty("id").GetInt32();

        await ApiAssert.Success(await Admin().DeleteAsync($"/api/admin/invites/{id}"));

        await ApiAssert.Failure(await Register("new@example.com", token), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await Admin().DeleteAsync($"/api/admin/invites/{id}"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Invites_ListsOnlyPending()
    {
        await CreateInvite("used@example.com");
        await CreateInvite("expired@example.com");
        await CreateInvite("pending@example.com");
        using (var context = _api.Db.NewContext())
        {
            context.Invites.Where(i => i.Email == "used@example.com")
                .ExecuteUpdate(s => s.SetProperty(i => i.UsedAt, DateTime.UtcNow));
            context.Invites.Where(i => i.Email == "expired@example.com")
                .ExecuteUpdate(s => s.SetProperty(i => i.ExpiresAt, DateTime.UtcNow.AddMinutes(-1)));
        }

        var list = await ApiAssert.Success(await Admin().GetAsync("/api/admin/invites"));

        Assert.Equal(["pending@example.com"], list.EnumerateArray().Select(i => i.GetProperty("email").GetString()));
    }
}
