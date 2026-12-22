using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using NoBacklog.Api.Data;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Tests.Infrastructure;

/*
 * The real API (Program.cs: routing, [ApiController] validation, JSON options,
 * controllers, services) hosted in memory, with Postgres swapped for the
 * per-test SQLite database in Db. One factory per test, like TestDb.
 *
 * Both DbContextOptions<AppDbContext> and IDbContextOptionsConfiguration<AppDbContext>
 * are removed before re-registering: since EF Core 8, AddDbContext keeps the
 * original UseNpgsql call as a separate configuration, so removing only the
 * options would leave two providers registered.
 *
 * The "Testing" environment keeps the gitignored appsettings.Development.json
 * out of the picture. Time-tracking limits default to TimeTrackingOptions'
 * values unless overridden through the constructor.
 *
 * Sign-in: CreateOwnerClient() / CreateClientAs(userId) send TestAuthHandler's
 * header and act as that user; CreateClient() sends nothing, so it is signed
 * out until it signs in through /api/auth like the browser does (it keeps
 * cookies between requests).
 */
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly Dictionary<string, string?> _settings = new();

    public TestDb Db { get; } = new();

    /* Every email the API sent during the test (none leave the process). */
    public FakeEmailService Emails { get; } = new();

    public ApiFactory(int? maxEntriesPerCard = null, int? maxRunningTimers = null,
        IReadOnlyDictionary<string, string?>? settings = null)
    {
        foreach (var (key, value) in settings ?? new Dictionary<string, string?>())
            _settings[key] = value;
        if (maxEntriesPerCard is { } entries)
            _settings["TimeTracking:MaxEntriesPerCard"] = entries.ToString();
        if (maxRunningTimers is { } running)
            _settings["TimeTracking:MaxRunningTimers"] = running.ToString();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");

        builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(_settings));

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(options => options.UseSqlite(Db.Connection));

            services.RemoveAll<IEmailService>();
            services.AddSingleton<IEmailService>(Emails);

            services.AddAuthentication()
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { })
                .AddPolicyScheme("TestOrCookie", null, options =>
                    options.ForwardDefaultSelector = context =>
                        context.Request.Headers.ContainsKey(TestAuthHandler.UserHeader)
                            ? TestAuthHandler.SchemeName
                            : IdentityConstants.ApplicationScheme);

            /* Authenticate through the selector; challenges still go to the cookie handler's 401. */
            services.Configure<AuthenticationOptions>(options => options.DefaultAuthenticateScheme = "TestOrCookie");
        });
    }

    /* A client signed in as Db.DefaultOwnerId, the owner of everything AddBoard seeds by default. */
    public HttpClient CreateOwnerClient() => CreateClientAs(Db.DefaultOwnerId);

    public HttpClient CreateClientAs(string userId)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, userId);
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) Db.Dispose();
    }
}
