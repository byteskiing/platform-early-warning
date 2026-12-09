using EarlyWarning.Application;
using Microsoft.AspNetCore.Diagnostics;

namespace EarlyWarning.Api;

internal sealed class EarlyWarningProblems : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        if (exception is not EarlyWarningException problem)
            return false;
        var extensions = new Dictionary<string, object?> { ["code"] = problem.Code };
        if (problem.Issues is not null)
            extensions["issues"] = problem.Issues;
        await Results.Problem(statusCode: problem.StatusCode, title: problem.Message, extensions: extensions).ExecuteAsync(context);
        return true;
    }
}
