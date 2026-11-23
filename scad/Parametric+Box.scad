// Parametric box
// by aSamu3l
// https://samu3l.it/

/* [Main Parameters] */
// Outer length of the box (mm)
length = 100;
// Outer width of the box (mm)
width = 100;
// Height of the box body (mm)
body_height = 30;
// Wall thickness (mm)
thickness = 2.5;

/* [Lid Parameters] */
// Lid thickness (mm)
lid_thickness = 3;
// Screw hole diameter (mm)
screw_diameter = 2.7; // Suitable for M3 screws
// Screw head diameter (mm)
screw_head_diameter = 5;
// Screw head recess depth (mm)
screw_head_depth = 2;

/* [Snap-Fit System] */
// Snap-fit guide height (mm)
guide_height = 4;
// Snap-fit tolerance (mm)
snap_fit_tolerance = 0.2;
// Radial thickness of the guide (mm)
guide_thickness = 1.5;
// Snap-fit depth (mm)
snap_fit_depth = 3;

/* [Fillets/Rounding] */
// Corner radius (mm) – applied to both box and lid
corner_radius = 5;

/* [Advanced Options] */
// Bottom thickness of the box (mm)
bottom_thickness = 2.5;
// Screw pillar diameter (mm)
pillar_diameter = 6;
// Distance of pillars from the internal edge (mm)
pillar_offset = 1;

/* [Rendering Quality] */
resolution = 200; // [50: Draft, 100: Normal, 200: High]

$fn = resolution;

// ======================= MAIN MODULES =======================

module box() {
    // Compute inner dimensions
    inner_radius = max(0, corner_radius - thickness);
    inner_length = length - 2*thickness;
    inner_width = width - 2*thickness;
    inner_height = body_height - bottom_thickness;

    // Calculate outer radius for snap-fit groove
    outer_groove_radius = inner_radius + guide_thickness;

    difference() {
        // Outer box shape
        rounded_cuboid_3D(length, width, body_height, corner_radius);

        // Inner hollow
        translate([thickness, thickness, bottom_thickness])
        rounded_cuboid_3D(
            inner_length,
            inner_width,
            inner_height + 0.1,
            inner_radius
        );

        // Snap-fit groove for lid guide
        translate([thickness - guide_thickness,
                   thickness - guide_thickness,
                   body_height - snap_fit_depth])
        difference() {
            // Outer groove shape
            rounded_cuboid_3D(
                inner_length + 2*guide_thickness,
                inner_width + 2*guide_thickness,
                snap_fit_depth + 0.1,
                outer_groove_radius
            );

            // Inner hollow of groove
            translate([guide_thickness, guide_thickness, -0.05])
            rounded_cuboid_3D(
                inner_length,
                inner_width,
                snap_fit_depth + 0.2,
                inner_radius
            );
        }
    }

    // Screw pillars in the internal corners
    for (pos = pillar_positions()) {
        translate(pos)
        difference() {
            // Solid pillar
            cylinder(d = pillar_diameter, h = inner_height + bottom_thickness);

            // Screw hole (does not go through the bottom)
            translate([0, 0, bottom_thickness + 0.1])
            cylinder(d = screw_diameter + 0.2, h = inner_height + 1);
        }
    }
}

module lid() {
    // Compute inner dimensions
    inner_radius = max(0, corner_radius - thickness);
    inner_length = length - 2*thickness;
    inner_width = width - 2*thickness;

    // Calculate outer radius for snap-fit guide
    outer_guide_radius = inner_radius + guide_thickness;

    // Main lid body
    difference() {
        rounded_cuboid_3D(length, width, lid_thickness, corner_radius);

        // Screw holes with countersinks
        for (pos = pillar_positions()) {
            translate([pos[0], pos[1], -0.1]) {
                // Through hole for screw
                cylinder(d = screw_diameter + 0.2, h = lid_thickness/2);

                // Screw head recess
                translate([0, 0, lid_thickness - screw_head_depth])
                cylinder(d = screw_head_diameter, h = screw_head_depth + 0.1);
            }
        }
    }

    // Snap-fit guide (lid side)
    translate([thickness - guide_thickness,
               thickness - guide_thickness,
               -guide_height])
    difference() {
        // Outer guide shape
        rounded_cuboid_3D(
            inner_length + 2*guide_thickness,
            inner_width + 2*guide_thickness,
            guide_height,
            outer_guide_radius
        );

        // Inner hollow of the guide
        translate([guide_thickness, guide_thickness, -0.1])
        rounded_cuboid_3D(
            inner_length,
            inner_width,
            guide_height + 0.2,
            inner_radius
        );
    }
}

// ======================= FUNCTIONS & UTILITIES =======================

// Computes the positions of the screw pillars in the internal corners
function pillar_positions() =
    let(
        inner_radius = max(0, corner_radius - thickness),
        offset = thickness + inner_radius + pillar_offset
    ) [
    [offset, offset, 0],
    [length - offset, offset, 0],
    [length - offset, width - offset, 0],
    [offset, width - offset, 0]
];

// Rounded cuboid module
module rounded_cuboid_3D(l, w, h, r) {
    hull() {
        for (x = [r, l - r]) {
            for (y = [r, w - r]) {
                translate([x, y, 0]) cylinder(r = r, h = h);
            }
        }
    }
}

// ======================= TEST RENDERING =======================

module mw_plate_1() {
    color("#FFFFFF")
    box([10, 10, 10]);
}

module mw_plate_2() {
    rotate([0, 180, 0])
    color("#FFFFFF")
    lid([10, 10, 10]);
}
