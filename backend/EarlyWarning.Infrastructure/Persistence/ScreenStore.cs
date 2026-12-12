using System.Text.Json;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace EarlyWarning.Infrastructure.Persistence;

public sealed class ScreenStore(EarlyWarningDbContext db, TimeProvider clock, ScreenTemplateCatalog template) : IScreenStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<ScreenSummary>> ListAsync(CancellationToken ct) =>
        await db.Screens.AsNoTracking().OrderBy(row => row.Name)
            .Select(row => new ScreenSummary(row.Id, template.TemplateKey, row.Name, row.Description,
                row.RootAssetId, row.ActiveVersion, row.UpdatedAt))
            .ToListAsync(ct);

    public async Task<ScreenDetail?> FindAsync(Guid id, CancellationToken ct)
    {
        var row = await db.Screens.AsNoTracking().FirstOrDefaultAsync(screen => screen.Id == id, ct);
        return row is null ? null : Map(row);
    }

    public async Task<ScreenDetail> CreateAsync(string name, string? description, int rootAssetId, CancellationToken ct)
    {
        var row = new ScreenRow
        {
            Id = Guid.NewGuid(),
            RootAssetId = rootAssetId,
            Name = name,
            Description = description,
            UpdatedAt = clock.GetUtcNow(),
            DraftId = Guid.NewGuid(),
            DraftJson = JsonSerializer.Serialize(template.CreateInitialBindings(rootAssetId), Json)
        };
        db.Screens.Add(row);
        await db.SaveChangesAsync(ct);
        return Map(row);
    }

    public async Task<BindingDraft> SaveDraftAsync(Guid id, Guid expectedDraftId, ScreenBindings bindings, CancellationToken ct)
    {
        var row = await LoadAsync(id, ct);
        if (row.DraftId != expectedDraftId)
            throw DraftChanged();
        row.DraftId = Guid.NewGuid();
        row.DraftJson = JsonSerializer.Serialize(bindings, Json);
        row.UpdatedAt = clock.GetUtcNow();
        await SaveChangesAsync(ct);
        return new(row.DraftId, bindings);
    }

    public async Task<BindingVersion> ApplyAsync(Guid id, Guid draftId, int userId, CancellationToken ct)
    {
        var row = await LoadAsync(id, ct);
        if (await FindAppliedDraftAsync(id, draftId, ct) is { } applied)
            return applied;
        if (row.DraftId != draftId)
            throw DraftChanged();

        var revision = new BindingRevisionRow
        {
            ScreenId = id,
            Version = (row.ActiveVersion ?? 0) + 1,
            DraftId = draftId,
            BindingsJson = row.DraftJson,
            AppliedAt = clock.GetUtcNow(),
            AppliedBy = userId
        };
        db.BindingRevisions.Add(revision);
        row.ActiveVersion = revision.Version;
        row.UpdatedAt = revision.AppliedAt;
        try
        {
            await SaveChangesAsync(ct);
        }
        catch (EarlyWarningException conflict) when (conflict.StatusCode == 409)
        {
            if (await FindAppliedDraftAsync(id, draftId, ct) is { } existing)
                return existing;
            throw;
        }
        return MapVersion(revision);
    }

    public async Task<BindingVersion?> FindAppliedDraftAsync(Guid id, Guid draftId, CancellationToken ct) =>
        await db.BindingRevisions.AsNoTracking().Where(row => row.ScreenId == id && row.DraftId == draftId)
            .Select(row => new BindingVersion(row.Version, row.AppliedBy, row.AppliedAt, row.DraftId)).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<BindingVersion>> ListVersionsAsync(Guid id, CancellationToken ct) =>
        await db.BindingRevisions.AsNoTracking().Where(row => row.ScreenId == id).OrderByDescending(row => row.Version)
            .Select(row => new BindingVersion(row.Version, row.AppliedBy, row.AppliedAt, row.DraftId)).ToListAsync(ct);

    public async Task<PublishedBindings?> FindVersionAsync(Guid id, int version, CancellationToken ct)
    {
        var row = await db.BindingRevisions.AsNoTracking()
            .FirstOrDefaultAsync(item => item.ScreenId == id && item.Version == version, ct);
        return row is null ? null : new(MapVersion(row), ReadBindings(row.BindingsJson));
    }

    public async Task<IReadOnlyList<StoredBindingVersion>> ListRawVersionsAsync(Guid id, CancellationToken ct) =>
        await db.BindingRevisions.AsNoTracking().Where(row => row.ScreenId == id)
            .OrderByDescending(row => row.Version)
            .Select(row => new StoredBindingVersion(
                new BindingVersion(row.Version, row.AppliedBy, row.AppliedAt, row.DraftId), row.BindingsJson))
            .ToListAsync(ct);

    private async Task<ScreenRow> LoadAsync(Guid id, CancellationToken ct) =>
        await db.Screens.FirstOrDefaultAsync(row => row.Id == id, ct) ?? throw EarlyWarningException.Missing("Screen not found.");

    private async Task SaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw DraftChanged();
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw DraftChanged();
        }
    }

    private static EarlyWarningException DraftChanged() => EarlyWarningException.Conflict("The draft changed. Reload it before saving or applying.");
    private static BindingVersion MapVersion(BindingRevisionRow row) => new(row.Version, row.AppliedBy, row.AppliedAt, row.DraftId);
    private static ScreenBindings ReadBindings(string json) =>
        JsonSerializer.Deserialize<ScreenBindings>(json, Json) ?? throw new InvalidOperationException("Stored screen bindings are missing.");
    private ScreenDetail Map(ScreenRow row) => new(
        new(row.Id, template.TemplateKey, row.Name, row.Description, row.RootAssetId, row.ActiveVersion, row.UpdatedAt),
        new(row.DraftId, ReadBindings(row.DraftJson)));
}
