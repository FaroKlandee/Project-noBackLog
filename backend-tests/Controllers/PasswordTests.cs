using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NoBacklog.Api.Controllers;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * Changing a password, and resetting a forgotten one through the emailed
 * link. These use the real cookie flow (clients sign in through /api/auth),
 * because what matters is which sessions survive.
 */
public partial class PasswordTests : IDisposable
{
    private const string Email = "ada@example.com";
    private const string OldPassword = "correct horse battery";
    private const string NewPassword = "staple tuning fork";

    private readonly ApiFactory _api = new();
    private readonly List<HttpClient> _clients = [];

    public PasswordTests()
    {
        using var first = Client();
        first.PostAsJsonAsync("/api/auth/register", new { email = Email, password = OldPassword })
            .GetAwaiter().GetResult().EnsureSuccessStatusCode();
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

    private async Task<HttpClient> SignedIn(string password = OldPassword)
    {
        var client = Client();
        await ApiAssert.Success(await client.PostAsJsonAsync("/api/auth/login", new { email = Email, password }));
        return client;
    }

    private Task<HttpResponseMessage> Login(string password) =>
        Client().PostAsJsonAsync("/api/auth/login", new { email = Email, password });

    private static Task<HttpResponseMessage> ChangePassword(HttpClient client, string currentPassword, string newPassword) =>
        client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword, newPassword });

    private Task<HttpResponseMessage> Forgot(string email) =>
        Client().PostAsJsonAsync("/api/auth/forgot-password", new { email });

    private Task<HttpResponseMessage> Reset(string userId, string token, string newPassword = NewPassword) =>
        Client().PostAsJsonAsync("/api/auth/reset-password", new { userId, token, newPassword });

    /* Asserts a 200 with success: true and returns its message. */
    private static async Task<string> SuccessMessage(HttpResponseMessage response)
    {
        await ApiAssert.Success(await Clone(response));
        var body = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        return body.GetProperty("message").GetString()!;
    }

    private static async Task<HttpResponseMessage> Clone(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        return new HttpResponseMessage(response.StatusCode) { Content = new StringContent(text, System.Text.Encoding.UTF8, "application/json") };
    }

    [GeneratedRegex(@"http://frontend\.test/reset-password\?user=(?<user>[^&\s]+)&token=(?<token>\S+)")]
    private static partial Regex ResetLink();

    /* Asks for a reset email and returns the user ID and token from its link. */
    private async Task<(string UserId, string Token)> RequestResetLink()
    {
        await ApiAssert.Success(await Forgot(Email));
        var match = ResetLink().Match(_api.Emails.Sent.Last().Body);
        Assert.True(match.Success, "The email has a reset link.");
        return (Uri.UnescapeDataString(match.Groups["user"].Value), Uri.UnescapeDataString(match.Groups["token"].Value));
    }

    /* ---- Change password ---- */

    [Fact]
    public async Task Change_SetsTheNewPasswordAndKeepsThisSession()
    {
        var client = await SignedIn();

        await ApiAssert.Success(await ChangePassword(client, OldPassword, NewPassword));

        await ApiAssert.Success(await client.GetAsync("/api/auth/me"));
        await ApiAssert.Failure(await Login(OldPassword), HttpStatusCode.Unauthorized);
        await ApiAssert.Success(await Login(NewPassword));
    }

    [Fact]
    public async Task Change_SignsOutOtherSessions()
    {
        var here = await SignedIn();
        var elsewhere = await SignedIn();

        await ApiAssert.Success(await ChangePassword(here, OldPassword, NewPassword));

        await ApiAssert.Failure(await elsewhere.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Change_WrongCurrentPassword_Returns400AndKeepsTheOldOne()
    {
        var client = await SignedIn();

        var message = await ApiAssert.Failure(await ChangePassword(client, "not my password", NewPassword), HttpStatusCode.BadRequest);

        Assert.Equal("Current password is incorrect.", message);
        await ApiAssert.Success(await Login(OldPassword));
    }

    [Fact]
    public async Task Change_TooShort_Returns400WithIdentityMessage()
    {
        var client = await SignedIn();

        var message = await ApiAssert.Failure(await ChangePassword(client, OldPassword, "short"), HttpStatusCode.BadRequest);

        Assert.Contains("at least 8 characters", message);
    }

    [Fact]
    public async Task Change_SignedOut_Returns401()
    {
        await ApiAssert.Failure(await ChangePassword(Client(), OldPassword, NewPassword), HttpStatusCode.Unauthorized);
    }

    /* ---- Forgot password ---- */

    [Fact]
    public async Task Forgot_EmailsASingleLinkToTheAccount()
    {
        var message = await SuccessMessage(await Forgot("ADA@example.com"));

        Assert.Equal(AuthController.ForgotPasswordMessage, message);
        var email = Assert.Single(_api.Emails.Sent);
        Assert.Equal(Email, email.To);
        Assert.Equal("Reset your noBacklog password", email.Subject);
        Assert.Matches(ResetLink(), email.Body);
    }

    [Fact]
    public async Task Forgot_UnknownEmail_SameAnswerAndNoEmail()
    {
        var message = await SuccessMessage(await Forgot("nobody@example.com"));

        Assert.Equal(AuthController.ForgotPasswordMessage, message);
        Assert.Empty(_api.Emails.Sent);
    }

    [Fact]
    public async Task Forgot_SendFails_SameAnswer()
    {
        _api.Emails.Fail = true;

        var message = await SuccessMessage(await Forgot(Email));

        Assert.Equal(AuthController.ForgotPasswordMessage, message);
    }

    [Fact]
    public async Task Forgot_InvalidEmail_Returns400()
    {
        var response = await Forgot("not an email");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    /* ---- Reset password ---- */

    [Fact]
    public async Task Reset_SetsTheNewPassword()
    {
        var (userId, token) = await RequestResetLink();

        await ApiAssert.Success(await Reset(userId, token));

        await ApiAssert.Failure(await Login(OldPassword), HttpStatusCode.Unauthorized);
        await ApiAssert.Success(await Login(NewPassword));
    }

    [Fact]
    public async Task Reset_SignsOutEverySession()
    {
        var signedIn = await SignedIn();
        var (userId, token) = await RequestResetLink();

        await ApiAssert.Success(await Reset(userId, token));

        await ApiAssert.Failure(await signedIn.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Reset_LinkWorksOnlyOnce()
    {
        var (userId, token) = await RequestResetLink();
        await ApiAssert.Success(await Reset(userId, token));

        var message = await ApiAssert.Failure(await Reset(userId, token, "another passphrase"), HttpStatusCode.BadRequest);

        Assert.Equal(AuthController.InvalidResetLinkMessage, message);
        await ApiAssert.Success(await Login(NewPassword));
    }

    [Fact]
    public async Task Reset_AnEarlierLinkStopsWorkingAfterAReset()
    {
        var (userId, firstToken) = await RequestResetLink();
        var (_, secondToken) = await RequestResetLink();

        await ApiAssert.Success(await Reset(userId, secondToken));

        await ApiAssert.Failure(await Reset(userId, firstToken, "another passphrase"), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Reset_MadeUpTokenOrUser_Returns400()
    {
        var (userId, _) = await RequestResetLink();

        Assert.Equal(AuthController.InvalidResetLinkMessage,
            await ApiAssert.Failure(await Reset(userId, "made-up"), HttpStatusCode.BadRequest));
        Assert.Equal(AuthController.InvalidResetLinkMessage,
            await ApiAssert.Failure(await Reset("no-such-user", "made-up"), HttpStatusCode.BadRequest));
        await ApiAssert.Success(await Login(OldPassword));
    }

    [Fact]
    public async Task Reset_TooShort_Returns400AndTheLinkStillWorks()
    {
        var (userId, token) = await RequestResetLink();

        var message = await ApiAssert.Failure(await Reset(userId, token, "short"), HttpStatusCode.BadRequest);
        Assert.Contains("at least 8 characters", message);

        await ApiAssert.Success(await Reset(userId, token));
    }

    [Fact]
    public async Task Reset_LiftsALockout()
    {
        for (var i = 0; i < 5; i++)
            await Login("wrong password");
        Assert.Equal("Too many failed attempts. Try again in a few minutes.",
            await ApiAssert.Failure(await Login(OldPassword), HttpStatusCode.Unauthorized));
        var (userId, token) = await RequestResetLink();

        await ApiAssert.Success(await Reset(userId, token));

        await ApiAssert.Success(await Login(NewPassword));
    }

    [Fact]
    public async Task Reset_LinkExpiresAfterAnHour()
    {
        using var scope = _api.Services.CreateScope();
        var options = scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<DataProtectionTokenProviderOptions>>();

        Assert.Equal(TimeSpan.FromHours(1), options.Value.TokenLifespan);
    }
}
