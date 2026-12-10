using System.Net;
using System.Net.Http.Json;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

/*
 * Each user sees and changes only their own boards and everything under them.
 * Another user's rows are reported as not found (404), the same as an ID that
 * doesn't exist, and nothing of theirs is changed.
 */
public class OwnershipTests : IDisposable
{
    private readonly ApiFactory _api = new(maxRunningTimers: 1);
    private readonly HttpClient _mine;
    private readonly HttpClient _theirs;
    private readonly string _theirId;

    public OwnershipTests()
    {
        _mine = _api.CreateOwnerClient();
        _theirId = _api.Db.AddUser("them@example.com").Id;
        _theirs = _api.CreateClientAs(_theirId);
    }

    public void Dispose()
    {
        _mine.Dispose();
        _theirs.Dispose();
        _api.Dispose();
    }

    private (int Board, int List, int Card) SeedTheirs()
    {
        var board = _api.Db.AddBoard("Theirs", _theirId);
        var list = _api.Db.AddList(board.Id, "Their list");
        var card = _api.Db.AddCard(list.Id, "Their card");
        return (board.Id, list.Id, card.Id);
    }

    [Fact]
    public async Task Boards_ListsOnlyMine()
    {
        _api.Db.AddBoard("Mine");
        SeedTheirs();

        var boards = await ApiAssert.Success(await _mine.GetAsync("/api/boards"));

        Assert.Equal(["Mine"], boards.EnumerateArray().Select(b => b.GetProperty("name").GetString()));
    }

    [Fact]
    public async Task TheirRows_ById_Are404()
    {
        var (board, list, card) = SeedTheirs();
        var log = _api.Db.AddTimeLog(card, DateTime.UtcNow.AddHours(-1), DateTime.UtcNow);

        await ApiAssert.Failure(await _mine.GetAsync($"/api/boards/{board}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.GetAsync($"/api/lists/{list}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.GetAsync($"/api/cards/{card}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.GetAsync($"/api/timelogs/{log.Id}"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task TheirRows_FilteredQueries_AreEmpty()
    {
        var (board, list, card) = SeedTheirs();
        _api.Db.AddTimeLog(card, DateTime.UtcNow.AddHours(-1), DateTime.UtcNow);

        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync($"/api/lists?boardId={board}"))).EnumerateArray());
        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync($"/api/cards?boardId={board}"))).EnumerateArray());
        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync($"/api/cards?listId={list}"))).EnumerateArray());
        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync($"/api/timelogs?cardId={card}"))).EnumerateArray());
        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync("/api/lists"))).EnumerateArray());
        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync("/api/cards"))).EnumerateArray());
    }

    [Fact]
    public async Task TheirRows_CannotBeChangedOrDeleted()
    {
        var (board, list, card) = SeedTheirs();

        await ApiAssert.Failure(await _mine.PutAsJsonAsync($"/api/boards/{board}", new { name = "Hijacked" }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.PutAsJsonAsync($"/api/lists/{list}", new { name = "Hijacked" }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.PutAsJsonAsync($"/api/cards/{card}", new { title = "Hijacked", priority = "High" }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.DeleteAsync($"/api/cards/{card}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.DeleteAsync($"/api/lists/{list}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.DeleteAsync($"/api/boards/{board}"), HttpStatusCode.NotFound);

        using var context = _api.Db.NewContext();
        Assert.Equal("Theirs", context.Boards.Single().Name);
        Assert.Equal("Their list", context.Lists.Single().Name);
        Assert.Equal("Their card", context.Cards.Single().Title);
    }

    [Fact]
    public async Task TheirSubtasks_AreHiddenAndCannotBeChanged()
    {
        var (_, _, card) = SeedTheirs();
        var subtask = _api.Db.AddSubtask(card, "Their subtask");

        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync($"/api/subtasks?cardId={card}"))).EnumerateArray());
        await ApiAssert.Failure(await _mine.PutAsJsonAsync($"/api/subtasks/{subtask.Id}", new { isDone = true }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.DeleteAsync($"/api/subtasks/{subtask.Id}"), HttpStatusCode.NotFound);
        await ApiAssert.Failure(
            await _mine.PatchAsJsonAsync($"/api/cards/{card}/subtasks/reorder", new[] { subtask.Id }),
            HttpStatusCode.NotFound);

        using var context = _api.Db.NewContext();
        var stored = context.Subtasks.Single();
        Assert.Equal("Their subtask", stored.Title);
        Assert.False(stored.IsDone);
    }

    [Fact]
    public async Task CannotAddToTheirBoardOrList()
    {
        var (board, list, card) = SeedTheirs();

        await ApiAssert.Failure(await _mine.PostAsJsonAsync("/api/lists", new { name = "Intruder", boardId = board }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.PostAsJsonAsync("/api/cards", new { title = "Intruder", listId = list, position = "00001000" }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.PostAsJsonAsync("/api/timelogs/start", new { cardId = card }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _mine.PostAsJsonAsync("/api/subtasks", new { cardId = card, title = "Intruder" }), HttpStatusCode.NotFound);

        using var context = _api.Db.NewContext();
        Assert.Single(context.Lists);
        Assert.Single(context.Cards);
        Assert.Empty(context.TimeLogs);
        Assert.Empty(context.Subtasks);
    }

    [Fact]
    public async Task CannotMoveMyCardIntoTheirList()
    {
        var (_, theirList, _) = SeedTheirs();
        var myCard = _api.Db.AddCardWithParents("Mine");

        await ApiAssert.Failure(
            await _mine.PatchAsJsonAsync($"/api/cards/{myCard.Id}/reorder", new { listId = theirList, position = "00001000" }),
            HttpStatusCode.NotFound);
        await ApiAssert.Failure(
            await _mine.PatchAsJsonAsync($"/api/lists/{theirList}/cards/rebalance", new[] { myCard.Id }),
            HttpStatusCode.NotFound);

        using var context = _api.Db.NewContext();
        Assert.Equal(myCard.ListId, context.Cards.Single(c => c.Id == myCard.Id).ListId);
    }

    [Fact]
    public async Task CannotMoveTheirListOrCardsByReordering()
    {
        var (_, theirList, theirCard) = SeedTheirs();
        var myList = _api.Db.AddList(_api.Db.AddBoard("Mine").Id);

        await ApiAssert.Failure(await _mine.PatchAsJsonAsync("/api/lists/reorder", new[] { myList.Id, theirList }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(
            await _mine.PatchAsJsonAsync($"/api/lists/{myList.Id}/cards/rebalance", new[] { theirCard }),
            HttpStatusCode.NotFound);

        using var context = _api.Db.NewContext();
        Assert.Equal(theirList, context.Cards.Single(c => c.Id == theirCard).ListId);
    }

    [Fact]
    public async Task RunningTimers_AreCountedAndListedPerUser()
    {
        var (_, _, theirCard) = SeedTheirs();
        _api.Db.AddTimeLog(theirCard, DateTime.UtcNow.AddMinutes(-5));
        var myCard = _api.Db.AddCardWithParents("Mine");

        Assert.Empty((await ApiAssert.Success(await _mine.GetAsync("/api/timelogs/running"))).EnumerateArray());

        /* Their running timer doesn't use up my limit of one. */
        await ApiAssert.Success(await _mine.PostAsJsonAsync("/api/timelogs/start", new { cardId = myCard.Id }), HttpStatusCode.Created);

        var theirs = await ApiAssert.Success(await _theirs.GetAsync("/api/timelogs/running"));
        Assert.Equal(theirCard, Assert.Single(theirs.EnumerateArray()).GetProperty("cardId").GetInt32());
    }
}
