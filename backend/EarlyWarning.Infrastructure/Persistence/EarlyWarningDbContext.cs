using Microsoft.EntityFrameworkCore;

namespace EarlyWarning.Infrastructure.Persistence;

public sealed class EarlyWarningDbContext(DbContextOptions<EarlyWarningDbContext> options) : DbContext(options)
{
    internal DbSet<ScreenRow> Screens => Set<ScreenRow>();
    internal DbSet<BindingRevisionRow> BindingRevisions => Set<BindingRevisionRow>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<ScreenRow>(entity =>
        {
            entity.ToTable("Screens");
            entity.HasKey(screen => screen.Id);
            entity.Property(screen => screen.Name).HasMaxLength(200);
            entity.Property(screen => screen.Description).HasMaxLength(1000);
            entity.Property(screen => screen.RowVersion).IsRowVersion();
            entity.HasIndex(screen => screen.RootAssetId);
        });
        model.Entity<BindingRevisionRow>(entity =>
        {
            entity.ToTable("BindingRevisions");
            entity.HasKey(revision => new { revision.ScreenId, revision.Version });
            entity.HasIndex(revision => new { revision.ScreenId, revision.DraftId }).IsUnique();
            entity.HasOne<ScreenRow>().WithMany().HasForeignKey(revision => revision.ScreenId);
        });
    }
}

internal sealed class ScreenRow
{
    public Guid Id { get; init; }
    public int RootAssetId { get; init; }
    public string Name { get; init; } = "";
    public string? Description { get; init; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid DraftId { get; set; }
    public string DraftJson { get; set; } = "";
    public int? ActiveVersion { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

internal sealed class BindingRevisionRow
{
    public Guid ScreenId { get; init; }
    public int Version { get; init; }
    public Guid DraftId { get; init; }
    public string BindingsJson { get; init; } = "";
    public int AppliedBy { get; init; }
    public DateTimeOffset AppliedAt { get; init; }
}
