using NoBacklog.Api.Models;
using NoBacklog.Api.Services;
using NoBacklog.Api.Tests.Infrastructure;

namespace NoBacklog.Api.Tests.Services;

public class SubtaskServiceTests : IDisposable
{
    private readonly TestDb _db = new();

    public void Dispose() => _db.Dispose();

    private SubtaskService CreateService() => new(_db.NewContext());

    [Fact]
    public async Task GetSubtasks_ReturnsOnlyThatCardsInPositionOrder()
    {
        var card = _db.AddCardWithParents();
        var other = _db.AddCardWithParents();
        _db.AddSubtask(card.Id, "Second", position: 1);
        _db.AddSubtask(other.Id, "Elsewhere");
        _db.AddSubtask(card.Id, "First", position: 0);

        var subtasks = await CreateService().GetSubtasksAsync(card.Id);

        Assert.Equal(["First", "Second"], subtasks.Select(s => s.Title));
    }

    [Fact]
    public async Task Create_AppendsAfterTheLastSubtask_NotDone()
    {
        var card = _db.AddCardWithParents();
        var service = CreateService();

        var first = await service.CreateSubtaskAsync(card.Id, "Write it");
        var second = await service.CreateSubtaskAsync(card.Id, "Ship it");

        Assert.Equal(0, first.Position);
        Assert.Equal(1, second.Position);
        Assert.False(second.IsDone);
        using var context = _db.NewContext();
        Assert.Equal(2, context.Subtasks.Count(s => s.CardId == card.Id));
    }

    [Fact]
    public async Task Reorder_RewritesPositionsInTheGivenOrder()
    {
        var card = _db.AddCardWithParents();
        var a = _db.AddSubtask(card.Id, "A", position: 0);
        var b = _db.AddSubtask(card.Id, "B", position: 1);
        var c = _db.AddSubtask(card.Id, "C", position: 2);

        var reordered = await CreateService().ReorderSubtasksAsync(card.Id, [c.Id, a.Id, b.Id]);

        Assert.Equal(["C", "A", "B"], reordered.Select(s => s.Title));
        var stored = await CreateService().GetSubtasksAsync(card.Id);
        Assert.Equal(["C", "A", "B"], stored.Select(s => s.Title));
        Assert.Equal([0, 1, 2], stored.Select(s => s.Position));
    }

    [Fact]
    public async Task Reorder_StaleOrForeignIds_ThrowAndChangeNothing()
    {
        var card = _db.AddCardWithParents();
        var other = _db.AddCardWithParents();
        var a = _db.AddSubtask(card.Id, "A", position: 0);
        var b = _db.AddSubtask(card.Id, "B", position: 1);
        var elsewhere = _db.AddSubtask(other.Id, "Elsewhere");
        var service = CreateService();

        /* One missing, then one from another card in its place. */
        await Assert.ThrowsAsync<InvalidOperationException>(() => service.ReorderSubtasksAsync(card.Id, [b.Id]));
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => service.ReorderSubtasksAsync(card.Id, [b.Id, elsewhere.Id]));

        var stored = await CreateService().GetSubtasksAsync(card.Id);
        Assert.Equal(["A", "B"], stored.Select(s => s.Title));
    }

    [Fact]
    public async Task Reorder_UnknownCard_Throws()
    {
        await Assert.ThrowsAsync<KeyNotFoundException>(() => CreateService().ReorderSubtasksAsync(999, [1]));
    }

    [Fact]
    public async Task Create_UnknownCard_Throws()
    {
        await Assert.ThrowsAsync<KeyNotFoundException>(() => CreateService().CreateSubtaskAsync(999, "Orphan"));
    }

    [Fact]
    public async Task Update_ChangesOnlyTheFieldsSent()
    {
        var card = _db.AddCardWithParents();
        var subtask = _db.AddSubtask(card.Id, "Draft");

        var ticked = await CreateService().UpdateSubtaskAsync(subtask.Id, new SubtaskUpdateRequest { IsDone = true });
        Assert.NotNull(ticked);
        Assert.True(ticked.IsDone);
        Assert.Equal("Draft", ticked.Title);

        var renamed = await CreateService().UpdateSubtaskAsync(subtask.Id, new SubtaskUpdateRequest { Title = "Final" });
        Assert.NotNull(renamed);
        Assert.Equal("Final", renamed.Title);
        Assert.True(renamed.IsDone);
    }

    [Fact]
    public async Task UpdateAndDelete_UnknownId_ReturnNullAndFalse()
    {
        var service = CreateService();

        Assert.Null(await service.UpdateSubtaskAsync(999, new SubtaskUpdateRequest { IsDone = true }));
        Assert.False(await service.DeleteSubtaskAsync(999));
    }

    [Fact]
    public async Task Delete_RemovesTheSubtask()
    {
        var card = _db.AddCardWithParents();
        var subtask = _db.AddSubtask(card.Id);

        Assert.True(await CreateService().DeleteSubtaskAsync(subtask.Id));

        using var context = _db.NewContext();
        Assert.Empty(context.Subtasks);
    }

    [Fact]
    public async Task DeletingTheCard_DeletesItsSubtasks()
    {
        var card = _db.AddCardWithParents();
        _db.AddSubtask(card.Id);

        await new CardService(_db.NewContext()).DeleteCardAsync(card.Id);

        using var context = _db.NewContext();
        Assert.Empty(context.Subtasks);
    }

    [Fact]
    public async Task GetProgress_CountsDoneAndTotalPerCard_SkippingCardsWithNone()
    {
        var card = _db.AddCardWithParents();
        var empty = _db.AddCardWithParents();
        _db.AddSubtask(card.Id, "A", isDone: true);
        _db.AddSubtask(card.Id, "B");
        _db.AddSubtask(card.Id, "C", isDone: true);

        var progress = await CreateService().GetProgressAsync([card.Id, empty.Id]);

        Assert.Equal(new SubtaskProgress(2, 3), progress[card.Id]);
        Assert.False(progress.ContainsKey(empty.Id));
    }

    [Fact]
    public async Task ScopedContext_HidesAnotherUsersSubtasks()
    {
        var card = _db.AddCardWithParents();
        var subtask = _db.AddSubtask(card.Id);
        var stranger = _db.AddUser("stranger@test.local");
        var service = new SubtaskService(_db.NewContextFor(stranger.Id));

        Assert.Empty(await service.GetSubtasksAsync(card.Id));
        Assert.Empty(await service.GetProgressAsync([card.Id]));
        Assert.False(await service.DeleteSubtaskAsync(subtask.Id));
        await Assert.ThrowsAsync<KeyNotFoundException>(() => service.CreateSubtaskAsync(card.Id, "Intruder"));
    }
}
