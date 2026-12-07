using System.Net;
using System.Net.Http.Json;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * /api/admin: the time-tracking limits and the Admin role. Only admins get in;
 * the role is read from the database per request, so grants and revokes take
 * effect immediately.
 */
public class AdminControllerTests : IDisposable
{
    private static readonly DateTime Start = new(2026, 1, 1, 9, 0, 0, DateTimeKind.Utc);

    private readonly ApiFactory _api = new(maxEntriesPerCard: 5, maxRunningTimers: 2);
    private readonly string _adminId;
    private readonly HttpClient _admin;
    private readonly string _memberId;
    private readonly HttpClient _member;

    public AdminControllerTests()
    {
        _adminId = _api.Db.AddAdmin("admin@example.com").Id;
        _admin = _api.CreateClientAs(_adminId);
        _memberId = _api.Db.AddUser("member@example.com").Id;
        _member = _api.CreateClientAs(_memberId);
    }

    public void Dispose()
    {
        _admin.Dispose();
        _member.Dispose();
        _api.Dispose();
    }

    private static Task<HttpResponseMessage> PutLimits(HttpClient client, int maxEntriesPerCard, int maxRunningTimers) =>
        client.PutAsJsonAsync("/api/admin/settings/time-tracking", new { maxEntriesPerCard, maxRunningTimers });

    private static Task<HttpResponseMessage> PutAdmin(HttpClient client, string userId, bool isAdmin) =>
        client.PutAsJsonAsync($"/api/admin/users/{userId}/admin", new { isAdmin });

    /* ---- Access ---- */

    [Fact]
    public async Task Member_GetsForbiddenEnvelopeOnEveryRoute()
    {
        Assert.Equal("You don't have access to this.",
            await ApiAssert.Failure(await _member.GetAsync("/api/admin/users"), HttpStatusCode.Forbidden));
        await ApiAssert.Failure(await PutLimits(_member, 9, 9), HttpStatusCode.Forbidden);
        await ApiAssert.Failure(await PutAdmin(_member, _memberId, true), HttpStatusCode.Forbidden);

        var settings = await ApiAssert.Success(await _member.GetAsync("/api/timelogs/settings"));
        Assert.Equal(5, settings.GetProperty("maxEntriesPerCard").GetInt32());
        Assert.Equal(["admin@example.com"], AdminEmails());
    }

    [Fact]
    public async Task SignedOut_Gets401()
    {
        using var anonymous = _api.CreateClient();

        await ApiAssert.Failure(await anonymous.GetAsync("/api/admin/users"), HttpStatusCode.Unauthorized);
    }

    /* ---- Time-tracking limits ---- */

    [Fact]
    public async Task PutLimits_SavesForEveryone()
    {
        var saved = await ApiAssert.Success(await PutLimits(_admin, 8, 3));

        Assert.Equal(8, saved.GetProperty("maxEntriesPerCard").GetInt32());
        Assert.Equal(3, saved.GetProperty("maxRunningTimers").GetInt32());

        var seenByMember = await ApiAssert.Success(await _member.GetAsync("/api/timelogs/settings"));
        Assert.Equal(8, seenByMember.GetProperty("maxEntriesPerCard").GetInt32());
        Assert.Equal(3, seenByMember.GetProperty("maxRunningTimers").GetInt32());
    }

    [Fact]
    public async Task PutLimits_NewLimitIsEnforced()
    {
        var board = _api.Db.AddBoard("Member board", _memberId);
        var list = _api.Db.AddList(board.Id);
        var card = _api.Db.AddCard(list.Id);
        _api.Db.AddTimeLog(card.Id, Start, Start.AddHours(1));

        await ApiAssert.Success(await PutLimits(_admin, 1, 2));

        var message = await ApiAssert.Failure(
            await _member.PostAsJsonAsync("/api/timelogs/start", new { cardId = card.Id }), HttpStatusCode.Conflict);
        Assert.Equal("Time log limit reached (1 per card). Delete an entry to log more.", message);
    }

    [Theory]
    [InlineData(0, 2, "Entries per card must be between 1 and 100.")]
    [InlineData(101, 2, "Entries per card must be between 1 and 100.")]
    [InlineData(5, 0, "Running timers must be between 1 and 20.")]
    [InlineData(5, 21, "Running timers must be between 1 and 20.")]
    public async Task PutLimits_OutOfRange_Returns400AndSavesNothing(int entries, int running, string expected)
    {
        var (message, _) = await ApiAssert.ValidationFailure(await PutLimits(_admin, entries, running));

        Assert.Equal(expected, message);
        using var context = _api.Db.NewContext();
        Assert.Empty(context.TimeTrackingSettings);
    }

    [Fact]
    public async Task PutLimits_AtTheBounds_Succeeds()
    {
        await ApiAssert.Success(await PutLimits(_admin, 1, 1));
        await ApiAssert.Success(await PutLimits(_admin, 100, 20));

        using var context = _api.Db.NewContext();
        var row = Assert.Single(context.TimeTrackingSettings);
        Assert.Equal((100, 20), (row.MaxEntriesPerCard, row.MaxRunningTimers));
    }

    /* ---- Users and the Admin role ---- */

    [Fact]
    public async Task GetUsers_ListsEveryAccountByEmailWithAdminFlag()
    {
        _api.Db.AddUser("carol@example.com");

        var users = await ApiAssert.Success(await _admin.GetAsync("/api/admin/users"));

        Assert.Equal(
            [("admin@example.com", true), ("carol@example.com", false), ("member@example.com", false)],
            users.EnumerateArray().Select(u => (u.GetProperty("email").GetString(), u.GetProperty("isAdmin").GetBoolean())));
        Assert.Equal(_memberId, users[2].GetProperty("id").GetString());
    }

    [Fact]
    public async Task Grant_TakesEffectOnTheNextRequest()
    {
        var data = await ApiAssert.Success(await PutAdmin(_admin, _memberId, true));

        Assert.True(data.GetProperty("isAdmin").GetBoolean());
        await ApiAssert.Success(await _member.GetAsync("/api/admin/users"));
        var me = await ApiAssert.Success(await _member.GetAsync("/api/auth/me"));
        Assert.True(me.GetProperty("isAdmin").GetBoolean());
    }

    [Fact]
    public async Task Grant_AlreadyAdmin_IsANoOp()
    {
        await ApiAssert.Success(await PutAdmin(_admin, _adminId, true));

        Assert.Equal(["admin@example.com"], AdminEmails());
    }

    [Fact]
    public async Task Revoke_WithAnotherAdmin_TakesEffectOnTheNextRequest()
    {
        _api.Db.MakeAdmin(_memberId);

        var data = await ApiAssert.Success(await PutAdmin(_admin, _memberId, false));

        Assert.False(data.GetProperty("isAdmin").GetBoolean());
        await ApiAssert.Failure(await _member.GetAsync("/api/admin/users"), HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Revoke_Self_WithAnotherAdmin_Succeeds()
    {
        _api.Db.MakeAdmin(_memberId);

        await ApiAssert.Success(await PutAdmin(_admin, _adminId, false));

        Assert.Equal(["member@example.com"], AdminEmails());
        await ApiAssert.Failure(await _admin.GetAsync("/api/admin/users"), HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Revoke_LastAdmin_Returns409AndKeepsTheRole()
    {
        var message = await ApiAssert.Failure(await PutAdmin(_admin, _adminId, false), HttpStatusCode.Conflict);

        Assert.Equal("There must be at least one admin.", message);
        Assert.Equal(["admin@example.com"], AdminEmails());
    }

    [Fact]
    public async Task Revoke_NotAdmin_IsANoOp()
    {
        await ApiAssert.Success(await PutAdmin(_admin, _memberId, false));

        Assert.Equal(["admin@example.com"], AdminEmails());
    }

    [Fact]
    public async Task SetAdmin_UnknownUser_Returns404()
    {
        var message = await ApiAssert.Failure(await PutAdmin(_admin, "no-such-user", true), HttpStatusCode.NotFound);

        Assert.Equal("User not found.", message);
    }

    [Fact]
    public async Task SetAdmin_MissingFlag_Returns400()
    {
        var response = await _admin.PutAsJsonAsync($"/api/admin/users/{_memberId}/admin", new { });

        var (message, _) = await ApiAssert.ValidationFailure(response);
        Assert.Equal("isAdmin is required.", message);
    }

    private List<string?> AdminEmails()
    {
        using var context = _api.Db.NewContext();
        return context.Users
            .Where(u => context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == Models.Roles.AdminRoleId))
            .OrderBy(u => u.Email)
            .Select(u => u.Email)
            .ToList();
    }
}
