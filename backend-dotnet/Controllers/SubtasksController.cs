using Microsoft.AspNetCore.Mvc;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Controllers;

[ApiController]
[Route("api/subtasks")]
public class SubtasksController : ControllerBase
{
    private readonly ISubtaskService _subtaskService;

    public SubtasksController(ISubtaskService subtaskService)
    {
        _subtaskService = subtaskService;
    }

    // GET /api/subtasks?cardId=1
    // A card's subtasks in the order they were added. cardId is required.
    [HttpGet]
    public async Task<IActionResult> GetByCard([FromQuery] int? cardId)
    {
        if (cardId is null)
            return BadRequest(new { success = false, message = "Card ID is required." });

        var subtasks = await _subtaskService.GetSubtasksAsync(cardId.Value);
        return Ok(new { success = true, data = subtasks });
    }

    // POST /api/subtasks
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SubtaskCreateRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title))
            return BadRequest(new { success = false, message = "Subtask title is required." });

        try
        {
            var created = await _subtaskService.CreateSubtaskAsync(request.CardId!.Value, request.Title);
            return StatusCode(StatusCodes.Status201Created,
                new { success = true, message = "Subtask successfully created.", data = created });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { success = false, message = ex.Message });
        }
    }

    // PUT /api/subtasks/:id
    // Renames and/or ticks a subtask; omitted fields are unchanged.
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] SubtaskUpdateRequest request)
    {
        if (request.Title is not null && string.IsNullOrWhiteSpace(request.Title))
            return BadRequest(new { success = false, message = "Subtask title cannot be empty." });

        var updated = await _subtaskService.UpdateSubtaskAsync(id, request);
        if (updated is null)
            return NotFound(new { success = false, message = "Subtask not found." });

        return Ok(new { success = true, message = "Subtask successfully updated.", data = updated });
    }

    // DELETE /api/subtasks/:id
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var deleted = await _subtaskService.DeleteSubtaskAsync(id);
        if (!deleted)
            return NotFound(new { success = false, message = "Subtask not found." });

        return Ok(new { success = true, message = "Subtask successfully deleted." });
    }
}
