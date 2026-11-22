using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

/// <summary>Catalogue reads and Admin changes (DATA_CONTRACT s3.1 C2-C5; API_CONTRACT s4.5, s4.12). Every change is audited.</summary>
public sealed class CatalogueAdmin(EqDbContext db, IClock clock)
{
    public static object View(MainMechanismDefinition m) => new
    {
        id = m.Id, code = m.Code, name = m.Name, description = m.Description, sourceName = m.SourceName, active = m.IsActive, origin = m.Origin,
        sourceLine = m.SourceLine, version = Versions.Token(m.RowVersion),
    };

    public static object View(SubMechanismDefinition s, MainMechanismDefinition main) => new
    {
        id = s.Id, code = s.Code, mainDefinitionId = main.Id, mainCode = main.Code, name = s.Name, sourceName = s.SourceName,
        description = s.Description, sourceDescription = s.SourceDescription, active = s.IsActive, reserved = s.IsReserved,
        nameDecision = s.NameDecision, nameLocked = CatalogueRules.LockedNames.ContainsKey(s.Code), origin = s.Origin, sourceLine = s.SourceLine,
        version = Versions.Token(s.RowVersion),
    };

    public async Task<object> ListAsync(bool includeInactive, CancellationToken ct)
    {
        var mains = await db.MainMechanismDefinitions.AsNoTracking().OrderBy(m => m.Code).ToListAsync(ct);
        var subs = await db.SubMechanismDefinitions.AsNoTracking().OrderBy(s => s.Code).ToListAsync(ct);
        var byId = mains.ToDictionary(m => m.Id);
        return new
        {
            unassignedMainCodes = CatalogueRules.UnassignedMainCodes,
            mains = mains.Where(m => includeInactive || m.IsActive).Select(View),
            subs = subs.Where(s => includeInactive || s.IsActive).Select(s => View(s, byId[s.MainDefinitionId])),
            counts = new
            {
                referenceMain = mains.Count(m => m.Origin == DataOrigins.ReferenceImport),
                referenceSub = subs.Count(s => s.Origin == DataOrigins.ReferenceImport),
                referenceActiveSub = subs.Count(s => s.Origin == DataOrigins.ReferenceImport && s.IsActive),
                reserved = subs.Count(s => s.IsReserved),
                adminMain = mains.Count(m => m.Origin == DataOrigins.Admin),
                adminSub = subs.Count(s => s.Origin == DataOrigins.Admin),
            },
        };
    }

    public async Task<object> LastImportReportAsync(CancellationToken ct)
    {
        var batch = await db.ReferenceImportBatches.AsNoTracking().Where(b => b.Kind == "mechanisms").OrderByDescending(b => b.CompletedUtc).FirstOrDefaultAsync(ct);
        if (batch is null) return new { available = false };
        return new { available = true, batchId = batch.Id, outcome = batch.Outcome, completedUtc = batch.CompletedUtc, runBy = batch.RunBy,
            sourceSha256 = batch.SourceSha256, report = System.Text.Json.JsonDocument.Parse(batch.ReportJson).RootElement.Clone() };
    }

    public async Task<CommandOutcome> CreateMainAsync(ActorContext actor, CreateMainDefinition body, CancellationToken ct)
    {
        var errors = new FieldErrors();
        var code = body.Code?.Trim() ?? "";
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var nameError);
        var description = Rules.CleanText(body.Description, 2000, out var descError);
        if (name is null) errors.Add("name", nameError ?? "Name is required.");
        if (descError is not null) errors.Add("description", descError);
        switch (CatalogueRules.MainCodeProblem(code))
        {
            case "code_unassigned_reserved": throw EqProblemException.Unprocessable("code_unassigned_reserved", "Main code 10 is unassigned and cannot be created.");
            case "validation_failed": errors.Add("code", "A main code is a new two-digit string such as 18 (not 00)."); break;
        }
        errors.ThrowIfAny();
        if (await db.MainMechanismDefinitions.AnyAsync(m => m.Code == code, ct))
            throw EqProblemException.Conflict("duplicate_code", $"Main code {code} already exists.");
        var row = new MainMechanismDefinition { Id = Guid.CreateVersion7(), Code = code, Name = name!, Description = description, IsActive = true, Origin = DataOrigins.Admin };
        db.MainMechanismDefinitions.Add(row);
        AuditLog.Add(db, actor, clock.UtcNow, "catalog.main.create", "MainMechanismDefinition", row.Id.ToString(), reason: body.Reason, after: new { row.Code, row.Name, row.Description });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, View(row));
    }

    public async Task<CommandOutcome> CreateSubAsync(ActorContext actor, CreateSubDefinition body, CancellationToken ct)
    {
        var errors = new FieldErrors();
        var code = body.Code?.Trim() ?? "";
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var nameError);
        var description = Rules.CleanText(body.Description, 2000, out var descError);
        if (name is null) errors.Add("name", nameError ?? "Name is required.");
        if (descError is not null) errors.Add("description", descError);
        if (body.MainDefinitionId is null) errors.Add("mainDefinitionId", "The parent main mechanism is required.");
        errors.ThrowIfAny();
        var main = await db.MainMechanismDefinitions.SingleOrDefaultAsync(m => m.Id == body.MainDefinitionId, ct)
            ?? throw EqProblemException.Validation("mainDefinitionId", "The parent main mechanism does not exist.");
        if (!CatalogueRules.IsSubCodeForMain(code, main.Code))
            throw EqProblemException.Validation("code", $"A sub code is the parent code {main.Code} plus one digit (1-9).");
        if (!main.IsActive) throw EqProblemException.Unprocessable("parent_inactive", "The parent main mechanism is inactive.");
        if (await db.SubMechanismDefinitions.AnyAsync(s => s.Code == code, ct))
            throw EqProblemException.Conflict("duplicate_code", $"Sub code {code} already exists.");
        var row = new SubMechanismDefinition
        {
            Id = Guid.CreateVersion7(), Code = code, MainDefinitionId = main.Id, Name = name, Description = description,
            NameDecision = NameDecisions.AdminDefined, IsActive = true, IsReserved = false, Origin = DataOrigins.Admin,
        };
        db.SubMechanismDefinitions.Add(row);
        AuditLog.Add(db, actor, clock.UtcNow, "catalog.sub.create", "SubMechanismDefinition", row.Id.ToString(), reason: body.Reason,
            after: new { row.Code, mainCode = main.Code, row.Name, row.Description });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, View(row, main));
    }

    public async Task<CommandOutcome> EditMainAsync(ActorContext actor, Guid id, EditDefinition body, CancellationToken ct)
    {
        var row = await db.MainMechanismDefinitions.SingleOrDefaultAsync(m => m.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, row, body.Version, r => r.RowVersion, () => View(row));
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var nameError) ?? throw EqProblemException.Validation("name", nameError ?? "Name is required.");
        var description = Rules.CleanText(body.Description, 2000, out var descError);
        if (descError is not null) throw EqProblemException.Validation("description", descError);
        var before = new { row.Name, row.Description };
        row.Name = name;
        row.Description = description;
        AuditLog.Add(db, actor, clock.UtcNow, "catalog.main.edit", "MainMechanismDefinition", row.Id.ToString(), reason: body.Reason, before: before, after: new { row.Name, row.Description });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(row));
    }

    public async Task<CommandOutcome> EditSubAsync(ActorContext actor, Guid id, EditDefinition body, CancellationToken ct)
    {
        var row = await db.SubMechanismDefinitions.Include(s => s.Main).SingleOrDefaultAsync(s => s.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, row, body.Version, r => r.RowVersion, () => View(row, row.Main!));
        if (row.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", "A reserved definition changes only through define-reserved.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var nameError) ?? throw EqProblemException.Validation("name", nameError ?? "Name is required.");
        var description = Rules.CleanText(body.Description, 2000, out var descError);
        if (descError is not null) throw EqProblemException.Validation("description", descError);
        if (CatalogueRules.LockedNames.TryGetValue(row.Code, out var locked) && name != locked)
            throw EqProblemException.Conflict("approved_name_locked", $"{row.Code} is named {locked} by the user's confirmation; its description stays editable.");
        var before = new { row.Name, row.Description, row.NameDecision };
        if (name != row.Name && row.Origin == DataOrigins.ReferenceImport) row.NameDecision = NameDecisions.AdminRenamed;
        row.Name = name;
        row.Description = description;
        AuditLog.Add(db, actor, clock.UtcNow, "catalog.sub.edit", "SubMechanismDefinition", row.Id.ToString(), reason: body.Reason, before: before,
            after: new { row.Name, row.Description, row.NameDecision });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(row, row.Main!));
    }

    public async Task<CommandOutcome> DefineReservedAsync(ActorContext actor, Guid id, EditDefinition body, CancellationToken ct)
    {
        var row = await db.SubMechanismDefinitions.Include(s => s.Main).SingleOrDefaultAsync(s => s.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, row, body.Version, r => r.RowVersion, () => View(row, row.Main!));
        if (!row.IsReserved) throw EqProblemException.Unprocessable("validation_failed", "Only a reserved definition can be defined.");
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out _) ?? throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var nameError) ?? throw EqProblemException.Validation("name", nameError ?? "Name is required.");
        var description = Rules.CleanText(body.Description, 2000, out var descError) ?? throw EqProblemException.Validation("description", descError ?? "Description is required.");
        var before = new { row.Name, row.Description, active = row.IsActive, reserved = row.IsReserved };
        row.Name = name; row.Description = description; row.IsReserved = false; row.IsActive = true; row.NameDecision = NameDecisions.AdminDefined;
        AuditLog.Add(db, actor, clock.UtcNow, "catalog.sub.defineReserved", "SubMechanismDefinition", row.Id.ToString(), reason: reason, before: before,
            after: new { row.Name, row.Description, active = true, reserved = false });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(row, row.Main!));
    }

    public async Task<CommandOutcome> SetMainActiveAsync(ActorContext actor, Guid id, bool active, VersionReason body, CancellationToken ct)
    {
        var row = await db.MainMechanismDefinitions.SingleOrDefaultAsync(m => m.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, row, body.Version, r => r.RowVersion, () => View(row));
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out _) ?? throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
        if (row.IsActive == active) return new CommandOutcome(200, View(row));
        row.IsActive = active;
        AuditLog.Add(db, actor, clock.UtcNow, active ? "catalog.main.activate" : "catalog.main.deactivate", "MainMechanismDefinition", row.Id.ToString(), reason: reason,
            before: new { active = !active }, after: new { active });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(row));
    }

    public async Task<CommandOutcome> SetSubActiveAsync(ActorContext actor, Guid id, bool active, VersionReason body, CancellationToken ct)
    {
        var row = await db.SubMechanismDefinitions.Include(s => s.Main).SingleOrDefaultAsync(s => s.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, row, body.Version, r => r.RowVersion, () => View(row, row.Main!));
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out _) ?? throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
        if (row.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", "A reserved definition is activated only through define-reserved.");
        if (active && !row.Main!.IsActive) throw EqProblemException.Unprocessable("parent_inactive", "The parent main mechanism is inactive.");
        if (row.IsActive == active) return new CommandOutcome(200, View(row, row.Main!));
        row.IsActive = active;
        AuditLog.Add(db, actor, clock.UtcNow, active ? "catalog.sub.activate" : "catalog.sub.deactivate", "SubMechanismDefinition", row.Id.ToString(), reason: reason,
            before: new { active = !active }, after: new { active });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(row, row.Main!));
    }
}
