using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Authorization;
using NoBacklog.Api.Data;
using NoBacklog.Api.Json;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using NoBacklog.Api.Services.Interfaces;

var builder = WebApplication.CreateBuilder(args);

// Controllers
builder.Services.AddControllers()
.AddJsonOptions(options =>
	{
		options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
		// Trims whitespace off every inbound string before model validation runs.
		options.JsonSerializerOptions.Converters.Add(new TrimmingStringConverter());
		// An Include()d parent gets the child back through EF's relationship fixup
		// (Card.List.Cards → Card…); write that back-reference as null instead of throwing.
		options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
	})
.ConfigureApiBehaviorOptions(options =>
	{
		// Model-validation 400s use the same { success, message } envelope as the controllers.
		options.InvalidModelStateResponseFactory = ValidationErrorEnvelope.Create;
	});

// PostgreSQL + EF Core
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// The signed-in user, which AppDbContext uses to scope every query to that user's boards.
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();

// Accounts: ASP.NET Identity users stored in Postgres, signed in with a cookie (see AuthController).
builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme)
    .AddIdentityCookies();

builder.Services.AddIdentityCore<IdentityUser>(options =>
    {
        options.User.RequireUniqueEmail = true;

        /*
         * Length over character classes, as current NIST guidance recommends:
         * a long passphrase is accepted without a forced digit or symbol.
         */
        options.Password.RequiredLength = 8;
        options.Password.RequireDigit = false;
        options.Password.RequireLowercase = false;
        options.Password.RequireUppercase = false;
        options.Password.RequireNonAlphanumeric = false;

        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    })
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<AppDbContext>()
    .AddSignInManager()
    .AddDefaultTokenProviders();

/*
 * Password reset links (AuthController) last an hour. They carry the user's
 * security stamp, which a reset changes, so each link also works only once.
 */
builder.Services.Configure<DataProtectionTokenProviderOptions>(options =>
    options.TokenLifespan = TimeSpan.FromHours(1));

/*
 * Check every cookie's security stamp on every request (the default is every
 * 30 minutes), so changing or resetting a password signs out the account's
 * other sessions at once. One user lookup per request; the Admin policy
 * already reads the database per request too.
 */
builder.Services.Configure<SecurityStampValidatorOptions>(options =>
    options.ValidationInterval = TimeSpan.Zero);

builder.Services.ConfigureApplicationCookie(options =>
{
    options.Cookie.Name = "nobacklog.auth";
    options.Cookie.HttpOnly = true;
    /*
     * Lax: sent on the SPA's own requests (localhost:5173 and :5000 are the
     * same site; the port doesn't count), but not on cross-site POSTs, which is
     * the CSRF protection. Secure follows the request, so plain-http local
     * development works; a deployment behind https gets a Secure cookie.
     */
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
    options.ExpireTimeSpan = TimeSpan.FromDays(14);
    options.SlidingExpiration = true;

    /*
     * The cookie handler's default is a 302 to a server-side login page, which
     * an API has none of: answer 401/403 in the usual envelope instead.
     */
    options.Events.OnRedirectToLogin = context =>
        WriteAuthFailure(context, StatusCodes.Status401Unauthorized, "Sign in to continue.");
    options.Events.OnRedirectToAccessDenied = context =>
        WriteAuthFailure(context, StatusCodes.Status403Forbidden, "You don't have access to this.");
});

/*
 * Every endpoint needs a signed-in user unless it says [AllowAnonymous].
 * The "Admin" policy (AdminController) also needs the Admin role, read from
 * the database on each request (AdminRequirementHandler); a signed-out
 * request still gets the 401, a signed-in non-admin the 403.
 */
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();

    options.AddPolicy(AdminRequirement.PolicyName, policy => policy
        .RequireAuthenticatedUser()
        .AddRequirements(new AdminRequirement()));
});
builder.Services.AddScoped<IAuthorizationHandler, AdminRequirementHandler>();

/*
 * Time tracking limits: an admin's saved values (TimeTrackingSettingsService),
 * falling back to these config defaults (TimeTrackingOptions; override via the
 * "TimeTracking" config section) until an admin saves.
 */
builder.Services.Configure<TimeTrackingOptions>(
    builder.Configuration.GetSection(TimeTrackingOptions.SectionName));
builder.Services.AddScoped<ITimeTrackingSettingsService, TimeTrackingSettingsService>();

/* Sign-up policy: open, invite-only or closed, and the invites (SignUpService). */
builder.Services.AddScoped<ISignUpService, SignUpService>();

/* Deleting accounts, by an admin or by their owner (AccountService). */
builder.Services.AddScoped<IAccountService, AccountService>();

/* Outgoing email: .eml files in a local folder until Email:Smtp:Host is set (EmailService). */
builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection(EmailOptions.SectionName));
builder.Services.AddSingleton<IEmailService, EmailService>();

// Dependency Injection - Services
builder.Services.AddScoped<IBoardService, BoardService>();
builder.Services.AddScoped<IListService, ListService>();
builder.Services.AddScoped<ICardService, CardService>();
builder.Services.AddScoped<ITimeLogService, TimeLogService>();
builder.Services.AddScoped<ISubtaskService, SubtaskService>();

/*
 * CORS
 *
 * The browser only sends the sign-in cookie cross-origin with credentials
 * allowed, and that can't be combined with "any origin", so the frontend's
 * origins are listed. Override with Cors:AllowedOrigins (e.g. to add a LAN
 * address for testing on a phone); the default is the Vite dev server.
 */
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});


/*
 * Data protection keys sign the session cookie and password reset links. By
 * default they live in the user profile, which a container loses on every
 * restart (signing everyone out). DataProtection:KeysDirectory points them at
 * a persistent folder instead (a volume in deploy/compose.yaml). Keep that
 * folder private: on Linux the keys are stored unencrypted.
 */
builder.Services.AddDataProtection();
/* Read when the options are first used (not here), like the other settings, so every config source applies. */
builder.Services.AddOptions<KeyManagementOptions>()
    .Configure<IConfiguration, ILoggerFactory>((options, config, loggers) =>
    {
        var keysDirectory = config["DataProtection:KeysDirectory"];
        if (!string.IsNullOrWhiteSpace(keysDirectory))
            options.XmlRepository = new FileSystemXmlRepository(new DirectoryInfo(keysDirectory), loggers);
    });

var app = builder.Build();

/*
 * Database:MigrateOnStartup applies pending migrations before serving, so a
 * deployment needs no separate migration step. Meant for a single API
 * instance (deploy/compose.yaml); with several, migrate once from outside.
 */
if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}

app.UseCors("AllowFrontend");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

// Health check route
app.MapGet("/", () => Results.Ok(new { message = "NoBacklog API is running..." }))
    .AllowAnonymous();

/*
 * Readiness for a host or load balancer: 200 when the database answers, 503
 * when it doesn't. Unlike "/", this proves the API can do real work.
 */
app.MapGet("/health", async (AppDbContext db) =>
        await db.Database.CanConnectAsync()
            ? Results.Ok(new { status = "healthy" })
            : Results.Json(new { status = "unhealthy" }, statusCode: StatusCodes.Status503ServiceUnavailable))
    .AllowAnonymous();

app.Run();

static Task WriteAuthFailure(RedirectContext<CookieAuthenticationOptions> context, int status, string message)
{
    context.Response.StatusCode = status;
    return context.Response.WriteAsJsonAsync(new { success = false, message });
}

// Exposes the implicit top-level Program class to WebApplicationFactory<Program> in backend-tests.
public partial class Program { }
