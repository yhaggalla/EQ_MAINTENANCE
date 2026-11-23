using System.Text.RegularExpressions;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// TEST-ONLY selection of the local SQL Server used by the disposable-database fixtures (P11, D-346).
/// <para>Default: <c>(localdb)\MSSQLLocalDB</c>, exactly as before. <c>EQ_LOCALDB_INSTANCE</c> may name another <em>LocalDB</em> instance
/// (letters, digits, <c>_ . -</c> only) when the default instance belongs to another logon context; nothing else (no remote server,
/// no credentials) can be selected, and every database still goes through the disposable name/marker guard.</para>
/// <para><c>EQ_REQUIRE_SQL=1</c> turns an unavailable database into a test failure instead of a skip, so an acceptance run cannot
/// silently report SQL tests as passed when they never reached SQL Server.</para>
/// </summary>
public static partial class SqlTestServer
{
    [GeneratedRegex("^[A-Za-z0-9_.-]{1,64}$")]
    private static partial Regex InstanceName();

    public static string Instance
    {
        get
        {
            var v = Environment.GetEnvironmentVariable("EQ_LOCALDB_INSTANCE");
            return !string.IsNullOrWhiteSpace(v) && InstanceName().IsMatch(v) ? v : "MSSQLLocalDB";
        }
    }

    public static string Server => $"(localdb)\\{Instance}";

    public static bool Required => Environment.GetEnvironmentVariable("EQ_REQUIRE_SQL") == "1";

    public static string ConnectionFor(string database, int connectTimeoutSeconds = 30) =>
        $"Server={Server};Database={database};Integrated Security=true;TrustServerCertificate=true;Connect Timeout={connectTimeoutSeconds}";

    /// <summary>Skip (default) or fail (EQ_REQUIRE_SQL=1) when the fixture could not create its disposable database.</summary>
    public static void Require(string? skipReason)
    {
        if (skipReason is null) return;
        if (Required) Assert.Fail("EQ_REQUIRE_SQL=1 but " + skipReason);
        Assert.Skip(skipReason);
    }
}
