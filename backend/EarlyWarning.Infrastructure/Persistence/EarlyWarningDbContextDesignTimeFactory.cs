using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace EarlyWarning.Infrastructure.Persistence;

public sealed class EarlyWarningDbContextDesignTimeFactory : IDesignTimeDbContextFactory<EarlyWarningDbContext>
{
    public EarlyWarningDbContext CreateDbContext(string[] args)
    {
        // The installer supplies this connection when it applies the migration bundle.
        // Creating the model for the bundle build requires only the SQL Server provider.
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__EarlyWarning");
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>()
            .UseSqlServer(connection)
            .Options;
        return new EarlyWarningDbContext(options);
    }
}
