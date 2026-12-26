# NoBacklog MVP Development

AI-powered task management application with natural language command interface. A portfolio project demonstrating full-stack development expertise and QA-driven development practices.

**Developer:** Patiphak Klandee (Faro)  
**Technical Background:** ISTQB Certified | 3+ Years QA/Development Experience  
**Project Status:** Backend Complete (CRUD, Reordering, Timers + xUnit Service Tests) | Frontend Core Kanban Complete (Boards/Lists/Cards, Drag-and-Drop, Card Editing, Time Tracking) + Vitest Util/Hook/Component/Page Tests | Hardening Sprint Complete | Phase 2 Close-out Complete

---

## Project Overview

NoBacklog is a modern task management system that combines:
- **Trello-like Kanban Interface** - Visual board-based task organization
- **JIRA-style Time Tracking** - Detailed work log functionality
- **AI-Powered Commands** - Natural language task management (future phase)

**Strategic Differentiator:** Unlike conventional tools, NoBacklog will process natural language commands to create, update, and organize tasks intelligently.

---

## Development Milestones

### Phase 1: Backend API Development (COMPLETE)
**Status:** 32 endpoints operational across Board, List, Card, Subtask and TimeLog resources, including dedicated reorder endpoints for Lists and Cards and a card-rank rebalance endpoint.

**Achievement Summary:**
- Built a production-ready 4-tier hierarchical REST API on ASP.NET Core
- Implemented comprehensive validation patterns (field + reference)
- Designed a controller → service → EF Core data-access layering with PostgreSQL
- Added rank-based positioning for drag-and-drop reordering (Lists and Cards)
- Partial updates on `PUT /cards/:id` via a dedicated `CardUpdateRequest` DTO (omitted fields are left unchanged)
- Server-stamped Start/Finish timers with configurable per-card and global limits (`409 Conflict` on violation)
- Global `TrimmingStringConverter` trims whitespace from every inbound string before validation

**Completed APIs:**
1. **Board API** - Dashboard/workspace management (5 endpoints)
2. **List API** - Column/status management (5 endpoints + reorder)
3. **Card API** - Task/item management (5 endpoints + reposition + rebalance)
4. **TimeLog API** - Time tracking functionality (5 CRUD endpoints + start/finish/running/settings)
5. **Subtask API** - A checklist on each card (list, add, update, delete, reorder)

**Total Backend Deliverables:**
- 5 EF Core entity models with relationships (`Board`, `List`, `Card`, `Subtask`, `TimeLog`)
- 5 ASP.NET controllers, each backed by an injected service class and interface
- EF Core migrations tracking schema evolution (including the card `Position` ranking column, nullable `TimeEstimate`, the one-running-timer-per-card partial unique index, and dropping the unused `time_tracked` column)
- `.http` request file for manual endpoint testing
- xUnit test project (`backend-tests/`) covering all four services and all four controllers (via `WebApplicationFactory`) against an in-memory SQLite database

### Phase 2: Frontend Development (CURRENT)
**Framework:** React 19 (Vite)  
**Styling/Components:** MUI (Material UI)  
**Status:** Core Kanban experience is complete — board list, board detail, list and card CRUD, full drag-and-drop reordering (within and across columns), card editing, list renaming, and time tracking are implemented. The hardening sprint is complete: card rank rebalancing, per-feature loading/error states, and a Vitest suite covering the rank/duration utils and the data-owning hooks.

**Implemented so far:**
- Boards list and board detail pages (`react-router` routed)
- List columns: create, delete, inline click-to-edit rename, drag-and-drop reordering
- Cards: create (inline form with title + priority, keyboard shortcuts), delete, drag-and-drop reordering within a column and across columns
- Card detail dialog (`CardEditDialog`) with per-field saving for title, description, priority, and time estimate; the open card is kept in the URL (`/boards/:boardId?card=<id>`), so it can be linked to and stays open after a refresh
- Rank-based position encoding (`generateRank`) so client-assigned positions sort correctly against the backend's plain string ordering
- `@dnd-kit` integration with a shared `DragDropProvider`, type-scoped sortables (`list` vs `card`), and a `DragOverlay` (dragged lists render a clone of their cards) to avoid DOM-relocation conflicts with React's reconciliation
- Time tracking inside the card detail dialog: Start/Finish timers (server-stamped), live elapsed counter, per-entry durations and a card total, capped entries per card and a global cap on simultaneously running timers, and manual correction of an entry's start/finish times (inline `datetime-local` editor; finish after start, nothing in the future)
- Shared Dialog, outlined-input and Select styling lives in `theme.js` component overrides rather than per-component `sx`
- Per-feature loading/error states: the board name, list columns and cards each load independently with skeleton placeholders, and a failed load shows what failed with its own Retry (`LoadError`) instead of blanking the page; add-card controls stay hidden until a column's cards have loaded
- Failed drag persistence rolls back: a list reorder or card move the server rejects is restored to its pre-drag position, with the error shown in the affected column
- Server error messages reach the UI: `api.js` throws the backend envelope's `message` (e.g. which time-tracking limit a `409` hit), falling back to the HTTP status line, with the status code on `error.status`
- `CardEditDialog` is fully labelled and keyboard-reachable: the title is a real button (Tab, then Enter/Space opens the editor; focus returns after Enter/Escape), the dialog is named by the card title, and every field has an accessible name
- Vitest test suite for the shared HTTP client (`api.js`), the pure utils (`generateRank`, `formatDuration`, `priorityChipSx`) and the data-owning hooks (`useLists`, `useBoardCards`, `useCardTimeLogs`), with MSW standing in for the backend, and every component and page: `BoardsPage`, `BoardDetailPage`, the drag-and-drop columns and cards (`Lists`, `ListColumn`, `Cards`, `CardItem`), `LoadError`, `CardEditDialog` and `TimeLogSection` (React Testing Library)
- The board's icon buttons and inputs (`Add card`, `List options`, `Card options`, `Cancel`, `List name`, `Card title`, `Priority`) have accessible names, and each column is named by its list
- A list's title is keyboard-reachable (Tab, then Enter/Space to rename), and a failed card create keeps the typed title and priority for a retry


### Phase 3: AI Integration (FUTURE)
**Planned Technology:** Anthropic Claude API  
**Core Functionality:** Natural language command processing

### Phase 4: Deployment (PREPARED)
**Target Platform:** not chosen yet; the setup is portable  
**Database:** PostgreSQL (local for dev; the bundled `postgres:18` container or a managed Postgres in production)

Ready to deploy: Docker images for the API and the web front (Caddy, with automatic HTTPS), a Compose stack in `deploy/`, and a step-by-step guide in [`deploy/DEPLOYMENT.md`](deploy/DEPLOYMENT.md). Still to do: choose a host and domain, set up SMTP, and go live.

---

## Technology Stack

### Backend (Core Complete)
| Category | Technology | Version |
|----------|-----------|---------|
| Runtime | .NET | 10.0 |
| Framework | ASP.NET Core Web API | — |
| Database | PostgreSQL | — |
| ORM | Entity Framework Core | 10.0.5 |
| DB Driver | Npgsql.EntityFrameworkCore.PostgreSQL | 10.0.1 |
| API Testing | `.http` file (`NoBacklog.Api.http`) | — |
| Unit Testing | xUnit + EF Core Sqlite (in-memory) | 2.9.3 / 10.0.5 |

### Frontend (In Development)
| Category | Technology | Version |
|----------|-----------|---------|
| Framework | React | ^19.2.0 |
| Build Tool | Vite | ^7.3.1 |
| UI Library | MUI (Material UI) | ^6.4.0 |
| Routing | React Router | ^7.14.1 |
| Drag-and-Drop | `@dnd-kit` (react, abstract, helpers) | ^0.4.0 |
| Package Manager | pnpm | — |
| Lint/Format | Biome | ^1.9.4 |
| Unit Testing | Vitest + jsdom + React Testing Library | ^5.0.3 / ^30.1.2 / ^16.3.3 |
| API Mocking | MSW (Mock Service Worker) | ^3.0.2 |
| Browser Testing | Playwright | ^1.64.1 |
| Component Testing | `@testing-library/user-event` + `@testing-library/jest-dom` | ^14.6.7 / ^7.0.1 |

### Future Integrations
- **AI:** Anthropic Claude API
- **Deployment:** Docker (API and Caddy web images) with Docker Compose; host not chosen yet. See `deploy/DEPLOYMENT.md`
- **CI/CD:** GitHub Actions — CI in place (frontend lint, both test suites, the frontend build and both Docker images on every push); a deployment pipeline waits on the choice of host

---

## Project Structure
```
nobacklog/
├── deploy/
│   ├── compose.yaml               # Postgres + API + Caddy (web) on one machine
│   ├── .env.example               # the settings to fill in (copy to .env)
│   └── DEPLOYMENT.md              # the deploy guide
├── backend-dotnet/
│   ├── Dockerfile                 # the API image (no settings files copied in)
│   ├── Controllers/
│   │   ├── AuthController.cs      # register, login, logout, me
│   │   ├── AdminController.cs     # admin only: time-tracking limits, who is admin
│   │   ├── BoardsController.cs
│   │   ├── ListsController.cs
│   │   ├── CardsController.cs
│   │   ├── SubtasksController.cs
│   │   └── TimeLogsController.cs
│   ├── Models/
│   │   ├── AuthRequest.cs         # { email, password } for register/login
│   │   ├── Board.cs
│   │   ├── List.cs
│   │   ├── Card.cs
│   │   ├── Subtask.cs             # also SubtaskProgress, the board's done/total counts
│   │   ├── SubtaskRequests.cs     # create and partial-update bodies
│   │   ├── TimeLog.cs
│   │   ├── CardReorderRequest.cs
│   │   ├── CardUpdateRequest.cs   # partial-update DTO for PUT /cards/:id
│   │   ├── ListReorderItem.cs
│   │   ├── TimeLogStartRequest.cs
│   │   ├── RunningTimerSummary.cs
│   │   ├── Roles.cs               # the Admin role's name and fixed ID
│   │   ├── TimeTrackingSettings.cs # saved limits row + request bodies
│   │   └── TimeTrackingOptions.cs # MaxEntriesPerCard / MaxRunningTimers config defaults
│   ├── Json/
│   │   ├── TrimmingStringConverter.cs
│   │   └── UntrimmedStringConverter.cs  # opt-out for passwords
│   ├── Authorization/
│   │   └── AdminRequirement.cs    # "Admin" policy: role read from the database per request
│   ├── Services/
│   │   ├── Interfaces/           # IBoardService, IListService, ICardService, ISubtaskService, ITimeLogService, ITimeTrackingSettingsService
│   │   ├── CurrentUser.cs         # ICurrentUser: the signed-in user, for AppDbContext's filters
│   │   ├── BoardService.cs
│   │   ├── ListService.cs
│   │   ├── CardService.cs
│   │   ├── SubtaskService.cs
│   │   ├── TimeLogService.cs
│   │   └── TimeTrackingSettingsService.cs # saved limits, else config defaults
│   ├── Data/
│   │   └── AppDbContext.cs        # Identity tables + per-user query filters
│   ├── Migrations/                # EF Core schema migrations
│   ├── Program.cs                 # App entry point, DI, Identity + cookie auth, CORS, DbContext config
│   └── NoBacklog.Api.csproj
│
├── backend-tests/
│   ├── Infrastructure/
│   │   ├── TestDb.cs              # per-test in-memory SQLite database + seed helpers
│   │   ├── ApiFactory.cs          # in-memory API host (WebApplicationFactory) on that database
│   │   ├── TestAuthHandler.cs     # signs a request in as the user in its X-Test-User header
│   │   └── ApiAssert.cs           # response envelope assertions (incl. model-validation 400s)
│   ├── Controllers/               # HTTP-level tests, one class per controller, plus OwnershipTests
│   ├── Services/                  # BoardService, ListService, CardService, SubtaskService, TimeLogService, TimeTrackingSettingsService tests
│   └── NoBacklog.Api.Tests.csproj
│
└── frontend/
    └── src/
        ├── app/                    # main.jsx, routes.jsx, theme.js
        ├── test/                   # Vitest setup, MSW server, apiUrl + renderWithTheme helpers
        ├── pages/                  # BoardsPage, BoardDetailPage, LoginPage, RegisterPage, SettingsPage, NotFoundPage
        ├── features/
        │   ├── auth/                # api, AuthProvider + useAuth, RequireAuth guard, AuthForm, AccountMenu
        │   ├── admin/               # api, RequireAdmin guard, TimeTrackingSettingsForm, AdminUsers
        │   ├── boards/              # api, components, hooks
        │   ├── lists/               # api, components, hooks, constants
        │   ├── cards/               # api, components (incl. CardEditDialog), hooks, constants, rank.js
        │   ├── subtasks/            # api, useCardSubtasks, SubtaskSection (in the dialog), SubtaskProgress (on the board)
        │   └── timeLogs/            # api, components, hooks, utils
        └── shared/
            ├── api/                 # shared fetch client (api.js): cookie credentials, timeout, error envelope → Error, 401 listeners
            └── components/          # shared UI (FieldLabel, LoadError)
```

---

## API Architecture

### Hierarchical Data Model
```
Board (Dashboard/Workspace)
  ├── Name: string
  └── Lists[] ─┐
               │
         List (Column/Status)
           ├── Name: string
           ├── BoardId: int → Board
           ├── Position: string  (rank-based ordering)
           └── Cards[] ─┐
                        │
                  Card (Task/Item)
                    ├── Title: string
                    ├── Description: string?
                    ├── ListId: int → List
                    ├── Position: string  (rank-based ordering)
                    ├── Priority: enum[Low, Medium, High]
                    ├── TimeEstimate: string? (free text, max 50)
                    ├── Subtasks[]  (Title max 500, IsDone, Position: int, reorderable; deleted with the card)
                    └── TimeLogs[] ─┐
                                    │
                              TimeLog (Work Log Entry)
                                ├── CardId: int → Card
                                ├── StartTime: DateTime
                                ├── EndTime: DateTime? (nullable)
                                └── Duration: long (ms, computed on finish)
```

### Validation Strategy
**Two-Tier Validation Pattern** (applied consistently across controllers):

1. **Field Validation**
   - Required field presence checks
   - Empty/whitespace string detection
   - Business rule validation (e.g. reorder payload cannot be empty)

2. **Reference Validation**
   - Parent resource existence verification at the service layer
   - Missing references raise `KeyNotFoundException`, caught by the controller and returned as `404`

**Example (Card Reposition):**
```csharp
// Tier 1: Field Validation
if (request.ListId == 0)
    return BadRequest(...); // malformed/missing field
if (string.IsNullOrWhiteSpace(request.Position))
    return BadRequest(...);

// Tier 2: Reference Validation (in the service layer)
// RepositionCardAsync throws KeyNotFoundException if the card or
// destination list doesn't exist — caught by the controller as 404.
```

### Ordering Strategy
Lists and Cards both carry a string `Position` field. The backend orders by a plain `OrderBy(x => x.Position)`; the frontend generates fixed-width, zero-padded rank strings (see [`rank.js`](frontend/src/features/cards/utils/rank.js)) so a lexicographic string sort is equivalent to a numeric one. New positions are computed client-side as the midpoint between two neighboring ranks, which supports append and insert-between without a server round trip to compute the value. When no integer rank is left between two neighbors (or an append would overflow the 8-digit width), `generateRank` returns `null` and the client sends the list's intended card order to `PATCH /lists/:listId/cards/rebalance`. The server then rewrites every rank in that list 1000 apart in a single transaction. A card coming from another list is moved in by the same call, so a cross-list drop that exhausts a gap is persisted in one request.

---

## API Endpoints

### Base URL
```
Dev:        http://localhost:5000/api
Production: https://<your domain>/api (same origin as the frontend, through Caddy)
```

### Auth Endpoints
```
GET    /auth/sign-up    - Whether accounts can be created ({ mode, invite }; ?invite=TOKEN fills invite with { email } when the token is usable)
POST   /auth/register   - Create an account and sign it in (body: { email, password, invite? }; 409 if the email is taken, 403 if the sign-up policy refuses)
POST   /auth/login      - Sign in (body: { email, password }; 401 on a wrong password, and after 5 failures the account locks for 5 minutes)
POST   /auth/logout     - Sign out
GET    /auth/me         - The signed-in user ({ email, isAdmin }); 401 when signed out
POST   /auth/change-password - Change the signed-in user's password (body: { currentPassword, newPassword }; 400 if the current one is wrong); signs out the account's other sessions
POST   /auth/delete-account  - Delete the signed-in user's account and all their boards (body: { password }; 400 if it is wrong, 409 for the only admin); signs out every session
POST   /auth/forgot-password - Email a reset link (body: { email }); the same answer whether or not an account has the email
POST   /auth/reset-password  - Set a new password from the link (body: { userId, token, newPassword }; 400 for an invalid, used or expired link); signs out every session and lifts a lockout
```
Accounts are ASP.NET Identity users in Postgres; the session is an HttpOnly, SameSite=Lax cookie (`nobacklog.auth`, 14 days, sliding). Passwords need at least 8 characters and no particular character classes.

**Sign-up policy.** An admin chooses who can create an account: `Open` (anyone, the default), `InviteOnly` (only with an invite link for that email) or `Closed` (nobody, invite links included). The very first account is always allowed, so a new installation can get its admin. An invite is a single-use link (`/register?invite=TOKEN`) for one email that lasts 7 days; only a SHA-256 hash of the token is stored, so the link is shown once, to the admin who made it. Making another invite for the same email replaces the old link. Existing accounts sign in whatever the mode.

**Passwords and email.** A signed-in user changes their password from the account menu; anyone can ask for a reset link from the sign-in page ("Forgot password?"). Reset links work once, for 1 hour. Every request re-checks the session cookie's security stamp, so a change or reset signs out the account's other sessions at once. Emails are plain text through `EmailService`: with no `Email:Smtp:Host` configured they are written as `.eml` files to `backend-dotnet/emails/` (gitignored; open one in a mail app or text editor), so development needs no mail account. Settings, all optional:

| Key | Default | Meaning |
| --- | --- | --- |
| `Email:From` | `noBacklog <no-reply@nobacklog.local>` | Sender |
| `Email:LinkBaseUrl` | `http://localhost:5173` | The frontend's address, for links in emails |
| `Email:PickupDirectory` | `emails` | Folder for `.eml` files while no SMTP host is set |
| `Email:Smtp:Host`, `Port`, `EnableSsl`, `Username`, `Password` | empty, 587, true | Send through this SMTP server instead (set at deployment) |

Every other endpoint requires a signed-in user and answers `401` in the usual envelope otherwise. Each board belongs to the user who created it, and a user only sees and changes their own boards and the lists, cards and time logs under them; anything else answers `404`, as if it didn't exist (global query filters in `AppDbContext`). Boards created before accounts existed belong to the **first account registered**.

### Admin Endpoints
```
PUT    /admin/settings/time-tracking - Save the time-tracking limits for everyone (body: { maxEntriesPerCard: 1–100, maxRunningTimers: 1–20 })
GET    /admin/settings/sign-up       - The saved sign-up mode ({ mode }: Open, InviteOnly or Closed)
PUT    /admin/settings/sign-up       - Save the sign-up mode (body: { mode })
GET    /admin/invites                - Pending invites, newest first ({ id, email, createdAt, expiresAt }[]; never the token)
POST   /admin/invites                - Make an invite (body: { email }; 201 with the token, shown only here; 409 if an account has the email)
DELETE /admin/invites/:id            - Revoke a pending invite (404 if there is none)
GET    /admin/users                  - Every account by email ({ id, email, isAdmin, boardCount }[])
PUT    /admin/users/:id/admin        - Grant or revoke the Admin role (body: { isAdmin }; 409 for the last admin, 404 for an unknown user)
DELETE /admin/users/:id              - Remove an account and all its boards (404 for an unknown user, 409 for your own)
```
One app-wide role, **Admin**. The first account registered becomes the admin (more precisely, any account that registers while there is no admin), and admins grant or revoke it for others on the frontend's `/settings` page, reached from the account menu. There is always at least one admin. These routes answer `401` signed out and `403` for a signed-in user who isn't an admin. The role is read from the database on each request, not from the cookie, so a grant or revoke applies at once.

**Removing accounts.** An admin removes someone from the accounts list on `/settings`; anyone deletes their own account from the account menu, which asks for their password. Either way the account's boards, lists, cards, subtasks and time entries go with it, along with any invite for that email, and its open sessions end at once. It can't be undone. The last admin can't be removed: deletions run one at a time (`AccountService` locks the Admin role's row), so two admins removing each other can't leave the site without one.

The frontend sends the cookie cross-origin, so CORS allows credentials for listed origins only: `Cors:AllowedOrigins` in `appsettings*.json` (default `http://localhost:5173`). Add the LAN address there to test from a phone.

### Board Endpoints
```
GET    /boards          - Get all boards
POST   /boards          - Create new board
GET    /boards/:id      - Get board by ID
PUT    /boards/:id      - Update board
DELETE /boards/:id      - Delete board
```

### List Endpoints
```
GET    /lists            - Get all lists (optional: ?boardId=xxx)
POST   /lists            - Create new list
GET    /lists/:id        - Get list by ID
PUT    /lists/:id        - Update list
DELETE /lists/:id        - Delete list
PATCH  /lists/reorder    - Persist a new list order (body: ordered array of list IDs; an unknown ID → 404, nothing moved)
```

### Card Endpoints
```
GET    /cards             - Get all cards (optional: ?listId=xxx or ?boardId=xxx)
POST   /cards             - Create new card
GET    /cards/:id         - Get card by ID
PUT    /cards/:id         - Update card
DELETE /cards/:id         - Delete card
PATCH  /cards/:id/reorder - Reposition a card (body: { listId, position })
PATCH  /lists/:listId/cards/rebalance - Re-space every card rank in a list (body: ordered array of card IDs; 409 if a card in the list is missing)
```

### Subtask Endpoints
```
GET    /subtasks?cardId=xxx - A card's subtasks, in the order they were added (cardId required)
POST   /subtasks            - Add a subtask to the end of a card's checklist (body: { cardId, title })
PUT    /subtasks/:id        - Rename and/or tick a subtask (body: { title?, isDone? }; omitted = unchanged)
DELETE /subtasks/:id        - Delete a subtask
PATCH  /cards/:cardId/subtasks/reorder - Put a card's subtasks in a new order (body: every one of its subtask IDs, in order; 409 if one is missing or from another card)
```
`GET /cards` carries each card's `subtaskProgress: { done, total }` for the board, only on cards that have subtasks.

### TimeLog Endpoints
```
GET    /timelogs        - Get all time logs (optional: ?cardId=xxx)
POST   /timelogs            - Create new time log
POST   /timelogs/start      - Start a timer on a card (body: { cardId }; server stamps start time)
POST   /timelogs/:id/finish - Finish a running timer (server stamps end time, computes duration in ms)
GET    /timelogs/running    - Every running timer across the user's cards ({ id, cardId, cardTitle, startTime }[])
GET    /timelogs/settings   - The time-tracking limits in effect ({ maxEntriesPerCard, maxRunningTimers }); any signed-in user
GET    /timelogs/:id        - Get time log by ID
PUT    /timelogs/:id        - Correct a time log's startTime/endTime (omitted = unchanged; end must follow start, no future times, a running entry's end can't be set)
DELETE /timelogs/:id        - Delete time log
```
Time-tracking rules (each returns `409 Conflict` when violated):
- A card may have **one running timer** at a time. The database enforces this too (partial unique index `ix_time_logs_card_id_running` on `card_id WHERE end_time IS NULL`), so two concurrent starts can't both succeed; the loser gets the same 409.
- A card stores at most `TimeTracking:MaxEntriesPerCard` entries, running included (**default 5**).
- At most `TimeTracking:MaxRunningTimers` timers may run at once across **all of one user's** cards (**default 2**).

An admin changes both limits on the settings page (`PUT /admin/settings/time-tracking`), and the saved values apply to everyone at once, stored in the single-row `time_tracking_settings` table. Lowering a limit deletes nothing: entries and timers already over it stay, and only new ones are refused. Until an admin first saves, the limits come from config, which can be overridden in `appsettings*.json`:
```json
"TimeTracking": { "MaxEntriesPerCard": 3, "MaxRunningTimers": 5 }
```

---

## Response Format

### Success Response
```json
{
  "success": true,
  "message": "Resource successfully created/updated/deleted",
  "data": { /* resource object */ }
}
```

### Error Response
```json
{
  "success": false,
  "message": "Descriptive error message"
}
```

Requests rejected by model validation before a controller runs (`[Required]`, `[MaxLength]`, unreadable JSON, unknown enum values, a non-numeric `{id}`) use the same envelope with a per-field `errors` object added (`Json/ValidationErrorEnvelope.cs`):
```json
{
  "success": false,
  "message": "Board name is required.",
  "errors": { "Name": ["Board name is required."] }
}
```

### HTTP Status Codes
- `200` - Success (GET, PUT, DELETE, PATCH)
- `201` - Created (POST)
- `400` - Validation Error (client error)
- `401` - Not signed in (or a wrong password on login)
- `403` - Signed in, but not an admin (admin routes)
- `404` - Resource Not Found (including another user's resources)
- `409` - Conflict (time-tracking limits, removing the last admin)
- `500` - Server Error (unhandled)

---

## Testing Approach

### Testing Philosophy
**QA-Driven Development:** Leveraging ISTQB Foundation Level principles — positive/negative cases, boundary value analysis, equivalence partitioning, reference integrity testing.

### Backend (xUnit)
`backend-tests/` holds an xUnit project with two layers: `Services/` exercises every service class directly (`BoardService`, `ListService`, `CardService`, `TimeLogService`), and `Controllers/` sends real HTTP requests through the whole API. No database server or Docker is needed for these two layers (the optional Postgres run below does use Docker):

```bash
dotnet test backend-tests
```

- **Database:** each test gets its own in-memory SQLite database (`Infrastructure/TestDb.cs`), created from the EF model with `EnsureCreated()`. SQLite was chosen over EF's InMemory provider because it's a real relational engine, so foreign keys and `ON DELETE CASCADE` are actually enforced.
- **Assertions read back through a fresh `DbContext`**, so they check what was persisted rather than the change tracker's in-memory copy.
- **Coverage focus:** reference-integrity errors (unknown parent IDs), not-found paths, partial-update semantics (card/list `PUT`), cascade deletes, ordering and tie-breaks, and boundary values for the time-tracking limits (one below / at `MaxEntriesPerCard` and `MaxRunningTimers`).
- **Controller tests:** `Infrastructure/ApiFactory.cs` hosts the real app (`Program.cs`: routing, `[ApiController]` model validation, JSON options, controllers, services) in memory with `WebApplicationFactory<Program>`, swapping Postgres for the test's SQLite database and overriding the time-tracking limits through configuration. Seeding and read-back go through the same `TestDb` helpers. They cover the `{ success, message, data }` envelope, the controllers' own 400 checks, the exception mapping (`KeyNotFoundException` → 404, `ArgumentException` → 400, `InvalidOperationException` → 409), route constraints, enum-as-string JSON and inbound trimming.
- **Two sources of 400:** a controller's own checks (e.g. `listId` missing, blank `PUT` title) and anything `[ApiController]` rejects before the action runs (blank or whitespace names, which trim to `""` and fail `[Required]`; `[MaxLength]`; malformed JSON; unknown enum values; a non-numeric `{id}`). Both return the `{ success, message }` envelope; the second also carries `errors` and is checked with `ApiAssert.ValidationFailure`.
- **Signing in:** `ApiFactory.CreateOwnerClient()` acts as the user who owns everything `TestDb` seeds, through a test-only authentication scheme (`TestAuthHandler`). `AuthControllerTests` use plain clients instead and go through the real Identity cookie; `OwnershipTests` check that another user's boards, lists, cards and time logs are all 404 and untouched. `AdminControllerTests` seed admins with `TestDb.AddAdmin`/`MakeAdmin` and check the 403s, the limit ranges, and that a grant or revoke applies on the very next request.
- **Postgres run (optional locally, required in CI):** SQLite orders strings with a binary collation, while Postgres uses the database collation. `Postgres/PostgresOrderingTests.cs` closes that gap: it starts a throwaway `postgres:18` container (Debian, `en_US.utf8`) with Testcontainers, applies every migration, and checks that card ranks, and the ranks a rebalance writes, come back in plain string order. It needs Docker; without it the three tests are skipped, so `dotnet test` still runs anywhere. CI sets `NOBACKLOG_REQUIRE_POSTGRES=1`, which turns a missing Docker into a failure instead.

### Frontend (Vitest)
Test files sit next to the code they cover (`rank.js` → `rank.test.js`). No backend or database is needed:

```bash
cd frontend
pnpm test            # run once
pnpm test:watch      # re-run affected tests on save
pnpm test:coverage   # coverage report (text + coverage/index.html); fails below the thresholds
```

- **Runner:** Vitest, configured in `vite.config.js` so tests go through the same transform pipeline as the app. `globals` is off — tests import `describe`/`it`/`expect` explicitly, so `src/test/setup.js` calls Testing Library's `cleanup()` itself.
- **Backend stand-in:** MSW (`src/test/server.js`) intercepts `fetch`, so the real `api.js` and service modules run in every hook test: URLs, verbs, request bodies and error conversion are all exercised. The server starts with no handlers; each test declares exactly the endpoints it expects with `server.use(...)`, and any undeclared request fails the test (`onUnhandledRequest: 'error'`).
- **Components** render through `renderWithTheme` (`src/test/render.jsx`), which wraps them in the app's `ThemeProvider` (their `sx` callbacks read custom palette tokens MUI's default theme lacks) and returns a `user-event` session (`delay: null`, so typing doesn't wait a timer tick per keystroke). Elements are queried role-first (`getByRole('button', { name: 'Save' })`), then label/placeholder/text — never MUI class names. `jest-dom` matchers (`toBeDisabled`, `toHaveValue`, …) are registered in `setup.js`.
- **Hooks** are driven with `renderHook` / `waitFor` / `act`. Error assertions match the exact message (e.g. `HTTP error: 500 Internal Server Error`), because an unmatched handler also produces an error (`TypeError: fetch failed`) and a vague assertion would pass for the wrong reason.
- **Coverage focus:** rank boundaries (`RANK_MAX`, exhausted gaps) plus a repeated-bisection test asserting *string* sort order; duration rollovers and the negative clamp; for each hook, load → error → reload transitions, a stale-response guard, every mutation's success and rejection, the rebalance-before-create path, and rollback of a rejected drag. For components (`LoadError`, `CardEditDialog`, `TimeLogSection`): each optimistic edit's revert on failure, Save/Discard dirty-tracking and in-flight states, Escape cancelling a title edit (or a time-entry edit) without closing the dialog, the time-entry editor's validation (finish after start, no future or blank times) and sending only the changed field, the Start button and limit captions at each cap's boundary, and the live elapsed counter (fake `setInterval`/`Date` only). For pages and the drag-and-drop components: `BoardsPage`'s links resolve through a memory router; `BoardDetailPage` loads the board name, lists and cards independently (each with its own error and Retry, and no cards banner until the lists are on screen) and merges the card's priority into every dialog save, applies a same-list card hover live but holds a cross-list one until the drop, and keeps the open card in `?card=<id>` (deep link, refresh, stale/malformed ids dropped, kept through a failed load); `ListColumn`'s rename (Enter, blur, Escape, blank/unchanged, optimistic name settling) and add-card form (Shift+Enter, L/M/H outside the title, focus-leave closing that ignores the priority dropdown); `Lists`' per-column slicing and error scoping; `CardItem`'s click-to-open and moved-press rejection.
- **Drag-and-drop:** jsdom has no layout, so dnd-kit can't resolve a real pointer drag. `BoardDetailPage.test.jsx` wraps `DragDropProvider` to reach the handlers the page passes it, and calls `onDragStart`/`onDragOver`/`onDragEnd` with synthetic events shaped like dnd-kit's. It asserts on the rendered order and on the request each drop sends: list reorder and its rollback, same-list and cross-list card moves (onto a card, into an empty column, below the last card), the rebalance when ranks are exhausted, the rejected-move rollback, and cancelled drags. The real provider still renders, so every `useSortable`/`useDroppable` registration runs. `setup.js` stubs `ResizeObserver`, which `@dnd-kit/dom` constructs on import.
- **Queries on the board:** dnd-kit gives each draggable `role="button"` with `aria-roledescription="draggable"`, so a column isn't a `region` and a card isn't a `listitem`. Columns are found by their name (`getByLabelText('To Do', { selector: 'section' })`) and cards by their title text.
- **HTTP client:** `api.test.js` covers the error envelope's `message`, the status-line fallback for empty, non-JSON and blank-message bodies, and the 5000 ms timeout. For the timeout, MSW holds the response with `delay('infinite')` while only `setTimeout`/`clearTimeout` are faked.
- **Mutation-checked:** while writing the suite, deliberate bugs were injected into each module under test to confirm a test fails for each one. One known exception: `ListColumn`'s Escape resets the title draft in case the field's unmount also fires a `blur`, which jsdom never does.
- **Coverage thresholds:** `vite.config.js` fails `pnpm test:coverage` when project-wide coverage drops below 94% statements, 88% branches, 95% functions or 95% lines, about a point under the figures measured on 2026-10-27 (95.7 / 89.2 / 96.0 / 96.3%). Raise them as coverage grows.
- **Not covered:** `main.jsx` (app bootstrap). `routes.test.jsx` mounts the real route table in a memory router to check the `/` redirect and the not-found page. Real pointer and keyboard drags are covered by the browser tests below.

### Browser (Playwright)
Real drags in Chromium, in `frontend/e2e/`. Playwright starts its own Vite dev server on port 5199, and the API is stubbed per test (`e2e/support/board.js`), so no backend or database is needed:

```bash
cd frontend
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

- **Why a browser:** jsdom has no layout, so the Vitest suite can only call the drag handlers with synthetic events. These tests check that a gesture on the rendered board activates a drag, collides with the right target, and ends in the expected order and request.
- **Pointer drags:** list reorder (including that the columns really moved on screen), same-list and cross-list card moves, a drop into an empty column, a cross-list hover held until the drop, Escape cancelling either kind of drag, and rollback with the server's message when the save fails. Cards and columns both drag on press and move; a click on a card that doesn't move opens it instead.
- **Keyboard drags:** Space to lift, arrow keys to move, Space to drop or Escape to cancel, for list reorder, same-list card moves, and card moves into the next list (above its first card or below its last) and into an empty one. A key is followed by a short pause, because dnd-kit finishes a keyboard step asynchronously.
- **Fixture:** card 3 shares its numeric id with list 3 on purpose, to guard the `list-`/`card-` id prefixes against the registry collision described in `ListColumn.jsx`.
- **Mutation-checked:** committing cross-list hovers live fails the hold-until-drop test, and removing the column's `KeyboardSensor` fails the keyboard list tests.
- **Not covered:** the stubbed API returns nothing from a write, so persistence itself rests on the backend's controller tests. Touch gestures and browsers other than Chromium aren't run.

### Continuous Integration
`.github/workflows/ci.yml` runs on every push (and on demand from the Actions tab), as three parallel jobs:

- **Backend:** `dotnet test backend-tests` on .NET 10.
- **Frontend:** `pnpm install --frozen-lockfile`, `pnpm lint` (Biome: formatting and lint rules), `pnpm test:coverage` (fails under the coverage thresholds), then `pnpm build`. pnpm's version comes from `packageManager` in `frontend/package.json`.
- **E2E:** `pnpm exec playwright install --with-deps chromium`, then `pnpm test:e2e`, with one retry and the report uploaded as an artifact on failure.

A newer push to the same branch cancels the run it supersedes. `frontend/.gitattributes` checks the frontend out with LF line endings, so `pnpm lint` passes on Windows exactly as it does in CI; run `pnpm format` (or `pnpm biome check --write .`) to fix formatting locally.

---

## Established Code Patterns

### Controller Pattern
```csharp
[HttpPost]
public async Task<IActionResult> Create([FromBody] Resource resource)
{
    // 1. Field validation
    if (string.IsNullOrWhiteSpace(resource.Name))
        return BadRequest(new { success = false, message = "Name is required." });

    try
    {
        // 2. Service call — reference validation happens here,
        //    throwing KeyNotFoundException if a parent doesn't exist.
        var created = await _resourceService.CreateResourceAsync(resource);
        return CreatedAtAction(nameof(GetById), new { id = created.Id },
            new { success = true, message = "Resource successfully created.", data = created });
    }
    catch (KeyNotFoundException ex)
    {
        return NotFound(new { success = false, message = ex.Message });
    }
}
```

### Service Pattern
- Each resource has an `I{Resource}Service` interface and a `{Resource}Service` implementation, registered as scoped DI services in `Program.cs`.
- Services own EF Core queries (`AppDbContext`), reference-existence checks, and business rules (e.g. rank reordering, duration calculation).

### Frontend Feature-Folder Pattern
- Each domain (`boards`, `lists`, `cards`, `timeLogs`) owns its own `api/`, `components/`, and `hooks/` subfolders, with an `index.js` barrel export.
- Pages (`src/pages/`) compose feature hooks and components; they do not fetch data directly.
- Card state is lifted to the board level (`useBoardCards` in `BoardDetailPage`) so a single drag handler can see both the source and destination list when a card moves across columns.

---

## Getting Started

### Prerequisites
- .NET SDK 10.0+
- Node.js 22.12+ (Vitest 5 requirement; CI uses Node 24) and pnpm 9 (pinned via `packageManager`; `npm install` is blocked)
- PostgreSQL (local instance, or a hosted connection string)
- Git
- Code editor (VS Code / Rider recommended)

### Installation

1. **Clone the repository**
```bash
git clone <repository-url>
cd nobacklog
```

2. **Configure the backend**
```bash
cd backend-dotnet
# Create appsettings.Development.json (gitignored) with a PostgreSQL
# connection string under ConnectionStrings:DefaultConnection
dotnet restore
dotnet ef database update
```

3. **Configure the frontend**
```bash
cd frontend
pnpm install
```

4. **Start both dev servers** — see [Running the App](#running-the-app) below.

5. **Verify the API is running**
```bash
# Should return: { "message": "NoBacklog API is running..." }
curl http://localhost:5000/
```

---

## Running the App

| | Frontend | Backend | Database |
|---|---|---|---|
| **Dev** | `http://localhost:5173` | `http://localhost:5000` | `nobacklog` |

```bash
# Terminal 1 — backend (from backend-dotnet/)
dotnet run --launch-profile http

# Terminal 2 — frontend (from frontend/)
pnpm dev
```

`.claude/launch.json` defines the same two servers (`frontend`, `backend`) for Claude Code's preview tools.

---

## Learning Resources

### Backend References
- [ASP.NET Core Documentation](https://learn.microsoft.com/en-us/aspnet/core/)
- [Entity Framework Core Documentation](https://learn.microsoft.com/en-us/ef/core/)
- [Npgsql Documentation](https://www.npgsql.org/efcore/)
- [PostgreSQL Manual](https://www.postgresql.org/docs/)

### Frontend References
- [React Documentation](https://react.dev/learn)
- [MUI Documentation](https://mui.com/material-ui/getting-started/)
- [@dnd-kit Documentation](https://next.dndkit.com/)
- [React Router Documentation](https://reactrouter.com/)

### Testing References
- [ISTQB Syllabus](https://www.istqb.org/certifications/certified-tester-foundation-level)
- [xUnit Documentation](https://xunit.net/)
- [Vitest Documentation](https://vitest.dev/guide/)
- [MSW Documentation](https://mswjs.io/docs/)
- [Playwright Documentation](https://playwright.dev/docs/intro)
- [React Testing Library — `renderHook`](https://testing-library.com/docs/react-testing-library/api/#renderhook)

---

## Development Roadmap

Detailed progress by work item, with the commits behind each one, is kept in the maintainer's private project notes.

### Completed
- [x] Backend API architecture design (ASP.NET Core + EF Core + PostgreSQL)
- [x] Database schema modeling + migrations
- [x] Board API implementation
- [x] List API implementation (+ reorder endpoint)
- [x] Card API implementation (+ reposition endpoint, rank-based ordering)
- [x] TimeLog API implementation
- [x] React project initialization (Vite, MUI, React Router)
- [x] API client setup
- [x] Board list + board detail pages
- [x] List column CRUD (create, delete) + drag-and-drop reordering
- [x] Card CRUD (create, delete) + drag-and-drop reordering, including cross-list moves

### Previous Sprint: Core UI Completeness (Complete)
- [x] Card detail view / editing (title, description, priority)
- [x] List renaming
- [x] Time tracking UI (start/finish/delete in the card detail dialog; per-card entry cap + global running-timer cap)
- [x] Automated backend test project (xUnit against the service layer, in-memory SQLite)

### Follow-ups from card editing
- [x] Sync the open card editor to a `?card=<id>` URL param (deep-linkable, survives refresh)
- [x] Dedupe the priority-chip colour lookup shared by `CardItem` and `CardPreview` (`priorityChipSx`)
- [x] Add `theme.js` component overrides for MUI `Dialog`/form controls instead of local `sx` fixes

### Follow-ups from time tracking
- [x] Manual editing of a time entry's start/finish times
- [x] Settings UI for `MaxEntriesPerCard` / `MaxRunningTimers`: an app-wide Admin role (first account; admins grant it to others) and an admin-only `/settings` page that saves the limits to the database (migration `AddRolesAndTimeTrackingSettings`, which also made the existing first account the admin)
- [x] DB-level guard for one running timer per card (partial unique index on `card_id WHERE end_time IS NULL`); a start that loses the race to a concurrent one gets the usual 409
- [x] Decide the fate of the unused `Card.TimeTracked` column (sync from logs or drop): dropped. It was meant as a cached per-card total of logged time, but nothing ever wrote it, and the UI sums the time-log entries instead (migration `DropCardTimeTracked`)
- [x] Surface the server's error `message` in `api.js` instead of the generic `HTTP error: 409`

### Follow-ups from backend tests
- [x] Controller-level integration tests (`WebApplicationFactory`): validation 400s, 404/409 mapping, response envelope
- [x] `GET /api/cards/:id` and `GET /api/timelogs/:id` returned 500: the `Include()`d parent got the entity back through EF's relationship fixup (`Card.List.Cards → Card…`) and serialization threw on the cycle. `Program.cs` now sets `ReferenceHandler.IgnoreCycles`, which writes that back-reference as `null`
- [x] Return model-validation 400s in the `{ success, message }` envelope (`InvalidModelStateResponseFactory`), so `api.js` shows e.g. "Board name is required." instead of the status line. The `[Required]`/`[MaxLength]` attributes carry the same wording as the controllers' own checks; those blank-name checks on board/list/card create stay as a backstop but aren't reachable through model binding
- [x] `PATCH /api/lists/reorder` silently skipped unknown list IDs, so its `KeyNotFoundException` → 404 branch never ran. An unknown ID now returns 404 and no list is moved
- Optional Postgres Testcontainers run: moved to [Next release](#next-release)
- [x] Run `dotnet test` in CI (GitHub Actions)

### Previous Sprint: Hardening (Complete)
- [x] Rank rebalancing when a position gap is exhausted (`PATCH /lists/:listId/cards/rebalance`)
- [x] Per-feature loading/error states (board name, lists and cards load and retry independently; failed drag persists roll back)
- [x] Frontend test coverage (Vitest + MSW: rank/duration utils and the `useLists`, `useBoardCards`, `useCardTimeLogs` hooks)

### Follow-ups from frontend tests
- [x] Component tests with React Testing Library (`CardEditDialog`, `TimeLogSection`, `LoadError`)
- [x] Tests for pages (`BoardsPage`, `BoardDetailPage`) and the drag-and-drop components (`ListColumn`, `CardItem`, `Lists`, `Cards`)
- [x] `BoardDetailPage`'s `onDragOver` looked the dragged card up by its dnd-kit id (`card-3`) instead of its numeric id, so its "only commit same-list hovers" guard never fired and cross-list hovers were applied live too (see its comment for the ghost-card bug the guard prevents)
- [x] A failed card create clears the add-card title (`submitCreateCard` resolves after recording the error), unlike the add-list form, which keeps the name for a retry. `submitCreateCard` now resolves to whether the card was created, and the form keeps the title and priority on failure
- [x] The list title is click-only: make it keyboard-reachable like `CardEditDialog`'s title. It's a focusable `role="button"` (Enter/Space opens the editor, focus returns after Enter/Escape) rather than a real `<button>`, so pointer drags can still start on it
- [x] Browser-level drag-and-drop tests (Playwright): real pointer and keyboard drags
- [x] Cards drag on press and move, like list columns, instead of click-then-press-again. A click still opens the card, now without the 200ms wait for a second press. Touch holds 250ms before dragging so a swipe still scrolls
- [x] Keyboard ArrowDown from the last card of another list jumped back to the card's original list, so a card couldn't be placed below that last card. ArrowUp/ArrowDown now only consider targets in the column the card is over (a line in `patches/@dnd-kit__dom@0.4.0.patch`, in dnd-kit's `SortableKeyboardPlugin`)
- [x] Accessibility gaps found while testing `CardEditDialog`: the time-estimate and description fields have no accessible name (`FieldLabel` isn't a `<label>`), the title isn't keyboard-reachable and its input has no name, and the dialog has no accessible name (`aria-labelledby`)
- [x] Test `api.js`'s timeout path (fake timers + MSW), alongside the server-error-message follow-up
- [x] Remove the unused `useCards` hook (superseded by `useBoardCards`, still exported from `features/cards/index.js`)
- [x] Check whether `useCardTimeLogs` should clear its state when `cardId` becomes null. Not needed: `TimeLogSection` only mounts while the dialog has a card, so closing it unmounts the hook
- [x] Run `pnpm test` in CI alongside `dotnet test`
- [x] Project-wide Biome cleanup (`pnpm lint` reports pre-existing errors in files outside the test suite), then add `pnpm lint` to CI
- [x] Add coverage thresholds once components are tested (enforced in CI via `pnpm test:coverage`)

### Follow-ups from press-and-drag cards
- [x] Test card press-and-drag on a phone (needs the dev server reachable on the LAN, or a deployment). Passed on a real phone over the LAN on 2026-12-07
- [x] Fix the flaky `TimeLogSection` "disables every action while one request is in flight" test. It raced the running-list refresh that follows a finish; the test now holds that refresh and waits for Start to be enabled (the "finish" test had the same race)
- [x] Redirect `/` to `/boards` and add a not-found page (the site root showed React Router's 404 error page). Any unmatched URL now shows `NotFoundPage` with a link back to the boards

### Requests from the task board
- [x] Navigation from a board back to the boards list: the back arrow in the board header (part of the mobile work)
- [x] Keyboard-only card creation: Enter in the title moves to the priority, choosing a priority with Enter moves to the Add button, and Enter there creates the card. Found on the way: clicking Add closed the form instead of keeping it open for the next card, because the button disabled itself while focused and focus fell out of the form. It is now marked busy with `aria-disabled` instead
- [x] Enter saves a card's description; Ctrl/Cmd+Enter or Shift+Enter adds a new line
- [x] Card titles are no longer held to 100 characters: the cap is 2000, only to stop absurd payloads. The dialog's title editor wraps, and titles on the board stop after six lines with an ellipsis
- [x] Remove the "(Shift+↵)" hint from the add-card form's Add button: it now just says "Add" and fits on one line. Shift+Enter still submits the form
- [x] Subtasks: a checklist on each card, with a progress percentage. Add with Enter, tick, rename and delete in the card dialog; the board shows each card's count, a row of rectangles (one per subtask, filled for each one done) and the percentage, which turn green when every subtask is done
- [x] Reorder a card's subtasks by dragging each one by its grip, with the mouse, touch or keyboard (Space to pick up, arrows to move, Space to drop, Escape to cancel without closing the dialog)
- [x] Escape cancels card creation in the add-card form and hands focus back to the column's "Add card" button. With the priority menu open, Escape closes just the menu first
- [x] A long subtask list scrolls inside the card dialog (about six rows) instead of stretching it; the progress row and the add field stay in view, and the list scrolls to a newly added subtask
- [x] After Enter saves a card's description, the field lets go of focus so the edit reads as finished. A failed save keeps focus for a retry

### Next release
- [x] Optional Postgres Testcontainers run to verify `Position` ordering under the real collation: ranks sort in string order under `en_US.utf8`, and every migration applies on Postgres 18
- [x] Sign-up policy: an admin chooses whether new accounts are open, invite-only or closed, and makes single-use invite links on `/settings` (migration `AddSignUpPolicy`)
- [x] Change password, and reset a forgotten one by email: single-use, 1-hour links; emails written to a local folder until an SMTP host is configured

- [x] Remove accounts: an admin removes someone on `/settings`, and anyone deletes their own account from the account menu, with everything they own; the last admin can't be removed

### Future Features
- [x] User authentication: email-and-password accounts (ASP.NET Identity, cookie session), sign-in and create-account pages, an account menu with sign-out, and boards owned by their creator
- [ ] AI command processing
- [ ] Deployment to production
  - [x] Prepared: API and web Docker images, a Compose stack with automatic HTTPS (Caddy), production settings (persistent cookie keys, migrations on startup, forwarded headers, `/health`), CI building both images, and `deploy/DEPLOYMENT.md`. Checked end to end in Docker on 2026-12-11
  - [ ] Choose a host and domain, configure SMTP, go live
- [x] Mobile responsiveness optimization: the boards page has side padding, a board has a back arrow to the boards list and its name stays on one line, the board fits under a phone's address bar (`100dvh`), and the card dialog fills the screen below 600px. Time-entry rows wrap instead of squeezing the times onto four lines. Found on the way: every dialog was cut off when taller than the screen, because the theme's `overflow: hidden` overrode MUI's `overflowY: auto`
- [ ] Real-time updates

---

## Development Principles

### Code Quality
- **DRY (Don't Repeat Yourself):** Reusable patterns across all APIs and frontend features
- **Separation of Concerns:** Clear model/service/controller boundaries on the backend; clear data/hooks/components boundaries on the frontend
- **Consistent Naming:** Descriptive, conventional variable/function names
- **Error Handling:** Field validation at the controller, reference validation at the service layer, surfaced as typed HTTP responses

### QA Mindset Applied to Development
- Boundary value testing during validation design
- Equivalence partitioning for error scenarios
- Edge case consideration (null values, empty strings, invalid references, exhausted rank gaps)
- Negative testing coverage (400, 404 responses)
- State transition testing (idle → running timer → finished timer)

---

## Developer Notes

**Reference Document:** CV uploaded in project files for technical depth calibration

**Development Preferences:**
- Step-by-step numbered guidance (max 5 steps per increment)
- Explanatory teaching over direct code solutions
- Credible documentation references
- Real-world examples and analogies
- Technical depth appropriate to ISTQB certification + 3+ years experience

**Available Time Commitment:**
- Weekdays: 15 hours (after 4:30 PM)
- Weekends: 10 hours
- Flexible session-based progress

---

## License

This is a portfolio project for educational and demonstration purposes.

---

Email: fklandee@gmail.com  
LinkedIn: [linkedin.com/in/patiphak-klandee](https://linkedin.com/in/patiphak-klandee)  
Portfolio: [faroklandee.in](https://faroklandee.in/)

 
**Current Phase:** Frontend Development - Core Kanban UI complete (boards, lists, cards, drag-and-drop, card editing, time tracking); hardening sprint and Phase 2 close-out complete (server error messages, dialog accessibility, Biome lint in CI)  
**Backend Status:** CRUD, reordering and timer endpoints complete across Board, List, Card, Subtask, TimeLog resources | xUnit service-layer tests in place; controller integration tests pending
