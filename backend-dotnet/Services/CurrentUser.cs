using System.Security.Claims;

namespace NoBacklog.Api.Services;

/*
 * The signed-in user for the current request, as AppDbContext needs it to
 * scope every query to that user's boards.
 *
 * Kept as its own small interface, rather than AppDbContext reading
 * IHttpContextAccessor directly, so tests can give a context a user without
 * building an HttpContext.
 */
public interface ICurrentUser
{
    /* The Identity user ID, or null when the request isn't signed in. */
    string? UserId { get; }
}

public sealed class HttpCurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _accessor;

    public HttpCurrentUser(IHttpContextAccessor accessor)
    {
        _accessor = accessor;
    }

    public string? UserId =>
        _accessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
}

/* A fixed user, for tests and any code that runs outside a request. */
public sealed class FixedCurrentUser : ICurrentUser
{
    public FixedCurrentUser(string? userId)
    {
        UserId = userId;
    }

    public string? UserId { get; }
}
