using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * The real Identity cookie flow: these clients send no test header, so they
 * are signed out until /api/auth signs them in, and the cookie it sets is what
 * authenticates later requests (the test client keeps cookies).
 */
public class AuthControllerTests : IDisposable
{
    private const string Password = "correct horse battery";

    private readonly ApiFactory _api = new();
    private readonly HttpClient _client;

    public AuthControllerTests() => _client = _api.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _api.Dispose();
    }

    private Task<HttpResponseMessage> Register(HttpClient client, string email, string password = Password) =>
        client.PostAsJsonAsync("/api/auth/register", new { email, password });

    private Task<HttpResponseMessage> Login(HttpClient client, string email, string password = Password) =>
        client.PostAsJsonAsync("/api/auth/login", new { email, password });

    /* ---- Signed out ---- */

    [Fact]
    public async Task SignedOut_Me_Returns401Envelope()
    {
        var message = await ApiAssert.Failure(await _client.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);

        Assert.Equal("Sign in to continue.", message);
    }

    [Theory]
    [InlineData("/api/boards")]
    [InlineData("/api/lists")]
    [InlineData("/api/cards")]
    [InlineData("/api/timelogs")]
    [InlineData("/api/timelogs/running")]
    [InlineData("/api/timelogs/settings")]
    public async Task SignedOut_ApiRoutes_Return401Envelope(string path)
    {
        var message = await ApiAssert.Failure(await _client.GetAsync(path), HttpStatusCode.Unauthorized);

        Assert.Equal("Sign in to continue.", message);
    }

    [Fact]
    public async Task SignedOut_Write_Returns401AndChangesNothing()
    {
        var response = await _client.PostAsJsonAsync("/api/boards", new { name = "Sneaky" });

        await ApiAssert.Failure(response, HttpStatusCode.Unauthorized);
        using var context = _api.Db.NewContext();
        Assert.Empty(context.Boards);
    }

    [Fact]
    public async Task HealthCheck_NeedsNoSignIn()
    {
        var response = await _client.GetAsync("/");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    /* ---- Register ---- */

    [Fact]
    public async Task Register_CreatesAccountAndSignsIn()
    {
        var response = await Register(_client, "  ada@example.com ");

        var data = await ApiAssert.Success(response, HttpStatusCode.Created);
        Assert.Equal("ada@example.com", data.GetProperty("email").GetString());

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("nobacklog.auth=", cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);

        var me = await ApiAssert.Success(await _client.GetAsync("/api/auth/me"));
        Assert.Equal("ada@example.com", me.GetProperty("email").GetString());
    }

    [Fact]
    public async Task Register_StoresAHashNotThePassword()
    {
        await Register(_client, "ada@example.com");

        using var context = _api.Db.NewContext();
        var user = context.Users.Single();
        Assert.NotNull(user.PasswordHash);
        Assert.DoesNotContain(Password, user.PasswordHash);
    }

    [Fact]
    public async Task Register_TakenEmail_Returns409()
    {
        await Register(_client, "ada@example.com");
        using var other = _api.CreateClient();

        var message = await ApiAssert.Failure(await Register(other, "ADA@example.com"), HttpStatusCode.Conflict);

        Assert.Equal("An account with this email already exists.", message);
    }

    [Fact]
    public async Task Register_ShortPassword_Returns400WithIdentityMessage()
    {
        var message = await ApiAssert.Failure(await Register(_client, "ada@example.com", "short"), HttpStatusCode.BadRequest);

        Assert.Contains("at least 8 characters", message);
        using var context = _api.Db.NewContext();
        Assert.Empty(context.Users);
    }

    [Fact]
    public async Task Register_InvalidEmail_Returns400Envelope()
    {
        var (message, errors) = await ApiAssert.ValidationFailure(await Register(_client, "not-an-email"));

        Assert.Equal("Enter a valid email address.", message);
        Assert.True(errors.TryGetProperty("Email", out _));
    }

    [Fact]
    public async Task Register_FirstAccount_ClaimsOwnerlessBoards()
    {
        using (var context = _api.Db.NewContext())
        {
            context.Boards.Add(new Models.Board { Name = "From before accounts" });
            context.SaveChanges();
        }

        await Register(_client, "ada@example.com");

        var boards = await ApiAssert.Success(await _client.GetAsync("/api/boards"));
        Assert.Equal("From before accounts", Assert.Single(boards.EnumerateArray()).GetProperty("name").GetString());
    }

    [Fact]
    public async Task Register_LaterAccount_DoesNotClaimOwnerlessBoards()
    {
        _api.Db.AddUser("first@example.com");
        using (var context = _api.Db.NewContext())
        {
            context.Boards.Add(new Models.Board { Name = "Orphan" });
            context.SaveChanges();
        }

        await Register(_client, "second@example.com");

        var boards = await ApiAssert.Success(await _client.GetAsync("/api/boards"));
        Assert.Empty(boards.EnumerateArray());
        using var check = _api.Db.NewContext();
        Assert.Null(check.Boards.Single().OwnerId);
    }

    /* ---- The first admin ---- */

    [Fact]
    public async Task Register_FirstAccount_BecomesAdmin()
    {
        var data = await ApiAssert.Success(await Register(_client, "ada@example.com"), HttpStatusCode.Created);

        Assert.True(data.GetProperty("isAdmin").GetBoolean());
        var me = await ApiAssert.Success(await _client.GetAsync("/api/auth/me"));
        Assert.True(me.GetProperty("isAdmin").GetBoolean());
    }

    [Fact]
    public async Task Register_LaterAccount_IsNotAdmin()
    {
        await Register(_client, "ada@example.com");
        using var other = _api.CreateClient();

        var data = await ApiAssert.Success(await Register(other, "bob@example.com"), HttpStatusCode.Created);

        Assert.False(data.GetProperty("isAdmin").GetBoolean());
        await ApiAssert.Failure(await other.GetAsync("/api/admin/users"), HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Register_WhenAccountsExistButNoAdmin_BecomesAdmin()
    {
        _api.Db.AddUser("before-roles@example.com");

        var data = await ApiAssert.Success(await Register(_client, "ada@example.com"), HttpStatusCode.Created);

        Assert.True(data.GetProperty("isAdmin").GetBoolean());
    }

    [Fact]
    public async Task Login_ReportsAdminFlag()
    {
        await Register(_client, "ada@example.com");
        using var browser = _api.CreateClient();

        var data = await ApiAssert.Success(await Login(browser, "ada@example.com"));

        Assert.True(data.GetProperty("isAdmin").GetBoolean());
    }

    /* ---- Login and logout ---- */

    [Fact]
    public async Task Login_CorrectPassword_SignsIn()
    {
        await Register(_client, "ada@example.com");
        using var browser = _api.CreateClient();

        var data = await ApiAssert.Success(await Login(browser, "Ada@Example.com"));

        Assert.Equal("ada@example.com", data.GetProperty("email").GetString());
        await ApiAssert.Success(await browser.GetAsync("/api/boards"));
    }

    [Fact]
    public async Task Login_PasswordIsNotTrimmed()
    {
        await Register(_client, "ada@example.com", "  spaced password  ");
        using var browser = _api.CreateClient();

        await ApiAssert.Failure(await Login(browser, "ada@example.com", "spaced password"), HttpStatusCode.Unauthorized);
        await ApiAssert.Success(await Login(browser, "ada@example.com", "  spaced password  "));
    }

    [Fact]
    public async Task Login_WrongPassword_Returns401()
    {
        await Register(_client, "ada@example.com");
        using var browser = _api.CreateClient();

        var message = await ApiAssert.Failure(await Login(browser, "ada@example.com", "wrong password"), HttpStatusCode.Unauthorized);

        Assert.Equal("Email or password is incorrect.", message);
        await ApiAssert.Failure(await browser.GetAsync("/api/boards"), HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Login_UnknownEmail_Returns401WithSameMessage()
    {
        var message = await ApiAssert.Failure(await Login(_client, "nobody@example.com"), HttpStatusCode.Unauthorized);

        Assert.Equal("Email or password is incorrect.", message);
    }

    [Fact]
    public async Task Login_FiveWrongPasswords_LocksTheAccount()
    {
        await Register(_client, "ada@example.com");
        using var browser = _api.CreateClient();

        for (var i = 0; i < 5; i++)
            await Login(browser, "ada@example.com", "wrong password");

        var message = await ApiAssert.Failure(await Login(browser, "ada@example.com"), HttpStatusCode.Unauthorized);
        Assert.Equal("Too many failed attempts. Try again in a few minutes.", message);
    }

    [Fact]
    public async Task Logout_EndsTheSession()
    {
        await Register(_client, "ada@example.com");

        await ApiAssert.Success(await _client.PostAsync("/api/auth/logout", null));

        await ApiAssert.Failure(await _client.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Logout_SignedOut_StillSucceeds()
    {
        await ApiAssert.Success(await _client.PostAsync("/api/auth/logout", null));
    }

    /* ---- Ownership through a real sign-in ---- */

    [Fact]
    public async Task CreatedBoard_BelongsToTheSignedInUser()
    {
        await Register(_client, "ada@example.com");

        var created = await ApiAssert.Success(
            await _client.PostAsJsonAsync("/api/boards", new { name = "Mine", ownerId = "someone-else" }),
            HttpStatusCode.Created);

        Assert.False(created.TryGetProperty("ownerId", out _));
        using var context = _api.Db.NewContext();
        var user = await context.Users.SingleAsync();
        Assert.Equal(user.Id, context.Boards.Single().OwnerId);
    }
}
