using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed class BindingManagement(
    ScreenService screens, IScreenStore store, IScreenAccess access, BindingValidator validator)
{
    public async Task<BindingDraft> SaveAsync(Guid id, Guid expectedDraftId, ScreenBindings bindings, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        await ValidateAsync(screen, expectedDraftId, bindings, ct);
        return await store.SaveDraftAsync(id, expectedDraftId, bindings, ct);
    }

    public async Task<BindingVersion> ApplyAsync(Guid id, Guid expectedDraftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var userId = access.UserId ?? throw EarlyWarningException.Denied();
        if (await store.FindAppliedDraftAsync(id, expectedDraftId, ct) is { } applied)
            return applied;
        await ValidateAsync(screen, expectedDraftId, screen.Draft.Bindings, ct);
        return await store.ApplyAsync(id, expectedDraftId, userId, ct);
    }

    public async Task<IReadOnlyList<BindingVersion>> VersionsAsync(Guid id, CancellationToken ct)
    {
        await screens.RequireAsync(id, edit: true, ct);
        return await store.ListVersionsAsync(id, ct);
    }

    public async Task<BindingDraft> RestoreAsync(Guid id, int version, Guid expectedDraftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var old = await store.FindVersionAsync(id, version, ct) ?? throw EarlyWarningException.Missing("Binding version not found.");
        EnsureDraft(screen.Draft, expectedDraftId);
        // Preserve old references in the draft so the operator can correct retired assets before applying it.
        return await store.SaveDraftAsync(id, expectedDraftId, old.Bindings, ct);
    }

    public static void EnsureDraft(BindingDraft draft, Guid expectedDraftId)
    {
        if (draft.DraftId != expectedDraftId)
            throw EarlyWarningException.Conflict("The binding draft changed. Reload it and retry.");
    }

    private async Task ValidateAsync(ScreenDetail screen, Guid expectedDraftId, ScreenBindings bindings, CancellationToken ct)
    {
        EnsureDraft(screen.Draft, expectedDraftId);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var issues = await validator.ValidateAsync(bindings, assets, ct);
        if (issues.Count > 0)
            throw new EarlyWarningException("invalid_bindings", 422, "One or more data bindings are invalid.", issues);
    }
}
