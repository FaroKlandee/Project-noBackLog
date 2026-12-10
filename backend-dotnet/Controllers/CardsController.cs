using Microsoft.AspNetCore.Mvc;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Controllers;

[ApiController]
[Route("api/cards")]
public class CardsController : ControllerBase
{
    private readonly ICardService _cardService;
    private readonly ISubtaskService _subtaskService;

    public CardsController(ICardService cardService, ISubtaskService subtaskService)
    {
        _cardService = cardService;
        _subtaskService = subtaskService;
    }

    /*
     * GET /api/cards
     *
     * Optional query params:
     *   ?listId=1  — cards in one list
     *   ?boardId=1 — every card on a board, across all its lists
     *
     * boardId exists so a client can load a whole board's cards in one request,
     * chosen over the client issuing one request per list, because N lists
     * otherwise meant N round-trips per board load and forced the card fetch to
     * wait until the list fetch had resolved.
     *
     * Each card with subtasks carries its SubtaskProgress, so the board can
     * show "2/5" without a request per card.
     */
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? listId, [FromQuery] int? boardId)
    {
        var cards = (await _cardService.GetAllCardsAsync(listId, boardId)).ToList();
        var progress = await _subtaskService.GetProgressAsync(cards.Select(c => c.Id));
        foreach (var card in cards)
            card.SubtaskProgress = progress.GetValueOrDefault(card.Id);

        return Ok(new { success = true, data = cards });
    }

    // GET /api/cards/:id
    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var card = await _cardService.GetCardByIdAsync(id);
        if (card is null)
            return NotFound(new { success = false, message = "Card not found." });

        return Ok(new { success = true, data = card });
    }

    // POST /api/cards
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Card card)
    {
        // Title arrives already trimmed — see TrimmingStringConverter (Program.cs).
        if (string.IsNullOrWhiteSpace(card.Title))
            return BadRequest(new { success = false, message = "Card title is required." });

        if (card.ListId == 0)
            return BadRequest(new { success = false, message = "List ID is required." });

        if (string.IsNullOrWhiteSpace(card.Position))
            return BadRequest(new { success = false, message = "Position is required." });

        try
        {
            var created = await _cardService.CreateCardAsync(card);
            return CreatedAtAction(nameof(GetById), new { id = created.Id },
                new { success = true, message = "Card successfully created.", data = created });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { success = false, message = ex.Message });
        }
    }

    // PUT /api/cards/:id
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] CardUpdateRequest request)
    {
        // A non-null Title arrives already trimmed (TrimmingStringConverter, Program.cs);
        // null means "leave it unchanged", so only an explicit blank string is rejected.
        if (request.Title is not null && string.IsNullOrWhiteSpace(request.Title))
            return BadRequest(new { success = false, message = "Card title cannot be empty." });

        try
        {
            var updated = await _cardService.UpdateCardAsync(id, request);
            if (updated is null)
                return NotFound(new { success = false, message = "Card not found." });

            return Ok(new { success = true, message = "Card successfully updated.", data = updated });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { success = false, message = ex.Message });
        }
    }

	// DELETE /api/cards/:id
	[HttpDelete("{id}")]
	public async Task<IActionResult> Delete(int id)
	{
		var deleted = await _cardService.DeleteCardAsync(id);
		if (!deleted)
			return NotFound(new { success = false, message = "Card not found." });

		return Ok(new { success = true, message = "Card successfully deleted." });
	}

	// PATCH /api/cards/{id}/reorder
    [HttpPatch("{id}/reorder")]
    public async Task<IActionResult> Patch( int id,[FromBody] CardReorderRequest request) {

			/*
			 * A ListId of 0 is the deserialised default for a missing or malformed
			 * field, not a list that failed to be found — so this is 400, matching the
			 * identical check in Create above. A list ID that is well-formed but does
			 * not exist still yields 404, raised as KeyNotFoundException by
			 * RepositionCardAsync and caught below.
			 */
			if (request.ListId == 0)
				return BadRequest(new { success = false, message = "List ID is required." });

			if (string.IsNullOrWhiteSpace(request.Position))
				return BadRequest(new { success = false, message = "Position is required." });

			try {
				var updated = await _cardService.RepositionCardAsync(id, request);
				if (updated is null)
				{
					return NotFound(new { success = false, message = "Reposition error" });
				}
				return Ok(new { success = true, message = "Card successfully repositioned.", data = updated });
			}
			catch (KeyNotFoundException ex)
			{
				return NotFound(new { success = false, message = ex.Message });
			}
    }

    /*
     * PATCH /api/lists/{listId}/cards/rebalance
     *
     * Body: the list's card IDs in their intended order. Rewrites every card's
     * rank evenly spaced (see CardService.RebalanceListCardsAsync) and returns
     * the cards with their new positions.
     *
     * Routed under /api/lists with an absolute ("~/") template, but kept on this
     * controller, because the URL is scoped to a list while the operation only
     * ever touches cards and belongs with the other card-ranking logic.
     */
    [HttpPatch("~/api/lists/{listId}/cards/rebalance")]
    public async Task<IActionResult> Rebalance(int listId, [FromBody] int[] orderedCardIds)
    {
        if (orderedCardIds is null || orderedCardIds.Length == 0)
            return BadRequest(new { success = false, message = "Rebalance payload cannot be empty." });

        if (orderedCardIds.Distinct().Count() != orderedCardIds.Length)
            return BadRequest(new { success = false, message = "Rebalance payload contains duplicate card IDs." });

        try
        {
            var cards = await _cardService.RebalanceListCardsAsync(listId, orderedCardIds);
            return Ok(new { success = true, message = "Cards successfully rebalanced.", data = cards });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { success = false, message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { success = false, message = ex.Message });
        }
    }
}
