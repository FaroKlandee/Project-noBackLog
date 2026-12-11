using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * The settings a deployment relies on (deploy/compose.yaml): the readiness
 * route, and data protection keys kept in a configured folder so sign-ins
 * survive a container restart.
 */
public class HostingTests : IDisposable
{
    private readonly string _keysDirectory = Path.Combine(Path.GetTempPath(), "nobacklog-keys-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_keysDirectory))
            Directory.Delete(_keysDirectory, recursive: true);
    }

    [Fact]
    public async Task Health_WithTheDatabaseUp_Returns200SignedOut()
    {
        using var api = new ApiFactory();
        using var client = api.CreateClient();

        var response = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("healthy", body.GetProperty("status").GetString());
    }

    [Fact]
    public async Task KeysDirectory_KeepsSignInsValidAcrossARestart()
    {
        var settings = new Dictionary<string, string?> { ["DataProtection:KeysDirectory"] = _keysDirectory };
        string cookie;

        using (var first = new ApiFactory(settings: settings))
        using (var client = first.CreateClient())
        {
            var registered = await client.PostAsJsonAsync("/api/auth/register",
                new { email = "ada@example.com", password = "correct horse battery" });
            Assert.Equal(HttpStatusCode.Created, registered.StatusCode);
            cookie = registered.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

            Assert.NotEmpty(Directory.GetFiles(_keysDirectory, "key-*.xml"));

            /* A second API process, same database and same keys folder: the cookie still works. */
            using var second = new ApiFactory(settings: settings);
            first.Db.Connection.BackupDatabase(second.Db.Connection);
            using var restarted = second.CreateClient();
            restarted.DefaultRequestHeaders.Add("Cookie", cookie);

            var me = await restarted.GetAsync("/api/auth/me");

            Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        }
    }

    [Fact]
    public async Task WithoutKeysDirectory_AnotherProcessRejectsTheCookie()
    {
        string cookie;
        using var first = new ApiFactory();
        using (var client = first.CreateClient())
        {
            var registered = await client.PostAsJsonAsync("/api/auth/register",
                new { email = "ada@example.com", password = "correct horse battery" });
            cookie = registered.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        }

        using var second = new ApiFactory(settings: new Dictionary<string, string?>
        {
            ["DataProtection:KeysDirectory"] = _keysDirectory,
        });
        first.Db.Connection.BackupDatabase(second.Db.Connection);
        using var restarted = second.CreateClient();
        restarted.DefaultRequestHeaders.Add("Cookie", cookie);

        var me = await restarted.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }
}
