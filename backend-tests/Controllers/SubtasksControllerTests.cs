using System.Net;
using System.Net.Http.Json;
using NoBacklog.Api.Models;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Controllers;

public class SubtasksControllerTests : IDisposable
{
    private readonly ApiFactory _api = new();
    private readonly HttpClient _client;

    public SubtasksControllerTests() => _client = _api.CreateOwnerClient();

    public void Dispose()
    {
        _client.Dispose();
        _api.Dispose();
    }

    [Fact]
    public async Task GetByCard_ReturnsTheCardsSubtasksInOrder()
    {
        var card = _api.Db.AddCardWithParents();
        _api.Db.AddSubtask(card.Id, "Second", position: 1);
        _api.Db.AddSubtask(card.Id, "First", isDone: true, position: 0);

        var data = await ApiAssert.Success(await _client.GetAsync($"/api/subtasks?cardId={card.Id}"));

        var subtasks = data.EnumerateArray().ToList();
        Assert.Equal(["First", "Second"], subtasks.Select(s => s.GetProperty("title").GetString()));
        Assert.True(subtasks[0].GetProperty("isDone").GetBoolean());
        Assert.False(subtasks[0].TryGetProperty("card", out _));
    }

    [Fact]
    public async Task Reorder_ReturnsTheSubtasksInTheirNewOrder()
    {
        var card = _api.Db.AddCardWithParents();
        var a = _api.Db.AddSubtask(card.Id, "A", position: 0);
        var b = _api.Db.AddSubtask(card.Id, "B", position: 1);

        var data = await ApiAssert.Success(
            await _client.PatchAsJsonAsync($"/api/cards/{card.Id}/subtasks/reorder", new[] { b.Id, a.Id }));

        Assert.Equal(["B", "A"], data.EnumerateArray().Select(s => s.GetProperty("title").GetString()));
        Assert.Equal([0, 1], data.EnumerateArray().Select(s => s.GetProperty("position").GetInt32()));
    }

    [Theory]
    [InlineData("[]", "Reorder payload cannot be empty.")]
    [InlineData("[1,1]", "Reorder payload contains duplicate subtask IDs.")]
    public async Task Reorder_EmptyOrDuplicatePayload_Returns400(string body, string expected)
    {
        var card = _api.Db.AddCardWithParents();

        var response = await _client.PatchAsync(
            $"/api/cards/{card.Id}/subtasks/reorder",
            new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(expected, await ApiAssert.Failure(response, HttpStatusCode.BadRequest));
    }

    [Fact]
    public async Task Reorder_StaleList_Returns409()
    {
        var card = _api.Db.AddCardWithParents();
        var a = _api.Db.AddSubtask(card.Id, "A", position: 0);
        _api.Db.AddSubtask(card.Id, "B", position: 1);

        await ApiAssert.Failure(
            await _client.PatchAsJsonAsync($"/api/cards/{card.Id}/subtasks/reorder", new[] { a.Id }),
            HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Reorder_UnknownCard_Returns404()
    {
        await ApiAssert.Failure(
            await _client.PatchAsJsonAsync("/api/cards/999/subtasks/reorder", new[] { 1 }),
            HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task GetByCard_WithoutCardId_Returns400()
    {
        var message = await ApiAssert.Failure(await _client.GetAsync("/api/subtasks"), HttpStatusCode.BadRequest);

        Assert.Equal("Card ID is required.", message);
    }

    [Fact]
    public async Task Create_ReturnsTheNewSubtask()
    {
        var card = _api.Db.AddCardWithParents();

        var data = await ApiAssert.Success(
            await _client.PostAsJsonAsync("/api/subtasks", new { cardId = card.Id, title = "  Write it  " }),
            HttpStatusCode.Created);

        Assert.Equal("Write it", data.GetProperty("title").GetString());
        Assert.False(data.GetProperty("isDone").GetBoolean());
        Assert.Equal(card.Id, data.GetProperty("cardId").GetInt32());
    }

    [Fact]
    public async Task Create_BlankTitle_Returns400()
    {
        var card = _api.Db.AddCardWithParents();

        var response = await _client.PostAsJsonAsync("/api/subtasks", new { cardId = card.Id, title = "   " });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_MissingCardId_Returns400Envelope()
    {
        var (message, _) = await ApiAssert.ValidationFailure(
            await _client.PostAsJsonAsync("/api/subtasks", new { title = "Orphan" }));

        Assert.Equal("Card ID is required.", message);
    }

    [Fact]
    public async Task Create_TitleOverCap_Returns400Envelope()
    {
        var card = _api.Db.AddCardWithParents();

        var (message, _) = await ApiAssert.ValidationFailure(
            await _client.PostAsJsonAsync("/api/subtasks",
                new { cardId = card.Id, title = new string('x', Subtask.TitleMaxLength + 1) }));

        Assert.Equal("Subtask title must be 500 characters or fewer.", message);
    }

    [Fact]
    public async Task Create_UnknownCard_Returns404()
    {
        await ApiAssert.Failure(
            await _client.PostAsJsonAsync("/api/subtasks", new { cardId = 999, title = "Orphan" }),
            HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Update_TicksAndRenames()
    {
        var card = _api.Db.AddCardWithParents();
        var subtask = _api.Db.AddSubtask(card.Id, "Draft");

        var ticked = await ApiAssert.Success(
            await _client.PutAsJsonAsync($"/api/subtasks/{subtask.Id}", new { isDone = true }));
        Assert.True(ticked.GetProperty("isDone").GetBoolean());
        Assert.Equal("Draft", ticked.GetProperty("title").GetString());

        var renamed = await ApiAssert.Success(
            await _client.PutAsJsonAsync($"/api/subtasks/{subtask.Id}", new { title = "Final" }));
        Assert.Equal("Final", renamed.GetProperty("title").GetString());
        Assert.True(renamed.GetProperty("isDone").GetBoolean());
    }

    [Fact]
    public async Task Update_BlankTitle_Returns400()
    {
        var card = _api.Db.AddCardWithParents();
        var subtask = _api.Db.AddSubtask(card.Id);

        var message = await ApiAssert.Failure(
            await _client.PutAsJsonAsync($"/api/subtasks/{subtask.Id}", new { title = " " }),
            HttpStatusCode.BadRequest);

        Assert.Equal("Subtask title cannot be empty.", message);
    }

    [Fact]
    public async Task UpdateAndDelete_UnknownId_Return404()
    {
        await ApiAssert.Failure(
            await _client.PutAsJsonAsync("/api/subtasks/999", new { isDone = true }), HttpStatusCode.NotFound);
        await ApiAssert.Failure(await _client.DeleteAsync("/api/subtasks/999"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Delete_RemovesTheSubtask()
    {
        var card = _api.Db.AddCardWithParents();
        var subtask = _api.Db.AddSubtask(card.Id);

        await ApiAssert.Success(await _client.DeleteAsync($"/api/subtasks/{subtask.Id}"));

        using var context = _api.Db.NewContext();
        Assert.Empty(context.Subtasks);
    }

    /* ---- Progress on the board's cards ---- */

    [Fact]
    public async Task CardsGetAll_CarriesSubtaskProgressOnlyForCardsWithSubtasks()
    {
        var board = _api.Db.AddBoard();
        var list = _api.Db.AddList(board.Id);
        var withSubtasks = _api.Db.AddCard(list.Id, "With", "a");
        _api.Db.AddCard(list.Id, "Without", "b");
        _api.Db.AddSubtask(withSubtasks.Id, "Done", isDone: true);
        _api.Db.AddSubtask(withSubtasks.Id, "Open");

        var data = await ApiAssert.Success(await _client.GetAsync($"/api/cards?boardId={board.Id}"));

        var cards = data.EnumerateArray().ToList();
        var progress = cards[0].GetProperty("subtaskProgress");
        Assert.Equal(1, progress.GetProperty("done").GetInt32());
        Assert.Equal(2, progress.GetProperty("total").GetInt32());
        Assert.False(cards[1].TryGetProperty("subtaskProgress", out _));
    }

    /* A card update's response leaves the progress out rather than reporting none. */
    [Fact]
    public async Task CardUpdate_ResponseHasNoSubtaskProgress()
    {
        var card = _api.Db.AddCardWithParents();
        _api.Db.AddSubtask(card.Id);

        var data = await ApiAssert.Success(
            await _client.PutAsJsonAsync($"/api/cards/{card.Id}", new { description = "Notes" }));

        Assert.False(data.TryGetProperty("subtaskProgress", out _));
    }
}
