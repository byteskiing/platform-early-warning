using EarlyWarning.Application;
using Platform.Core.Authorization;

namespace EarlyWarning.Api;

internal sealed class ScreenAccess(IAuthorizationGateway auth) : IScreenAccess
{
    public const string UserPolicy = "EarlyWarningUser";
    public const string Application = AuthorizationVocabulary.EarlyWarning.Application;
    public const string Resource = AuthorizationVocabulary.EarlyWarning.Resources.Screen;

    public int? UserId => auth.CurrentUserId;

    public async Task<bool> CanAccessAsync(string scopeCode, Guid? screenId, bool edit, CancellationToken ct)
    {
        // Dashboard reads have no EW screen ID. Check the current business grant again
        // before returning a snapshot or notifying a long-lived connection.
        if (edit || screenId is null)
            return (await auth.CheckCurrentResourceAccessDetailedAsync(
                Application, Resource, edit ? AuthorizationActions.Write : AuthorizationActions.Read,
                scopeCode, screenId?.ToString(), ct)).Allowed;
        return await auth.CheckResourceAccessAsync(
            Application, Resource, AuthorizationActions.Read, scopeCode, screenId?.ToString(), ct);
    }

    public Task<IReadOnlyList<string>> ReadableScopesAsync(CancellationToken ct) =>
        auth.GetAccessibleResourceScopesAsync(Application, Resource, AuthorizationActions.Read, ct);
}
