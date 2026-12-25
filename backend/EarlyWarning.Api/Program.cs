using System.Text.Json.Serialization;
using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Import;
using EarlyWarning.Infrastructure.Persistence;
using EarlyWarning.Infrastructure.Sources;
using MassTransit;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.Extensions.Http.Resilience;
using Platform.Core.Authorization;
using Platform.Core.SharedConfig;
using Platform.Messaging;
using Platform.Shared.Events;

var isWindowsService = OperatingSystem.IsWindows() && WindowsServiceHelpers.IsWindowsService();
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = isWindowsService ? AppContext.BaseDirectory : null
});
PlatformRuntimeConfiguration.Apply(builder.Configuration, args, "EarlyWarning.Api");
using var certificate = isWindowsService
    ? WindowsServiceHttpsHosting.Configure(builder, "EarlyWarning.Api.Service", "EarlyWarning:HttpsCertificateThumbprint")
    : null;
var appContentRoot = builder.Environment.ContentRootPath;

builder.Services.AddControllers().AddJsonOptions(options =>
    options.JsonSerializerOptions.NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals);
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<EarlyWarningProblems>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddHealthChecks().AddDbContextCheck<EarlyWarningDbContext>("early-warning-database");
builder.Services.AddDbContext<EarlyWarningDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("EarlyWarning")));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(ScreenTemplateCatalog.LoadDefault(
    appContentRoot, AppContext.BaseDirectory));
builder.Services.AddScoped<IScreenStore, ScreenStore>();
builder.Services.AddScoped<IEarlyWarningDatabaseProbe, EarlyWarningDatabaseProbe>();
builder.Services.AddScoped<IScreenAccess, ScreenAccess>();
builder.Services.AddScoped<ScreenService>();
builder.Services.AddScoped<DashboardHazardQueries>();
builder.Services.AddScoped<BindingManagement>();
builder.Services.AddScoped<BindingValidator>();
builder.Services.AddScoped<IBindingWorkbook, BindingWorkbook>();
builder.Services.AddScoped<CockpitQueries>();
builder.Services.AddScoped<IOpcHistorySource, OpcHistoryClient>();
builder.Services.AddSingleton<HazardSubscriptions>();
builder.Services.AddSingleton<IHazardChangeNotifier>(services => services.GetRequiredService<HazardSubscriptions>());
builder.Services.AddSingleton<IDashboardScopeChangeNotifier>(services => services.GetRequiredService<HazardSubscriptions>());
builder.Services.AddSingleton<IHazardSubscriptionCheck, HazardSubscriptionCheck>();
builder.Services.AddSingleton<IHazardNotificationSender, SignalRHazardNotificationSender>();
builder.Services.AddSignalR();
builder.Services.AddHostedService<HazardNotificationWorker>();
var startup = new WindowsServiceStartup();
builder.Services.AddSingleton(startup);
if (!builder.Environment.IsEnvironment("Test") && builder.Configuration.GetSection(RabbitMqOptions.SectionName).Exists())
{
    // Committed hazard and dashboard publication hints only. HTTP reads work without the bus.
    builder.Services.AddPlatformMessaging(builder.Configuration,
        registerBus: bus =>
        {
            bus.AddConsumer<HazardChangedConsumer>();
            bus.AddConsumer<DashboardAssetScopeChangedConsumer>();
            bus.ConfigureHealthCheckOptions(options =>
            {
                options.Name = "rabbitmq-ready";
                options.Tags.Clear();
                options.Tags.Add("ready");
                options.Tags.Add("rabbitmq");
            });
        },
        configureBus: (rabbit, context) =>
        {
            rabbit.ConfigurePlatformEventEndpoint<HazardChangedV1, HazardChangedConsumer>(
                context, MessagingTopology.EarlyWarningHazardChangedQueue, MessagingTopology.FloatAssistantHazardChangedExchange);
            rabbit.ConfigurePlatformEventEndpoint<DashboardAssetScopeChangedV1, DashboardAssetScopeChangedConsumer>(
                context, MessagingTopology.EarlyWarningDashboardAssetScopeChangedQueue, MessagingTopology.DashboardAssetScopeChangedExchange);
        });
    builder.Services.RemoveMassTransitHostedService();
    builder.Services.AddSingleton<MassTransitHostedService>();
    builder.Services.AddHostedService<HazardMessagingWorker>();
}
else
{
    builder.Services.AddHealthChecks().AddCheck("rabbitmq-disabled",
        () => Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Degraded("Notification transport is disabled."),
        tags: ["rabbitmq"]);
}

builder.Services.AddPlatformJwtAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddPlatformAuthorizationGatewayFromConfiguration(builder.Configuration);
builder.Services.AddPlatformServiceAuthentication(builder.Configuration);
builder.Services.AddEarlyWarningLicense(builder.Configuration);

AddSource("Dashboard", TimeSpan.FromSeconds(3))
    .AddHttpMessageHandler<JwtForwardingHandler>()
    .AddTypedClient<IDashboardAssetSource, DashboardAssetClient>();
AddSource("Equipment", TimeSpan.FromSeconds(3))
    .AddHttpMessageHandler<JwtForwardingHandler>()
    .AddTypedClient<IEquipmentCatalog, EquipmentCatalogClient>()
    .AddTypedClient<IEquipmentBindings, EquipmentBindingClient>();
AddSource("FloatAssistant", TimeSpan.FromSeconds(4))
    .UsePlatformServiceAuthentication()
    .AddTypedClient<IHazardSource, FloatAssistantHazardClient>();
AddSource("OpcGateway", TimeSpan.FromSeconds(12))
    .UsePlatformServiceAuthentication();
if (!string.IsNullOrWhiteSpace(builder.Configuration[$"Upstreams:{NotificationRouteRegistrationWorker.ClientName}"]))
{
    AddSource(NotificationRouteRegistrationWorker.ClientName, TimeSpan.FromSeconds(5))
        .UsePlatformServiceAuthentication();
    builder.Services.AddHostedService<NotificationRouteRegistrationWorker>();
}

var app = builder.Build();
if (await OpenApiDocumentExporter.TryExportAsync(args, app))
{
    await app.DisposeAsync();
    return;
}
startup.Configure(app);
app.UseExceptionHandler();
app.UseAuthorizationDependencyFailures();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<HazardsHub>(HazardsHub.Path).RequireAuthorization(ScreenAccess.UserPolicy);
// The broker only degrades notifications: HTTP reads stay ready without it,
// and the notification channel reports its own state.
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => !check.Tags.Contains("rabbitmq") }).AllowAnonymous();
app.MapHealthChecks("/health/notifications", new HealthCheckOptions { Predicate = check => check.Tags.Contains("rabbitmq") }).AllowAnonymous();
app.MapGet("/health/identity", () => Results.Ok(new { service = "early-warning" })).AllowAnonymous();
await startup.RunAsync(app, isWindowsService, async ct =>
{
    if (string.IsNullOrWhiteSpace(app.Configuration.GetConnectionString("EarlyWarning")))
        throw new InvalidOperationException("ConnectionStrings:EarlyWarning must be configured.");
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<EarlyWarningDbContext>();
    await db.Database.ApplyAtStartupAsync(scope.ServiceProvider, app.Environment.EnvironmentName, "EarlyWarning.Api", ct);
});

IHttpClientBuilder AddSource(string name, TimeSpan attemptTimeout)
{
    var address = builder.Configuration[$"Upstreams:{name}"];
    if (!Uri.TryCreate(address?.TrimEnd('/') + "/", UriKind.Absolute, out var uri) ||
        uri.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(uri.UserInfo) ||
        !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
        throw new InvalidOperationException($"Upstreams:{name} must be an HTTP service base URL.");

    var client = builder.Services.AddHttpClient(name, options =>
    {
        options.BaseAddress = uri;
        options.Timeout = TimeSpan.FromSeconds(30);
    }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
    client.AddStandardResilienceHandler(options =>
    {
        options.AttemptTimeout.Timeout = attemptTimeout;
        options.TotalRequestTimeout.Timeout = attemptTimeout + attemptTimeout + TimeSpan.FromSeconds(1);
        options.Retry.MaxRetryAttempts = 1;
        options.Retry.Delay = TimeSpan.FromMilliseconds(150);
        options.Retry.DisableForUnsafeHttpMethods();
    });
    return client;
}

public partial class Program;
