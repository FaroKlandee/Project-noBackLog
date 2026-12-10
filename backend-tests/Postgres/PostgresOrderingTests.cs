using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Data;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using Testcontainers.PostgreSql;

namespace NoBacklog.Api.Tests.Postgres;

/*
 * The optional Postgres run: the one check the in-memory SQLite suite can't
 * make. SQLite compares strings byte by byte, while Postgres orders text by the
 * database's collation (en_US.utf8 here, as on a stock install), which ranks
 * characters linguistically. Card.Position is ordered as a string, so these
 * tests confirm that the app's fixed-width, zero-padded ranks still come back
 * in plain string order under a real collation. They also run every migration
 * against Postgres, which SQLite's EnsureCreated never does.
 *
 * Needs Docker. Without it the tests are skipped, so `dotnet test` still works
 * anywhere; CI sets NOBACKLOG_REQUIRE_POSTGRES=1 to fail instead, so a broken
 * Docker there can't quietly skip them.
 *
 * postgres:18 (Debian, glibc) rather than an Alpine image: musl's collation is
 * close to byte order, which would make the comparison meaningless.
 */
public sealed class PostgresFixture : IAsyncLifetime
{
    private PostgreSqlContainer? _container;

    /* Why the tests can't run, or null when the database is up. */
    public string? Unavailable { get; private set; }

    public DbContextOptions<AppDbContext> Options { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        try
        {
            _container = new PostgreSqlBuilder("postgres:18").Build();
            await _container.StartAsync();
        }
        catch (Exception ex) when (Environment.GetEnvironmentVariable("NOBACKLOG_REQUIRE_POSTGRES") != "1")
        {
            Unavailable = $"Postgres container unavailable (is Docker running?): {ex.Message}";
            return;
        }

        Options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(_container.GetConnectionString())
            .Options;

        await using var context = new AppDbContext(Options);
        await context.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        if (_container is not null) await _container.DisposeAsync();
    }
}

public class PostgresOrderingTests : IClassFixture<PostgresFixture>
{
    private readonly PostgresFixture _db;

    public PostgresOrderingTests(PostgresFixture db) => _db = db;

    private AppDbContext NewContext() => new(_db.Options);

    /* A fresh board and list, so tests sharing the container don't see each other's cards. */
    private async Task<int> AddList()
    {
        await using var context = NewContext();
        var user = new IdentityUser { UserName = $"{Guid.NewGuid()}@test.local", Email = "pg@test.local" };
        context.Users.Add(user);
        var board = new Board { Name = "Board", OwnerId = user.Id };
        context.Boards.Add(board);
        await context.SaveChangesAsync();
        var list = new List { BoardId = board.Id, Name = "List" };
        context.Lists.Add(list);
        await context.SaveChangesAsync();
        return list.Id;
    }

    private async Task AddCards(int listId, IEnumerable<string> positions)
    {
        await using var context = NewContext();
        foreach (var position in positions)
            context.Cards.Add(new Card { ListId = listId, Title = $"Card {position}", Position = position });
        await context.SaveChangesAsync();
    }

    private async Task<List<string>> PositionsInDatabaseOrder(int listId)
    {
        var cards = await new CardService(NewContext()).GetAllCardsAsync(listId, null);
        return cards.Select(c => c.Position).ToList();
    }

    [SkippableFact]
    public async Task Database_UsesALinguisticCollation()
    {
        Skip.If(_db.Unavailable is not null, _db.Unavailable);

        await using var context = NewContext();
        var collation = await context.Database
            .SqlQueryRaw<string>("SELECT datcollate AS \"Value\" FROM pg_database WHERE datname = current_database()")
            .SingleAsync();

        /* "C" or "POSIX" would order like SQLite and prove nothing. */
        Assert.DoesNotContain(collation, new[] { "C", "POSIX" });
    }

    /*
     * Ranks as the frontend makes them (rank.js): eight digits, zero-padded,
     * from the edges of the range to the midpoints bisection produces, added
     * out of order so insertion order can't make the test pass.
     */
    [SkippableFact]
    public async Task CardRanks_ComeBackInStringOrder()
    {
        Skip.If(_db.Unavailable is not null, _db.Unavailable);
        var listId = await AddList();
        string[] ranks =
        [
            "50000000", "00000001", "99999999", "00001000", "00000000", "09999999",
            "10000000", "00000999", "25000000", "00010000", "00009999", "12345678",
            "00001500", "00001250", "00001001", "75000000", "00000010", "99999998",
        ];
        await AddCards(listId, ranks);

        var actual = await PositionsInDatabaseOrder(listId);

        Assert.Equal(ranks.OrderBy(r => r, StringComparer.Ordinal), actual);
    }

    [SkippableFact]
    public async Task Rebalance_WritesRanksThatSortInTheRequestedOrder()
    {
        Skip.If(_db.Unavailable is not null, _db.Unavailable);
        var listId = await AddList();
        await AddCards(listId, Enumerable.Range(0, 12).Select(i => (99999999 - i).ToString()));

        await using var context = NewContext();
        var ids = await context.Cards.Where(c => c.ListId == listId).Select(c => c.Id).ToListAsync();
        var requested = ids.OrderBy(_ => Random.Shared.Next()).ToList();
        await new CardService(context).RebalanceListCardsAsync(listId, requested);

        var cards = await new CardService(NewContext()).GetAllCardsAsync(listId, null);

        Assert.Equal(requested, cards.Select(c => c.Id));
        Assert.Equal("00012000", cards.Last().Position);
    }
}
