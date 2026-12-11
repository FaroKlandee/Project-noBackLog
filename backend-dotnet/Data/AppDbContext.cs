using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using NoBacklog.Api.Models;
using NoBacklog.Api.Services;

namespace NoBacklog.Api.Data;

/*
 * Boards, lists, cards, time logs and subtasks, the app-wide time-tracking settings,
 * plus ASP.NET Identity's user and role tables.
 *
 * Ownership: every board belongs to one user (Board.OwnerId), and a context
 * built for a user only ever sees that user's boards and everything under
 * them. That is enforced here with global query filters, chosen over adding an
 * owner check to each service method, because every existing lookup
 * (FindAsync, AnyAsync on a list or card ID, the running-timer counts) is then
 * scoped without being touched, and a new query can't forget the check.
 * Another user's board, list, card or time log simply isn't found, so the API
 * answers 404, never 403, and doesn't reveal that the ID exists.
 *
 * Two kinds of context:
 *   - Scoped (built with an ICurrentUser; what the API's DI container makes):
 *     sees only the current user's rows. With no signed-in user it sees no
 *     boards at all, rather than the ownerless ones.
 *   - Unscoped (built with options only): sees everything. Used by the
 *     service-layer tests, design-time tooling, and IgnoreQueryFilters-style
 *     admin work such as claiming ownerless boards at first sign-up.
 */
public class AppDbContext : IdentityDbContext<IdentityUser>
{
    private readonly ICurrentUser? _currentUser;

    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public AppDbContext(DbContextOptions<AppDbContext> options, ICurrentUser currentUser) : base(options)
    {
        _currentUser = currentUser;
    }

    /*
     * Read when each query runs (EF re-evaluates context members used in a
     * query filter per query), not captured at construction: the request's
     * context is first resolved by the Identity cookie's security-stamp check,
     * which runs before HttpContext.User is set.
     */
    private bool IsScoped => _currentUser is not null;

    /* The user this context is scoped to; null for an unscoped or signed-out context. */
    public string? CurrentUserId => _currentUser?.UserId;

    public DbSet<Board> Boards => Set<Board>();
    public DbSet<List> Lists => Set<List>();
    public DbSet<Card> Cards => Set<Card>();
    public DbSet<TimeLog> TimeLogs => Set<TimeLog>();
    public DbSet<Subtask> Subtasks => Set<Subtask>();
    public DbSet<TimeTrackingSettings> TimeTrackingSettings => Set<TimeTrackingSettings>();
    public DbSet<SignUpSettings> SignUpSettings => Set<SignUpSettings>();
    public DbSet<Invite> Invites => Set<Invite>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        /*
         * The Admin role (Models/Roles.cs), seeded with fixed values so the
         * model doesn't change between migrations. Which account holds it is
         * data: the first account to register (AuthController.Register), and
         * whoever an admin grants it to.
         */
        modelBuilder.Entity<IdentityRole>().HasData(new IdentityRole
        {
            Id = Models.Roles.AdminRoleId,
            Name = Models.Roles.Admin,
            NormalizedName = Models.Roles.Admin.ToUpperInvariant(),
            ConcurrencyStamp = Models.Roles.AdminRoleId,
        });

        /*
         * Time-tracking settings: one app-wide row, not owned by any user, so it
         * has no query filter. The check constraint keeps it to that one row.
         */
        modelBuilder.Entity<TimeTrackingSettings>(entity =>
        {
            entity.ToTable("time_tracking_settings", table =>
                table.HasCheckConstraint("ck_time_tracking_settings_single_row", "id = 1"));
            entity.HasKey(s => s.Id);
            entity.Property(s => s.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(s => s.MaxEntriesPerCard).HasColumnName("max_entries_per_card");
            entity.Property(s => s.MaxRunningTimers).HasColumnName("max_running_timers");
            entity.Property(s => s.UpdatedAt).HasColumnName("updated_at");
        });

        /* The sign-up mode: one row at most, like the time-tracking limits. */
        modelBuilder.Entity<SignUpSettings>(entity =>
        {
            entity.ToTable("sign_up_settings", table =>
                table.HasCheckConstraint("ck_sign_up_settings_single_row", "id = 1"));
            entity.HasKey(s => s.Id);
            entity.Property(s => s.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(s => s.Mode).HasColumnName("mode").HasConversion<string>().HasMaxLength(20);
            entity.Property(s => s.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<Invite>(entity =>
        {
            entity.ToTable("invites");
            entity.HasKey(i => i.Id);
            entity.Property(i => i.Id).HasColumnName("id");
            entity.Property(i => i.Email).HasColumnName("email").HasMaxLength(256).IsRequired();
            entity.Property(i => i.NormalizedEmail).HasColumnName("normalized_email").HasMaxLength(256).IsRequired();
            entity.Property(i => i.TokenHash).HasColumnName("token_hash").HasMaxLength(64).IsRequired();
            entity.Property(i => i.CreatedAt).HasColumnName("created_at");
            entity.Property(i => i.ExpiresAt).HasColumnName("expires_at");
            entity.Property(i => i.UsedAt).HasColumnName("used_at");
            entity.HasIndex(i => i.TokenHash).IsUnique().HasDatabaseName("ix_invites_token_hash");
            entity.HasIndex(i => i.NormalizedEmail).HasDatabaseName("ix_invites_normalized_email");
        });

        // Board
        modelBuilder.Entity<Board>(entity =>
        {
            entity.ToTable("boards");
            entity.HasKey(b => b.Id);
            entity.Property(b => b.Id).HasColumnName("id");
            entity.Property(b => b.Name).HasColumnName("name").IsRequired().HasMaxLength(100);
            entity.Property(b => b.CreatedAt).HasColumnName("created_at");
            entity.Property(b => b.UpdatedAt).HasColumnName("updated_at");

            /*
             * Nullable only for boards created before sign-in existed; the first
             * account to register claims them (AuthController.Register). Every
             * board created since gets its creator's ID.
             */
            entity.Property(b => b.OwnerId).HasColumnName("owner_id");
            entity.HasIndex(b => b.OwnerId);
            entity.HasOne<IdentityUser>()
                  .WithMany()
                  .HasForeignKey(b => b.OwnerId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(b => !IsScoped || (CurrentUserId != null && b.OwnerId == CurrentUserId));
        });

        // List
        modelBuilder.Entity<List>(entity =>
        {
            entity.ToTable("lists");
            entity.HasKey(l => l.Id);
            entity.Property(l => l.Id).HasColumnName("id");
            entity.Property(l => l.BoardId).HasColumnName("board_id");
            entity.Property(l => l.Name).HasColumnName("name").IsRequired().HasMaxLength(50);
            entity.Property(l => l.Position).HasColumnName("position");
            entity.Property(l => l.CreatedAt).HasColumnName("created_at");
            entity.Property(l => l.UpdatedAt).HasColumnName("updated_at");

            entity.HasOne(l => l.Board)
                  .WithMany(b => b.Lists)
                  .HasForeignKey(l => l.BoardId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(l => !IsScoped || (CurrentUserId != null && l.Board!.OwnerId == CurrentUserId));
        });

        // Card
        modelBuilder.Entity<Card>(entity =>
        {
            entity.ToTable("cards");
            entity.HasKey(c => c.Id);
            entity.Property(c => c.Id).HasColumnName("id");
            entity.Property(c => c.ListId).HasColumnName("list_id");
            entity.Property(c => c.Position).HasColumnName("position");
            entity.Property(c => c.Title).HasColumnName("title").IsRequired().HasMaxLength(Card.TitleMaxLength);
            entity.Property(c => c.Description).HasColumnName("description").HasMaxLength(2000);
            entity.Property(c => c.Priority).HasColumnName("priority").HasConversion<string>();
            entity.Property(c => c.TimeEstimate).HasColumnName("time_estimate").HasMaxLength(50);
            entity.Property(c => c.CreatedAt).HasColumnName("created_at");
            entity.Property(c => c.UpdatedAt).HasColumnName("updated_at");

            entity.HasOne(c => c.List)
                  .WithMany(l => l.Cards)
                  .HasForeignKey(c => c.ListId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(c => !IsScoped || (CurrentUserId != null && c.List!.Board!.OwnerId == CurrentUserId));
        });

        // TimeLog
        modelBuilder.Entity<TimeLog>(entity =>
        {
            entity.ToTable("time_logs");
            entity.HasKey(t => t.Id);
            entity.Property(t => t.Id).HasColumnName("id");
            entity.Property(t => t.CardId).HasColumnName("card_id");
            entity.Property(t => t.StartTime).HasColumnName("start_time");
            entity.Property(t => t.EndTime).HasColumnName("end_time");
            entity.Property(t => t.Duration).HasColumnName("duration");
            entity.Property(t => t.CreatedAt).HasColumnName("created_at");
            entity.Property(t => t.UpdatedAt).HasColumnName("updated_at");

            entity.HasOne(t => t.Card)
                  .WithMany(c => c.TimeLogs)
                  .HasForeignKey(t => t.CardId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(t => !IsScoped || (CurrentUserId != null && t.Card!.List!.Board!.OwnerId == CurrentUserId));

            /*
             * At most one running (end_time IS NULL) entry per card, enforced by the
             * database as well as TimeLogService, so two concurrent starts can't both
             * insert. The FK's plain card_id index is declared explicitly: otherwise EF
             * counts this filtered one as covering the FK and drops the plain index,
             * which lookups over all of a card's entries still need.
             */
            entity.HasIndex(t => t.CardId, "IX_time_logs_card_id");
            entity.HasIndex(t => t.CardId, "ix_time_logs_card_id_running")
                  .IsUnique()
                  .HasFilter("end_time IS NULL");
        });

        // Subtask
        modelBuilder.Entity<Subtask>(entity =>
        {
            entity.ToTable("subtasks");
            entity.HasKey(s => s.Id);
            entity.Property(s => s.Id).HasColumnName("id");
            entity.Property(s => s.CardId).HasColumnName("card_id");
            entity.Property(s => s.Title).HasColumnName("title").IsRequired().HasMaxLength(Subtask.TitleMaxLength);
            entity.Property(s => s.IsDone).HasColumnName("is_done");
            entity.Property(s => s.Position).HasColumnName("position");
            entity.Property(s => s.CreatedAt).HasColumnName("created_at");
            entity.Property(s => s.UpdatedAt).HasColumnName("updated_at");

            entity.HasOne(s => s.Card)
                  .WithMany()
                  .HasForeignKey(s => s.CardId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(s => !IsScoped || (CurrentUserId != null && s.Card!.List!.Board!.OwnerId == CurrentUserId));
        });
    }
}
