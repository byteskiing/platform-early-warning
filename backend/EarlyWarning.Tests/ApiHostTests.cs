using System.Net;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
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
            });
            using var client = factory.CreateClient();
            using var ready = await client.GetAsync("/health/ready", ct);
            Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
            using var unauthorized = await client.GetAsync($"/api/v1/early-warning/screens/{Guid.NewGuid():D}/hazards", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        }
        finally
        {
            await database.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }
}
