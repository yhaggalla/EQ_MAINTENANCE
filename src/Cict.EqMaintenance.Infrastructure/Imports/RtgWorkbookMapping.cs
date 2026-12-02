namespace Cict.EqMaintenance.Infrastructure.Imports;

internal static class RtgWorkbookMapping
{
    // D-468: tyre numbering follows the confirmed diesel tank side / opposite side crosswalk.
    // Numbered trolley wheels use the trolley area anchor.
    internal static string? PositionKey(PartWorkbookRow row) => row.Component.Trim() switch
    {
        "Hoist motor" => "hoist.motor.main",
        "Hoist reducer" => "hoist.reducer.main",
        "Hoist drum" => "hoist.drum.main",
        "High speed (motor) coupling" => "hoist.hs-coupling.main",
        "Drum (low speed) coupling" => "hoist.drum-coupling.main",
        "Hoist high speed brake 01" => "hoist.brake.a",
        "Hoist high speed brake 02" => "hoist.brake.b",
        "Trolley geared motor 01" => "trolley.drive.a",
        "Trolley geared motor 02" => "trolley.drive.b",
        "Trolley brake 01" => "trolley.drive-brake.a",
        "Trolley brake 02" => "trolley.drive-brake.b",
        "Energy chain" => "trolley-drive.energy-chain.main",
        "Cable basket" when row.Assembly == "Headblock" => "hoist.spreader-cable.basket",
        "Headblock main frame" => "headblock.frame.main",
        "Junction box" when row.Assembly == "Headblock" => "headblock.junction-box.main",
        "Drop Cable" => "hoist.spreader-cable.drop",
        "Operator seat (adjustable)" => "cabin.seat.main",
        "Left control console" => "cabin.console.left",
        "Right control console" => "cabin.console.right",
        "Cabin air conditioner / heater" => "cabin.aircon.main",
        "Diesel engine" => "engine.main",
        "Radiator" => "auxiliary.radiator.main",
        "Gantry tyre 01" => "gantry.tyre.left.rear.outer",
        "Gantry tyre 02" => "gantry.tyre.left.rear.inner",
        "Gantry tyre 03" => "gantry.tyre.left.front.inner",
        "Gantry tyre 04" => "gantry.tyre.left.front.outer",
        "Gantry tyre 05" => "gantry.tyre.right.rear.outer",
        "Gantry tyre 06" => "gantry.tyre.right.rear.inner",
        "Gantry tyre 07" => "gantry.tyre.right.front.inner",
        "Gantry tyre 08" => "gantry.tyre.right.front.outer",
        _ when Numbered(row.Component, "Hoist wire rope ", 8) is { } rope => $"reeving.rope.route-{rope}",
        _ when Numbered(row.Component, "Adjusting screw rod / turnbuckle ", 8) is { } socket => $"headblock.rope-socket.{socket}",
        _ => null,
    };

    internal static (string Code, string Anchor) SubAssembly(PartWorkbookRow row) => row.Assembly switch
    {
        "Gantry Travelling (8 wheels / 4 bogies)" when row.SubAssembly == "Tyre & rim" => ("044", "container.gantry"),
        "Gantry Travelling (8 wheels / 4 bogies)" => ("041", "container.gantry"),
        "Hoist Drive" => ("011", "container.hoist"),
        "Wire Rope Reeving" or "Load Sensing" => ("015", "container.hoist"),
        "Energy Chain System" => ("023", "container.trolley"),
        "Operator Cabin" => ("141", "container.cabin"),
        "Headblock" => ("062", "container.suspended"),
        "Spreader" => ("061", "container.suspended"),
        "Power Unit" when row.SubAssembly == "Battery" => ("094", "auxiliary.battery.area"),
        "Power Unit" => ("091", "container.power-room"),
        "E-Room" => ("071", "container.electrical-room"),
        "Gantry Frame" => ("151", "container.frame"),
        "Access" => ("151", "container.access"),
        "Lighting & Signals" => ("131", "container.frame"),
        _ => ("021", "container.trolley"),
    };

    private static int? Numbered(string name, string prefix, int max) =>
        name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && int.TryParse(name.AsSpan(prefix.Length), out var number)
            && number >= 1 && number <= max ? number : null;
}
