using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;

namespace NoBacklog.Api.Tests.Infrastructure;

/*
 * One isolated in-memory SQLite database per test.
 *
 * SQLite in-memory was chosen over EF's InMemory provider because it is a real
 * relational engine: foreign keys and ON DELETE CASCADE are enforced, so the
 * cascade and referential-integrity tests mean something. It was chosen over a
 * Postgres Testcontainer to keep `dotnet test` free of a Docker dependency.
 *
 * String ordering (Card.Position) here uses SQLite's binary collation, not
 * the Postgres database collation; Postgres/PostgresOrderingTests checks that
 * against a real Postgres when Docker is available.
 *
 * The database lives as long as the open connection, so the connection is held
 * for the lifetime of the test and every context shares it. Use NewContext()
 * for the "assert" step so results come from the database, not from the
 * change tracker of the context the service wrote through.
 *
 * Controller tests (ApiFactory) reuse this class: the API under test is
 * pointed at Connection, and the seed helpers below write to the same database.
 *
 * Ownership: NewContext() is unscoped (sees every user's boards), which is
 * what the service tests want; NewContextFor(userId) is scoped like the API's.
 * AddBoard gives a board to DefaultOwnerId unless told otherwise, a user
 * created on first use, so tests that don't care about ownership needn't
 * mention it and ApiFactory.CreateOwnerClient() sees everything they seed.
 */
public sealed class TestDb : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly DbContextOptions<AppDbContext> _options;

    public TestDb()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();

        _options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .Options;

        using var context = NewContext();
        context.Database.EnsureCreated();
    }

    public AppDbContext NewContext() => new(_options);

    /* A context scoped to one user, as the API builds it for a signed-in request. */
    public AppDbContext NewContextFor(string? userId) => new(_options, new FixedCurrentUser(userId));

    /* A context with EF interceptors attached, e.g. to run something mid-SaveChanges. */
    public AppDbContext NewContext(params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .AddInterceptors(interceptors)
            .Options);

    /* The open connection, so ApiFactory can point the API at this same database. */
    public SqliteConnection Connection => _connection;

    /* Seed helpers — each writes through its own context and returns the saved entity. */

    private string? _defaultOwnerId;

    /* The user AddBoard gives boards to by default; created the first time it's asked for. */
    public string DefaultOwnerId => _defaultOwnerId ??= AddUser("owner@test.local").Id;

    /* A user row with no password: enough to own boards and to sign in as through ApiFactory's test scheme. */
    public IdentityUser AddUser(string email)
    {
        using var context = NewContext();
        var user = new IdentityUser
        {
            UserName = email,
            NormalizedUserName = email.ToUpperInvariant(),
            Email = email,
            NormalizedEmail = email.ToUpperInvariant(),
            SecurityStamp = Guid.NewGuid().ToString(),
        };
        context.Users.Add(user);
        context.SaveChanges();
        return user;
    }

    /* Gives a user the Admin role (seeded by the model, so it already exists). */
    public void MakeAdmin(string userId)
    {
        using var context = NewContext();
        context.UserRoles.Add(new IdentityUserRole<string> { UserId = userId, RoleId = Roles.AdminRoleId });
        context.SaveChanges();
    }

    /* A new user who holds the Admin role. */
    public IdentityUser AddAdmin(string email)
    {
        var user = AddUser(email);
        MakeAdmin(user.Id);
        return user;
    }

    public Board AddBoard(string name = "Board", string? ownerId = null)
    {
        using var context = NewContext();
        var board = new Board { Name = name, OwnerId = ownerId ?? DefaultOwnerId };
        context.Boards.Add(board);
        context.SaveChanges();
        return board;
    }

    public List AddList(int boardId, string name = "List", int position = 0)
    {
        using var context = NewContext();
        var list = new List { BoardId = boardId, Name = name, Position = position };
        context.Lists.Add(list);
        context.SaveChanges();
        return list;
    }

    public Card AddCard(int listId, string title = "Card", string position = "m",
        Priority priority = Priority.Medium, string? description = null)
    {
        using var context = NewContext();
        var card = new Card
        {
            ListId = listId,
            Title = title,
            Position = position,
            Priority = priority,
            Description = description,
        };
        context.Cards.Add(card);
        context.SaveChanges();
        return card;
    }

    public TimeLog AddTimeLog(int cardId, DateTime startTime, DateTime? endTime = null)
    {
        using var context = NewContext();
        var timeLog = new TimeLog
        {
            CardId = cardId,
            StartTime = startTime,
            EndTime = endTime,
            Duration = endTime.HasValue ? (long)(endTime.Value - startTime).TotalMilliseconds : 0,
        };
        context.TimeLogs.Add(timeLog);
        context.SaveChanges();
        return timeLog;
    }

    public Subtask AddSubtask(int cardId, string title = "Subtask", bool isDone = false, int position = 0)
    {
        using var context = NewContext();
        var subtask = new Subtask { CardId = cardId, Title = title, IsDone = isDone, Position = position };
        context.Subtasks.Add(subtask);
        context.SaveChanges();
        return subtask;
    }

    /* Board → List → Card, for tests that only need "some card". */
    public Card AddCardWithParents(string title = "Card")
    {
        var board = AddBoard();
        var list = AddList(board.Id);
        return AddCard(list.Id, title);
    }

    public void Dispose() => _connection.Dispose();
}
