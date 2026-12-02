using System.Text.Json;
using System.Text.Json.Serialization;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>
/// Catalogue reads and the Admin configuration API (API_CONTRACT s4.5, s4.10, s4.12-s4.15, s4.19, s4.21). Every write needs
/// <c>admin.access</c> on the server (Management, EQ Team and FAC Team receive 403 forbidden_role); POST commands need an
/// Idempotency-Key; updates carry the record version. Bodies are read strictly (unknown members: 400 unknown_property).
/// </summary>
public static class AdminEndpoints
{
    public const int MaxBodyBytes = 256 * 1024;

    private static readonly JsonSerializerOptions BodyJson = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        AllowTrailingCommas = false,
    };

    internal static readonly JsonSerializerOptions OutJson = new(JsonSerializerDefaults.Web);

    private static readonly string[] Readers = [EqFeatures.EqFleetView, EqFeatures.EqJobsView, EqFeatures.AdminAccess];

    public static void MapEqAdmin(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase);

        // ---------------------------------------------------------------- reads shared by the tabs and Admin
        api.MapGet("/catalog/mechanisms", (HttpContext ctx, CatalogueAdmin s) =>
            Query(ctx, ["includeInactive"], () => s.ListAsync(ctx.Request.Query["includeInactive"] != "false", ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(Readers));
        api.MapGet("/equipment-types", (HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.ListTypesAsync(ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(Readers));
        api.MapGet("/equipment-models", (HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.ListModelsAsync(ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(Readers));
        api.MapGet("/equipment-models/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.GetModelAsync(id, ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(Readers));
        api.MapGet("/equipment-models/{id:guid}/applicability", (Guid id, HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.GetApplicabilityAsync(id, ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.EqFleetView, EqFeatures.AdminAccess));
        api.MapGet("/equipment-models/{id:guid}/parameters", (Guid id, HttpContext ctx, ParameterAdmin s) =>
            Query(ctx, ["use"], () => s.ModelParametersAsync(id, ctx.Request.Query["use"].ToString() is { Length: > 0 } u ? u : null, ctx.RequestAborted)))
            .RequireFeature(EqFeatures.EqFleetView);

        var admin = api.MapGroup("/admin").RequireAuthorization(EqPolicies.Feature(EqFeatures.AdminAccess));
        admin.MapGet("/equipment-types/{typeId:guid}/component-groups", (Guid typeId, HttpContext ctx, ComponentHierarchy service) =>
            Query(ctx, [], () => service.ForTypeAsync(typeId, true, ctx.RequestAborted)));
        admin.MapPost("/equipment-types/{typeId:guid}/component-groups", (Guid typeId, HttpContext ctx, ComponentHierarchy service) =>
            Command<ComponentGroupInput>(ctx, "componentGroup.create", typeId, true, (actor, body, ct) => service.SaveAsync(actor, typeId, null, body, ct)));
        admin.MapPut("/equipment-types/{typeId:guid}/component-groups/{id:guid}", (Guid typeId, Guid id, HttpContext ctx, ComponentHierarchy service) =>
            Command<ComponentGroupInput>(ctx, "componentGroup.edit", id, false, (actor, body, ct) => service.SaveAsync(actor, typeId, id, body, ct)));
        admin.MapGet("/qc-parts/import-preview", (HttpContext ctx, QcPartImporter service) => Query(ctx, [], () => service.PreviewAsync(ctx.RequestAborted)));
        admin.MapPost("/qc-parts/import", (HttpContext ctx, QcPartImporter service) =>
            Command<QcPartImportRequest>(ctx, "qcParts.import", null, true, service.ConfirmAsync));
        admin.MapGet("/rtg-parts/import-preview", (HttpContext ctx, RtgPartImporter service) => Query(ctx, [], () => service.PreviewAsync(ctx.RequestAborted)));
        admin.MapPost("/rtg-parts/import", (HttpContext ctx, RtgPartImporter service) =>
            Command<QcPartImportRequest>(ctx, "rtgParts.import", null, true, service.ConfirmAsync));

        // ---------------------------------------------------------------- catalogue (s4.12)
        admin.MapGet("/catalog/import-report", (HttpContext ctx, CatalogueAdmin s) => Query(ctx, [], () => s.LastImportReportAsync(ctx.RequestAborted)));
        admin.MapPost("/catalog/main-mechanisms", (HttpContext ctx, CatalogueAdmin s) => Command<CreateMainDefinition>(ctx, "catalog.main.create", null, true, s.CreateMainAsync));
        admin.MapPut("/catalog/main-mechanisms/{id:guid}", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<EditDefinition>(ctx, "catalog.main.edit", id, false, (a, b, c) => s.EditMainAsync(a, id, b, c)));
        admin.MapPost("/catalog/main-mechanisms/{id:guid}/deactivate", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<VersionReason>(ctx, "catalog.main.deactivate", id, true, (a, b, c) => s.SetMainActiveAsync(a, id, false, b, c)));
        admin.MapPost("/catalog/main-mechanisms/{id:guid}/activate", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<VersionReason>(ctx, "catalog.main.activate", id, true, (a, b, c) => s.SetMainActiveAsync(a, id, true, b, c)));
        admin.MapPost("/catalog/sub-mechanisms", (HttpContext ctx, CatalogueAdmin s) => Command<CreateSubDefinition>(ctx, "catalog.sub.create", null, true, s.CreateSubAsync));
        admin.MapPut("/catalog/sub-mechanisms/{id:guid}", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<EditDefinition>(ctx, "catalog.sub.edit", id, false, (a, b, c) => s.EditSubAsync(a, id, b, c)));
        admin.MapPost("/catalog/sub-mechanisms/{id:guid}/define-reserved", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<EditDefinition>(ctx, "catalog.sub.defineReserved", id, true, (a, b, c) => s.DefineReservedAsync(a, id, b, c)));
        admin.MapPost("/catalog/sub-mechanisms/{id:guid}/deactivate", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<VersionReason>(ctx, "catalog.sub.deactivate", id, true, (a, b, c) => s.SetSubActiveAsync(a, id, false, b, c)));
        admin.MapPost("/catalog/sub-mechanisms/{id:guid}/activate", (Guid id, HttpContext ctx, CatalogueAdmin s) => Command<VersionReason>(ctx, "catalog.sub.activate", id, true, (a, b, c) => s.SetSubActiveAsync(a, id, true, b, c)));

        // ---------------------------------------------------------------- types and models (s4.13)
        admin.MapPost("/equipment-types", (HttpContext ctx, FleetAdmin s) => Command<CreateEquipmentType>(ctx, "equipmentType.create", null, true, s.CreateTypeAsync));
        admin.MapPut("/equipment-types/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Command<EditEquipmentType>(ctx, "equipmentType.edit", id, false, (a, b, c) => s.EditTypeAsync(a, id, b, c)));
        admin.MapPost("/equipment-types/{id:guid}/deactivate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "equipmentType.deactivate", id, true, (a, b, c) => s.SetTypeActiveAsync(a, id, false, b, c)));
        admin.MapPost("/equipment-types/{id:guid}/activate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "equipmentType.activate", id, true, (a, b, c) => s.SetTypeActiveAsync(a, id, true, b, c)));
        admin.MapPost("/equipment-models", (HttpContext ctx, FleetAdmin s) => Command<CreateEquipmentModel>(ctx, "equipmentModel.create", null, true, s.CreateModelAsync));
        admin.MapPut("/equipment-models/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Command<EditEquipmentModel>(ctx, "equipmentModel.edit", id, false, (a, b, c) => s.EditModelAsync(a, id, b, c)));
        admin.MapPost("/equipment-models/{id:guid}/activate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "equipmentModel.activate", id, true, (a, b, c) => s.SetModelStatusAsync(a, id, ModelStatuses.Active, b, c)));
        admin.MapPost("/equipment-models/{id:guid}/retire", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "equipmentModel.retire", id, true, (a, b, c) => s.SetModelStatusAsync(a, id, ModelStatuses.Retired, b, c)));
        admin.MapPut("/equipment-models/{id:guid}/applicability", (Guid id, HttpContext ctx, FleetAdmin s) => Command<ReplaceApplicability>(ctx, "equipmentModel.applicability", id, false, (a, b, c) => s.ReplaceApplicabilityAsync(a, id, b, c)));
        admin.MapGet("/equipment-models/{id:guid}/position-templates", (Guid id, HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.ListTemplatesAsync(id, ctx.RequestAborted)));
        admin.MapPost("/equipment-models/{id:guid}/position-templates/generate-from-scene", (Guid id, HttpContext ctx, FleetAdmin s) => Command<GenerateTemplates>(ctx, "positionTemplate.generate", id, true, (a, b, c) => s.GenerateFromSceneAsync(a, id, b, c)));
        admin.MapPost("/equipment-models/{id:guid}/position-templates", (Guid id, HttpContext ctx, FleetAdmin s) => Command<CreateTemplate>(ctx, "positionTemplate.create", id, true, (a, b, c) => s.CreateTemplateAsync(a, id, b, c)));
        admin.MapPost("/equipment-models/{id:guid}/position-templates/confirm", (Guid id, HttpContext ctx, FleetAdmin s) => Command<ConfirmTemplates>(ctx, "positionTemplate.confirm", id, true, (a, b, c) => s.ConfirmTemplatesAsync(a, id, b, c)));
        admin.MapPut("/equipment-models/{id:guid}/position-templates/{templateId:guid}", (Guid id, Guid templateId, HttpContext ctx, FleetAdmin s) => Command<EditTemplate>(ctx, "positionTemplate.edit", templateId, false, (a, b, c) => s.EditTemplateAsync(a, id, templateId, b, c)));
        admin.MapPost("/equipment-models/{id:guid}/position-templates/{templateId:guid}/deactivate", (Guid id, Guid templateId, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "positionTemplate.deactivate", templateId, true, (a, b, c) => s.DeactivateTemplateAsync(a, id, templateId, b, c)));
        admin.MapPut("/equipment-models/{id:guid}/position-templates/{templateId:guid}/spare-part", (Guid id, Guid templateId, HttpContext ctx, FleetAdmin s) => Command<TemplateSparePart>(ctx, "positionTemplate.sparePart", templateId, false, (a, b, c) => s.SetTemplateSparePartAsync(a, id, templateId, b, c)));

        // ---------------------------------------------------------------- equipment, instances, positions (s4.13)
        admin.MapGet("/equipment", (HttpContext ctx, FleetAdmin s) =>
            Query(ctx, ["type", "lifecycle", "q"], () => s.ListEquipmentAsync(ctx.Request.Query["type"].ToString(), ctx.Request.Query["lifecycle"].ToString(), ctx.Request.Query["q"].ToString(), ctx.RequestAborted)));
        admin.MapGet("/equipment/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.GetEquipmentAsync(id, ctx.RequestAborted)));
        admin.MapGet("/equipment/{id:guid}/structure", (Guid id, HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.StructureAsync(id, ctx.RequestAborted)));
        admin.MapPost("/equipment", (HttpContext ctx, FleetAdmin s) => Command<CreateEquipment>(ctx, "equipment.create", null, true, (a, b, c) => s.CreateEquipmentAsync(a, b, c)));
        admin.MapPut("/equipment/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Command<EditEquipment>(ctx, "equipment.edit", id, false, (a, b, c) => s.EditEquipmentAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/retire", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "equipment.retire", id, true, (a, b, c) => s.RetireEquipmentAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/reactivate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<ReactivateEquipment>(ctx, "equipment.reactivate", id, true, (a, b, c) => s.ReactivateEquipmentAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/model-association", (Guid id, HttpContext ctx, FleetAdmin s, EqDbContext db) =>
            Command<ModelAssociation>(ctx, "equipment.modelAssociation", id, true, (a, b, c) => s.SetModelAssociationAsync(a, id, b, c), c => Locks.EquipmentAsync(db, id, c)));
        admin.MapPost("/equipment/{id:guid}/instantiation/preview", (Guid id, HttpContext ctx, FleetAdmin s) => ReadWithBody<Instantiation>(ctx, b => s.PreviewInstantiationAsync(id, b, ctx.RequestAborted)));
        admin.MapPost("/equipment/{id:guid}/instantiation", (Guid id, HttpContext ctx, FleetAdmin s) => Command<Instantiation>(ctx, "equipment.instantiate", id, true, (a, b, c) => s.InstantiateAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/positions/confirm", (Guid id, HttpContext ctx, FleetAdmin s) => Command<ConfirmPositions>(ctx, "position.confirm", id, true, (a, b, c) => s.ConfirmPositionsAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/mechanism-instances", (Guid id, HttpContext ctx, FleetAdmin s) => Command<AddMechanismInstance>(ctx, "instance.add", id, true, (a, b, c) => s.AddMechanismInstanceAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/mechanism-instances/{instanceId:guid}/deactivate", (Guid id, Guid instanceId, HttpContext ctx, FleetAdmin s) => Command<InstanceStateChange>(ctx, "instance.deactivate", instanceId, true, (a, b, c) => s.SetInstanceStateAsync(a, id, instanceId, false, b, c)));
        admin.MapPost("/equipment/{id:guid}/mechanism-instances/{instanceId:guid}/activate", (Guid id, Guid instanceId, HttpContext ctx, FleetAdmin s) => Command<InstanceStateChange>(ctx, "instance.activate", instanceId, true, (a, b, c) => s.SetInstanceStateAsync(a, id, instanceId, true, b, c)));
        admin.MapPost("/equipment/{id:guid}/positions", (Guid id, HttpContext ctx, FleetAdmin s) => Command<AddPosition>(ctx, "position.add", id, true, (a, b, c) => s.AddPositionAsync(a, id, b, c)));
        admin.MapPut("/equipment/{id:guid}/positions/{positionId:guid}", (Guid id, Guid positionId, HttpContext ctx, FleetAdmin s) => Command<EditPosition>(ctx, "position.edit", positionId, false, (a, b, c) => s.EditPositionAsync(a, id, positionId, b, c)));
        admin.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/deactivate", (Guid id, Guid positionId, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "position.deactivate", positionId, true, (a, b, c) => s.SetPositionStateAsync(a, id, positionId, false, b, c)));
        admin.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/reactivate", (Guid id, Guid positionId, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "position.reactivate", positionId, true, (a, b, c) => s.SetPositionStateAsync(a, id, positionId, true, b, c)));
        admin.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/delete", (Guid id, Guid positionId, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "position.delete", positionId, true, (a, b, c) => s.DeletePositionAsync(a, id, positionId, b, c)));
        admin.MapPut("/equipment/{id:guid}/positions/{positionId:guid}/spare-part", (Guid id, Guid positionId, HttpContext ctx, FleetAdmin s) => Command<PositionSparePart>(ctx, "sparepart.designation", positionId, false, (a, b, c) => s.SetPositionSparePartAsync(a, id, positionId, b, c)));

        // ---------------------------------------------------------------- scene versions and bindings (s4.14)
        admin.MapGet("/scene-models", (HttpContext ctx, SceneBindingAdmin s) => Query(ctx, [], () => s.ListSceneVersionsAsync(ctx.RequestAborted)));
        admin.MapGet("/equipment/{id:guid}/scene-binding", (Guid id, HttpContext ctx, SceneBindingAdmin s) => Query(ctx, [], () => s.GetAsync(id, ctx.RequestAborted)));
        admin.MapPost("/equipment/{id:guid}/scene-binding/validate", (Guid id, HttpContext ctx, SceneBindingAdmin s) => Command<ValidateBinding>(ctx, "scene.binding.validate", id, true, (a, b, c) => s.ValidateAsync(a, id, b, c)));
        admin.MapPost("/equipment/{id:guid}/scene-binding/activate", (Guid id, HttpContext ctx, SceneBindingAdmin s, EqDbContext db) =>
            Command<ActivateBinding>(ctx, "scene.binding.activate", id, true, (a, b, c) => s.ActivateAsync(a, id, b, c), c => Locks.EquipmentAsync(db, id, c)));

        // ---------------------------------------------------------------- parameters (s4.13)
        admin.MapPost("/parameters/values", (HttpContext ctx, ParameterAdmin s) => Command<ResolveParameter>(ctx, "parameter.resolve", null, true, s.ResolveAsync));

        // ---------------------------------------------------------------- spare parts and settings (s4.19)
        admin.MapGet("/spare-part-types", (HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.ListSparePartTypesAsync(ctx.RequestAborted)));
        admin.MapPost("/spare-part-types", (HttpContext ctx, FleetAdmin s) => Command<CreateSparePartType>(ctx, "sparepart.type.create", null, true, s.CreateSparePartTypeAsync));
        admin.MapPut("/spare-part-types/{id:guid}", (Guid id, HttpContext ctx, FleetAdmin s) => Command<EditSparePartType>(ctx, "sparepart.type.edit", id, false, (a, b, c) => s.EditSparePartTypeAsync(a, id, b, c)));
        admin.MapPost("/spare-part-types/{id:guid}/deactivate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "sparepart.type.retire", id, true, (a, b, c) => s.SetSparePartTypeActiveAsync(a, id, false, b, c)));
        admin.MapPost("/spare-part-types/{id:guid}/activate", (Guid id, HttpContext ctx, FleetAdmin s) => Command<VersionReason>(ctx, "sparepart.type.activate", id, true, (a, b, c) => s.SetSparePartTypeActiveAsync(a, id, true, b, c)));
        admin.MapGet("/settings/eq", (HttpContext ctx, FleetAdmin s) => Query(ctx, [], () => s.GetSettingsAsync(ctx.RequestAborted)));
        admin.MapPut("/settings/eq", (HttpContext ctx, FleetAdmin s) => Command<EditEqSettings>(ctx, "settings.eq.edit", null, false, s.EditSettingsAsync));

        // ---------------------------------------------------------------- Access matrix, audit, profiles (s4.15, s4.21)
        admin.MapGet("/access", (HttpContext ctx, AccessMatrixAdmin s) => Query(ctx, [], () => s.GetAsync(ctx.RequestAborted)));
        admin.MapPut("/access", async (HttpContext ctx, AccessMatrixAdmin s, IAccessOverrideProvider provider) =>
        {
            var result = await Command<ChangeAccess>(ctx, "access.change", null, true, s.ChangeAsync);
            if (provider is SqlAccessOverrideProvider sql) sql.Invalidate(); // this process applies the change at once (s14.3)
            return result;
        });
        admin.MapGet("/access/changes", (HttpContext ctx, AccessMatrixAdmin s) =>
            Query(ctx, ["roleCode", "featureKey", "cursor", "limit"], () => s.ChangesAsync(ctx.Request.Query["roleCode"], ctx.Request.Query["featureKey"], Cursor(ctx), Limit(ctx), ctx.RequestAborted)));
        admin.MapGet("/audit", (HttpContext ctx, AuditRead s) =>
            Query(ctx, ["entityType", "entityId", "equipmentId", "action", "cursor", "limit"], () => s.AuditAsync(ctx.Request.Query["entityType"], ctx.Request.Query["entityId"],
                Guid.TryParse(ctx.Request.Query["equipmentId"], out var eq) ? eq : null, ctx.Request.Query["action"], Cursor(ctx), Limit(ctx), ctx.RequestAborted)));
        admin.MapGet("/user-profiles", (HttpContext ctx, AuditRead s) =>
            Query(ctx, ["active"], () => s.ProfilesAsync(bool.TryParse(ctx.Request.Query["active"], out var a) ? a : null, ctx.RequestAborted)));
    }

    private static long? Cursor(HttpContext ctx) =>
        ctx.Request.Query["cursor"].ToString() is { Length: > 0 } c ? long.TryParse(c, out var v) ? v : throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.") : null;

    private static int Limit(HttpContext ctx) => int.TryParse(ctx.Request.Query["limit"], out var l) ? l : 50;

    private static async Task<IResult> Query(HttpContext ctx, string[] allowed, Func<Task<object>> read)
    {
        try
        {
            var unknown = ctx.Request.Query.Keys.FirstOrDefault(k => !allowed.Contains(k, StringComparer.Ordinal));
            if (unknown is not null) throw new EqProblemException(400, "unknown_parameter", $"Unknown query parameter {unknown}.");
            return Results.Json(await read(), OutJson);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    private static async Task<IResult> ReadWithBody<TBody>(HttpContext ctx, Func<TBody, Task<object>> read) where TBody : class
    {
        try { return Results.Json(await read(await ReadBodyAsync<TBody>(ctx)), OutJson); }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    /// <summary>
    /// Runs a command through <see cref="CommandRunner"/> (one transaction; POST: Idempotency-Key replay). The actor is the bound
    /// profile resolved by the authorization pipeline, never a body value.
    /// </summary>
    private static async Task<IResult> Command<TBody>(HttpContext ctx, string operation, Guid? target, bool idempotent,
        Func<ActorContext, TBody, CancellationToken, Task<CommandOutcome>> run, Func<CancellationToken, Task>? lockAggregate = null) where TBody : class
    {
        try
        {
            var body = await ReadBodyAsync<TBody>(ctx);
            var resolution = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
            var profile = resolution.Profile ?? throw new EqProblemException(403, "access_not_ready", "Your access to this application is not ready.");
            var key = ctx.Request.Headers["Idempotency-Key"].ToString();
            var actor = new ActorContext(profile.ProfileId, profile.PortalSubjectId, ProblemWriter.CorrelationId(ctx), key.Length > 0 ? key : null);
            var runner = ctx.RequestServices.GetRequiredService<CommandRunner>();
            var approvalReason = ApprovalCommands.Reason(ctx);
            var canonical = ctx.Request.Path + "\n" + JsonSerializer.Serialize(body, OutJson) + (approvalReason is null ? "" : "\n" + approvalReason);
            Guid? equipmentId = operation == "sparepart.designation" && Guid.TryParse(ctx.Request.RouteValues["id"]?.ToString(), out var assetId) ? assetId : null;
            var approvals = ctx.RequestServices.GetRequiredService<ApprovalCommands>();
            var reply = await runner.RunAsync(actor, operation, target?.ToString(), canonical,
                c => approvals.RunAsync(actor, operation, target, equipmentId, body, approvalReason, resolution, token => run(actor, body, token), c),
                ctx.RequestAborted, idempotent, lockAggregate);
            if (reply.Replayed) ctx.Response.Headers["Idempotent-Replayed"] = "true";
            return Results.Content(reply.BodyJson, "application/json; charset=utf-8", statusCode: reply.Status);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    internal static async Task<T> ReadBodyAsync<T>(HttpContext ctx) where T : class
    {
        if (!(ctx.Request.ContentType ?? "").StartsWith("application/json", StringComparison.OrdinalIgnoreCase))
            throw new EqProblemException(415, "unsupported_media_type", "The request body must be JSON.");
        if (ctx.Request.ContentLength is > MaxBodyBytes) throw new EqProblemException(413, "payload_too_large", "The request body is too large.");
        try
        {
            using var buffer = new MemoryStream();
            await ctx.Request.Body.CopyToAsync(buffer, ctx.RequestAborted);
            if (buffer.Length > MaxBodyBytes) throw new EqProblemException(413, "payload_too_large", "The request body is too large.");
            buffer.Position = 0;
            return await JsonSerializer.DeserializeAsync<T>(buffer, BodyJson, ctx.RequestAborted)
                ?? throw new EqProblemException(400, "malformed_request", "The request body is empty.");
        }
        catch (JsonException ex) when (ex.Message.Contains("could not be mapped", StringComparison.Ordinal))
        {
            throw new EqProblemException(400, "unknown_property", "The request body contains a property this endpoint does not accept.");
        }
        catch (JsonException)
        {
            throw new EqProblemException(400, "malformed_request", "The request body is not the expected JSON shape.");
        }
    }
}

public sealed class EqProblemResult(EqProblemException problem) : IResult
{
    public EqProblemException Problem { get; } = problem;

    public Task ExecuteAsync(HttpContext httpContext) => ProblemWriter.WriteAsync(httpContext, Problem);
}
