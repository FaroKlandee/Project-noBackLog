using Microsoft.AspNetCore.Mvc;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Controllers;

[ApiController]
[Route("api/timelogs")]
public class TimeLogsController : ControllerBase
{
    private readonly ITimeLogService _timeLogService;
    private readonly ITimeTrackingSettingsService _settings;

    public TimeLogsController(ITimeLogService timeLogService, ITimeTrackingSettingsService settings)
    {
        _timeLogService = timeLogService;
        _settings = settings;
    }

    // GET /api/timelogs
    // Optional query param: ?cardId=1
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? cardId)
    {
        var timeLogs = await _timeLogService.GetAllTimeLogsAsync(cardId);
        return Ok(new { success = true, data = timeLogs });
    }

    // GET /api/timelogs/settings
    // The time-tracking limits in effect, which the UI needs to render. Any
    // signed-in user may read them; only an admin may change them (AdminController).
    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings()
    {
        var limits = await _settings.GetAsync();
        return Ok(new { success = true, data = limits });
    }

    // GET /api/timelogs/running
    // Every timer currently running, across all cards.
    [HttpGet("running")]
    public async Task<IActionResult> GetRunning()
    {
        var running = await _timeLogService.GetRunningTimersAsync();
        return Ok(new { success = true, data = running });
    }

    // GET /api/timelogs/:id
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var timeLog = await _timeLogService.GetTimeLogByIdAsync(id);
        if (timeLog is null)
            return NotFound(new { success = false, message = "Time log not found." });

        return Ok(new { success = true, data = timeLog });
    }

    // POST /api/timelogs
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] TimeLog timeLog)
    {
        if (timeLog.CardId == 0)
            return BadRequest(new { success = false, message = "Card ID is required." });

        if (timeLog.StartTime == default)
            return BadRequest(new { success = false, message = "Start time is required." });

        try
        {
            var created = await _timeLogService.CreateTimeLogAsync(timeLog);
            return CreatedAtAction(nameof(GetById), new { id = created.Id },
                new { success = true, message = "Time log successfully created.", data = created });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { success = false, message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { success = false, message = ex.Message });
        }
    }

    // POST /api/timelogs/start
    // Starts a timer on a card; the server stamps the start time.
    [HttpPost("start")]
    public async Task<IActionResult> Start([FromBody] TimeLogStartRequest request)
    {
        try
        {
            var created = await _timeLogService.StartTimeLogAsync(request.CardId);
            return CreatedAtAction(nameof(GetById), new { id = created.Id },
                new { success = true, message = "Timer started.", data = created });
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

    // POST /api/timelogs/:id/finish
    // Stops a running timer; the server stamps the end time and computes the duration.
    [HttpPost("{id:int}/finish")]
    public async Task<IActionResult> Finish(int id)
    {
        try
        {
            var finished = await _timeLogService.FinishTimeLogAsync(id);
            if (finished is null)
                return NotFound(new { success = false, message = "Time log not found." });

            return Ok(new { success = true, message = "Timer finished.", data = finished });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { success = false, message = ex.Message });
        }
    }

    // PUT /api/timelogs/:id
    // Manually corrects an entry's start and/or end time; omitted fields are unchanged.
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] TimeLogUpdateRequest request)
    {
        try
        {
            var updated = await _timeLogService.UpdateTimeLogAsync(id, request);
            if (updated is null)
                return NotFound(new { success = false, message = "Time log not found." });

            return Ok(new { success = true, message = "Time log successfully updated.", data = updated });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { success = false, message = ex.Message });
        }
    }

    // DELETE /api/timelogs/:id
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var deleted = await _timeLogService.DeleteTimeLogAsync(id);
        if (!deleted)
            return NotFound(new { success = false, message = "Time log not found." });

        return Ok(new { success = true, message = "Time log successfully deleted." });
    }
}