namespace Cict.EqMaintenance.Application.Abstractions;

/// <summary>
/// Test-only fault injection for the completion transaction (DATA_CONTRACT s5.1, JOB08, SP02). The production host registers
/// <see cref="NoCompletionFaults"/>, which has no configuration and never throws; only the integration-test host replaces it.
/// Stages: <c>afterInstallations</c> (lines, events and installations written, register and job not yet), <c>afterRegister</c>
/// (spare-part register written, job/audit/idempotency record not yet).
/// </summary>
public interface ICompletionFaultInjector
{
    void Inject(string stage);
}

public sealed class NoCompletionFaults : ICompletionFaultInjector
{
    public void Inject(string stage) { }
}
