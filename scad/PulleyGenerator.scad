include <BOSL2/std.scad>;

/**
 * Advanced Parametric Belt Pulley Engine
 * Author: [Dein Name / Username]
 * Version: 3.0 (Final Production Release)
 * Description: High-precision generator with symmetric 45-degree chamfers and aligned round screw holes.
 * Fully optimized for MakerWorld Customizer with bilingual support.
 */

/* [⚙️ Pulley Specifications / 同步轮规格] */

// Select the matching belt profile / 选择匹配的皮带齿形
Belt_Profile = "HTD_3mm"; // [MXL, XL, L, T2.5, T5, T10, GT2_2mm: GT2 2mm, GT2_3mm: GT2 3mm, GT2_5mm: GT2 5mm, HTD_3mm: HTD 3mm, HTD_5mm: HTD 5mm]

// Number of teeth on the pulley / 同步轮齿数
Tooth_Count = 20; // [10:1:150]

// Width of the gear/belt surface (mm) / 齿面有效宽度 (毫米)
Gear_Width = 7; // [3:0.5:100]

// Center shaft diameter (mm) / 中心轴孔直径 (毫米)
Shaft_Diameter = 5.0; // [0:0.1:50]

/* [🔩 Shaft Attachment / 轴固定结构] */

// Type of shaft lock mechanic / 轴锁固定机制类型
Attachment_Type = "set_screw"; // [none: Pure Round Shaft / 纯圆孔轴, d_shape: D-Cut Flat Shaft / D型轴切面, set_screw: M3 Nut + Set Screw / M3螺母顶丝孔]

// [Only for D-Cut] Depth of the flat section (mm) / [仅D型轴] 切面压入深度 (毫米)
D_Cut_Depth = 0.5; // [0:0.1:5]

// [Only for Set Screw] Thread clearance diameter (mm) / [仅顶丝孔] 螺丝过孔直径 (毫米)
Screw_Diameter = 3.2;

// [Only for Set Screw] Width across flats for hex nut (mm) / [仅顶丝孔] M3六角螺母对边宽度 (毫米)
Nut_Width = 5.6;

// [Only for Set Screw] Thickness of hex nut (mm) / [仅顶丝孔] M3螺母厚度 (毫米)
Nut_Thickness = 2.4;

/* [💿 Flanges & Features / 挡边与结构] */

// Add side flanges to keep belt in place / 是否添加两侧防脱挡边
Add_Flanges = true;

// Flange height above tooth crest (mm) / 挡边高出齿顶的高度 (毫米)
Flange_Height = 1.5; 

// Flange thickness (mm) / 挡边自身厚度 (毫米)
Flange_Thickness = 1.0;

/* [📷 Aesthetics / 视图与色彩] */

// Color preview in studio / 模型渲染颜色
Model_Color = "#4A4A4A"; // color

/* [Hidden] */
$fa = 1.0;
$fs = 0.1;

// Matrix: [0:Pitch, 1:Backing_Thick, 2:Tooth_Depth, 3:Tooth_Width, 4:Profile_Is_Round, 5:PLD]
function get_profile_specs(type) = 
    (type == "MXL")     ? [2.032, 0.51, 0.51, 1.14, 0, 0.254] :
    (type == "XL")      ? [5.08,  1.27, 1.27, 2.57, 0, 0.38] :
    (type == "L")       ? [9.525, 1.91, 1.91, 4.65, 0, 0.38] :
    (type == "T2.5")    ? [2.5,   0.60, 0.70, 1.50, 0, 0.20] :
    (type == "T5")      ? [5.0,   1.00, 1.20, 2.65, 0, 0.40] :
    (type == "T10")     ? [10.0,  2.30, 2.50, 5.30, 0, 0.60] :
    (type == "GT2_2mm") ? [2.0,   0.76, 0.76, 1.15, 1, 0.254] : 
    (type == "GT2_3mm") ? [3.0,   1.14, 1.38, 1.60, 1, 0.38] :
    (type == "GT2_5mm") ? [5.0,   1.93, 2.21, 2.80, 1, 0.50] :
    (type == "HTD_3mm") ? [3.0,   1.20, 1.17, 1.70, 1, 0.38] : 
    (type == "HTD_5mm") ? [5.0,   1.70, 2.06, 2.95, 1, 0.50] :
                          [2.0,   0.76, 0.76, 1.15, 1, 0.254];

// Hauptausführung
color(Model_Color) generate_pulley_system();

module generate_pulley_system() {
    specs = get_profile_specs(Belt_Profile);
    
    pitch       = specs[0];
    t_depth     = specs[2];
    t_width     = specs[3];
    is_rounded  = specs[4];
    pld         = specs[5];
    
    circumference = Tooth_Count * pitch;
    pitch_radius  = circumference / (2 * PI); 
    outer_radius  = pitch_radius - pld;
    total_height  = Gear_Width + (Add_Flanges ? Flange_Thickness * 2 : 0);
    flange_r      = outer_radius + Flange_Height;

    difference() {
        union() {
            // Mittlerer Hauptzylinder
            cylinder(r = outer_radius, h = Gear_Width, center = true);
            
            // Symmetrische Flansche (Behalten die nützliche supportfreie Fase)
            if (Add_Flanges) {
                translate([0, 0, -Gear_Width/2 - Flange_Thickness])
                    cylinder(r1 = flange_r, r2 = outer_radius, h = Flange_Thickness, center = false);
                translate([0, 0, Gear_Width/2])
                    cylinder(r1 = outer_radius, r2 = flange_r, h = Flange_Thickness, center = false);
            }
        }
        
        // Zähne radial subtrahieren
        for (i = [0 : Tooth_Count - 1]) {
            rotate([0, 0, i * (360 / Tooth_Count)])
                translate([outer_radius, 0, 0])
                    build_pulley_tooth_cutter(t_width, t_depth, Gear_Width + 0.1, is_rounded);
        }
        
        // BASIS-BOHRUNG + D-CUT LOGIK
        if (Shaft_Diameter > 0) {
            difference() {
                cylinder(r = Shaft_Diameter / 2, h = total_height + 5, center = true);
                
                if (Attachment_Type == "d_shape") {
                    translate([Shaft_Diameter / 2 - D_Cut_Depth, -Shaft_Diameter, -total_height])
                        cube([Shaft_Diameter, Shaft_Diameter * 2, total_height * 2]);
                }
            }
        }
        
        // RECHTWINKLIGER TUNNEL FÜR MADENSCHRAUBE + MUTTER
        if (Attachment_Type == "set_screw" && Shaft_Diameter > 0) {
            // 1. Klassisches, rein kreisrundes Schraubenloch
            // Ausrichtung korrigiert auf [0, 90, 90] für eine exakte Bohrung entlang der Y-Achse
            rotate([0, 90, 90])
                cylinder(r = Screw_Diameter / 2, h = outer_radius * 3, center = true);
            
            // 2. Vertikale Tasche für die Sechskantmutter (Nut-Slot)
            let (dist_from_center = outer_radius - Nut_Thickness - 1.5) {
                translate([0, dist_from_center, 0])
                    cube([Nut_Width, Nut_Thickness, total_height + 0.2], center = true);
            }
        }
    }
}

// Erzeugt das mathematisch korrekte Negativ-Profil
module build_pulley_tooth_cutter(w, d, h, is_rounded) {
    linear_extrude(height = h, center = true) {
        if (is_rounded == 1) {
            r_arc = (w*w) / (8*d) + d/2;
            steps = 24;
            polygon(points = concat(
                [[0.05, -w/2]],
                [for (i = [0 : steps]) 
                    let (
                        x = -w/2 + (w * i / steps),
                        y = -d + (r_arc - sqrt(max(0, r_arc*r_arc - x*x)))
                    ) [y, x]
                ],
                [[0.05, w/2]]
            ));
        } else {
            polygon(points = [
                [0.05, -w / 2],
                [-d, -w / 3.5],
                [-d, w / 3.5],
                [0.05, w / 2]
            ]);
        }
    }
}
