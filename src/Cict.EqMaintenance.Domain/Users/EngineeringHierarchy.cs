namespace Cict.EqMaintenance.Domain.Users;

public static class EngineeringHierarchy
{
    public const string Department = "Engineering";
    public const string Eq = "EQ";
    public const string Fac = "FAC";
    public const string User = "user";
    public const string SectionHead = "sectionHead";
    public const string Hod = "hod";

    public static bool CanDecide(UserProfile profile, bool admin, bool managementOnly, string section) =>
        profile.IsActive && !managementOnly && (admin || profile.EngineeringLevel == Hod
            || (profile.EngineeringLevel == SectionHead && profile.EngineeringSection == section));
}
