namespace Cict.EqMaintenance.Infrastructure.Admin;

// Request bodies of the Admin endpoints (API_CONTRACT s4.12-s4.15, s4.19, s4.21). The host reads them strictly: unknown members are
// refused (400 unknown_property). Nullable members are optional; services validate presence where a value is required.

public sealed record CreateMainDefinition(string? Code, string? Name, string? Description, string? Reason);
public sealed record EditDefinition(string? Version, string? Name, string? Description, string? Reason);
public sealed record CreateSubDefinition(string? Code, Guid? MainDefinitionId, string? Name, string? Description, string? Reason);
public sealed record VersionReason(string? Version, string? Reason);

public sealed record CreateEquipmentType(string? Code, string? Name, int? SortOrder);
public sealed record EditEquipmentType(string? Version, string? Name, int? SortOrder);

public sealed record CreateEquipmentModel(string? Code, string? Name, Guid? EquipmentTypeId, string? Description);
public sealed record EditEquipmentModel(string? Version, string? Name, string? Description);

public sealed record ApplicabilityEntryIn(Guid? SubDefinitionId, string? State, string? Note, string? SourceReference);
public sealed record ReplaceApplicability(string? Version, IReadOnlyList<ApplicabilityEntryIn>? Entries);

public sealed record GenerateTemplates(Guid? SceneModelVersionId);
public sealed record CreateTemplate(string? SemanticKey, Guid? SubDefinitionId, string? DisplayName, string? PositionKind, string? Category, string? Uom,
    decimal? NominalQuantity, string? SourceReference);
public sealed record EditTemplate(string? Version, string? SemanticKey, Guid? SubDefinitionId, string? DisplayName, string? PositionKind, string? Category,
    string? Uom, decimal? NominalQuantity);
public sealed record ConfirmTemplates(IReadOnlyList<Guid>? TemplateIds);
public sealed record TemplateSparePart(string? Version, Guid? SparePartTypeId);

public sealed record CreateEquipment(string? Code, string? Name, Guid? EquipmentTypeId, string? SerialNumber, string? Manufacturer, string? CommissionedOn,
    string? InitialStatus, string? InitialStatusReason);
public sealed record EditEquipment(string? Version, string? Code, string? Name, string? SerialNumber, string? Manufacturer, string? CommissionedOn);
public sealed record ReactivateEquipment(string? Version, string? Reason, string? Status, string? StatusReason);
public sealed record ModelAssociation(string? Version, Guid? EquipmentModelId, string? Note);
public sealed record Instantiation(int? TemplateRevision, IReadOnlyList<Guid>? IncludeUnknownSubDefinitionIds);
public sealed record ConfirmPositions(IReadOnlyList<Guid>? PositionIds);
public sealed record AddMechanismInstance(Guid? SubDefinitionId, string? Reason);
public sealed record InstanceStateChange(string? Reason);
public sealed record AddPosition(string? Name, Guid? SubInstanceId, string? SemanticKey, string? Kind, string? Uom, decimal? NominalQuantity, string? Category, string? SourceReference);
public sealed record EditPosition(string? Version, string? Name, Guid? SubInstanceId, string? SemanticKey, string? Kind, string? Uom, decimal? NominalQuantity, string? Category);
public sealed record PositionSparePart(string? Version, bool? IsMajorSparePart, Guid? SparePartTypeId, int? ExpectedLifeMonthsOverride);

public sealed record CreateSparePartType(string? Code, string? Name, int? DefaultExpectedLifeMonths, int? SortOrder);
public sealed record EditSparePartType(string? Version, string? Name, int? DefaultExpectedLifeMonths, int? SortOrder);
public sealed record EditEqSettings(string? Version, int? SparePartDueSoonDays, int? FleetRefreshSeconds);

public sealed record ResolveParameter(string? ParameterCode, string? ScopeType, Guid? ScopeId, decimal? NumericValue, string? TextValue, string? Unit,
    string? Condition, Guid? SelectedObservationId, string? Reason, string? SourceNote);

public sealed record BindingMapping(string? NodeKey, Guid? PartPositionId, Guid? SubInstanceId, string? Note);
public sealed record BindingNoVisual(Guid? PartPositionId, string? Note);
public sealed record ValidateBinding(Guid? SceneModelVersionId, IReadOnlyList<BindingMapping>? Mappings, IReadOnlyList<BindingNoVisual>? NoVisual);
public sealed record ActivateBinding(Guid? BindingId, string? Version);

public sealed record AccessCellChange(string? RoleCode, string? FeatureKey, bool? IsOn);
public sealed record ChangeAccess(long? Version, IReadOnlyList<AccessCellChange>? Changes, string? Reason);
