using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Sources;
using System.Net;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed class ApiHostTests
{
    [Fact]
    public async Task ServiceBecomesReadyWithLocalDbAndRequiresAuthenticationForHazardReads()
    {
        var ct = TestContext.Current.CancellationToken;
        var connection = $"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Host_{Guid.NewGuid():N};Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>().UseSqlServer(connection).Options;
        await using var database = new EarlyWarningDbContext(options);
        try
        {
            await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            {
                builder.UseEnvironment("Test");
                builder.ConfigureAppConfiguration((_, config) =>
                    config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:EarlyWarning"] = connection }));
                // Keep HTTP and hub tests independent of a running RabbitMQ broker.
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IHostedService>();
                });
            });
            using var client = factory.CreateClient();
            await using var scope = factory.Services.CreateAsyncScope();
            var services = scope.ServiceProvider;
            Assert.Same(services.GetRequiredService<HazardSubscriptions>(),
                services.GetRequiredService<IHazardChangeNotifier>());
            // Test skips the transport. Resolve the real consumer's dependencies
            // from this same host so a missing notifier registration fails here.
            Assert.NotNull(ActivatorUtilities.CreateInstance<HazardChangedConsumer>(services));
            using var ready = await client.GetAsync("/health/ready", ct);
            Assert.Equal(HttpStatusCode.OK, ready.StatusCode);

            using var unauthorized = await client.GetAsync($"/api/v1/early-warning/screens/{Guid.NewGuid():D}/hazards", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

            // The cockpit hub is a user channel: an anonymous negotiate is refused.
            using var negotiate = new HttpRequestMessage(HttpMethod.Post, "/api/v1/early-warning/hubs/hazards/negotiate");
            using var anonymousHub = await client.SendAsync(negotiate, ct);
            Assert.Equal(HttpStatusCode.Unauthorized, anonymousHub.StatusCode);
        }
        finally
        {
            await database.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }
}
