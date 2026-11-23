//
// Compound Gear Generator V2 — Big Gear + Coaxial Pinion
// Generatore Ingranaggio Composto V2 — Ruota + Pignone Coassiale
// Generador de Engranaje Compuesto V2 — Rueda + Piñón Coaxial
// 复合齿轮生成器 V2 — 大齿轮 + 同轴小齿轮
//
// EN: Enter tooth count + total diameter (mm). No engineering knowledge needed.
// IT: Inserisci numero denti + diametro totale (mm). Nessuna conoscenza tecnica richiesta.
// ES: Ingresa número de dientes + diámetro total (mm). No se requieren conocimientos técnicos.
// ZH: 输入齿数 + 总直径（mm）。无需工程知识。
//
// EN — FEATURES:
//   ✔ Big gear + coaxial pinion (toothed or smooth) in one piece
//   ✔ Internal recess/step on big gear faces (optional)
//   ✔ Hollow hub / through-hole (optional)
//   ✔ Helical / herringbone teeth (optional)
//   ✔ 4 languages: EN / IT / ES / ZH
//
// IT — FUNZIONI:
//   ✔ Ruota grande + pignone coassiale (dentato o liscio) in un unico pezzo
//   ✔ Scasso/gradino interno sulle facce della ruota (opzionale)
//   ✔ Mozzo cavo / foro passante (opzionale)
//   ✔ Denti elicoidali / a doppia elica (opzionale)
//   ✔ 4 lingue: EN / IT / ES / ZH
//
// ES — CARACTERÍSTICAS:
//   ✔ Rueda principal + piñón coaxial (dentado o liso) en una sola pieza
//   ✔ Rebaje/escalón interno en las caras de la rueda (opcional)
//   ✔ Cubo hueco / agujero pasante (opcional)
//   ✔ Dientes helicoidales / en espiga (opcional)
//   ✔ 4 idiomas: EN / IT / ES / ZH
//
// ZH — 功能：
//   ✔ 大齿轮 + 同轴小齿轮（有齿或光滑）一体成型
//   ✔ 大齿轮端面内台阶凹槽（可选）
//   ✔ 空心轮毂 / 通孔（可选）
//   ✔ 螺旋齿 / 人字齿（可选）
//   ✔ 4种语言：EN / IT / ES / ZH
//
// Requires / Richiede / Requiere / 需要: BOSL2
//   https://github.com/BelfrySCAD/BOSL2
//

include <BOSL2/std.scad>;
include <BOSL2/gears.scad>;


// =================== 0) Language / Lingua / Idioma / 语言 ====================

/* [Language / Lingua / Idioma / 语言] */

// UI language for echo output and 3D labels / Lingua per echo e label 3D / Idioma para eco y etiquetas 3D / 界面语言（用于回显和3D标签）
Language = "en"; // [en: English, it: Italiano, es: Español, zh: 中文]


// =================== 1) General / Generale / General / 一般参数 ==============

/* [General / Generale / General / 一般参数] */

// Pressure angle — 20° standard / Angolo di pressione — 20° standard / Ángulo de presión — 20° estándar / 压力角（20°标准）
Pressure_Angle = 20; // [14.5:0.5:30.0]


// =================== 2) Big Gear / Ruota principale / Rueda principal / 大齿轮 =

/* [Big Gear / Ruota principale / Rueda principal / 大齿轮] */

// Number of teeth — big gear / Numero denti ruota / Número de dientes rueda / 大齿轮齿数
Big_Teeth = 40; // [4:1:300]

// TOTAL outer diameter in mm (tooth tip to tip) / Diametro TOTALE (punta dei denti, mm) / Diámetro TOTAL (mm, punta de diente a punta) / 总直径（mm，齿顶到齿顶）
Big_Diam_Tot = 40.000; // [1.000:0.001:500.000]

// Thickness / Spessore (mm) / Espesor (mm) / 厚度（mm）
Big_Thickness = 6.000; // [0.100:0.100:100.000]


/* [Big Gear - read only / Ruota - solo lettura / Rueda - solo lectura / 大齿轮-只读] */

// [AUTO] Tooth size = Diam/(Teeth+2) — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Big_Taglia_Dente = 0;

// [AUTO] Pitch diameter — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Big_Diam_Utile = 0;

// [AUTO] Base diameter (approx) — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Big_Diam_Base = 0;


// =================== 2B) Recess / Scasso / Rebaje / 台阶凹槽 =================

/* [Big Gear Recess / Scasso ruota / Rebaje rueda / 大齿轮台阶] */

// Enable recess on big gear faces / Abilita scasso sulle facce della ruota / Habilitar rebaje en caras de la rueda / 启用大齿轮端面台阶凹槽
Big_Step_Enable = false;

// Enable recess on +Z face / Abilita scasso lato +Z / Habilitar rebaje lado +Z / 启用+Z面台阶
Big_Step_Enable_Pos = true;

// Enable recess on -Z face / Abilita scasso lato -Z / Habilitar rebaje lado -Z / 启用-Z面台阶
Big_Step_Enable_Neg = true;

// Mirror recess on both sides / Scasso simmetrico su entrambi i lati / Rebaje simétrico en ambas caras / 两侧对称台阶
Big_Step_Symmetric = true;

// Recess outer diameter +Z (mm) / Diametro scasso lato +Z (mm) / Diámetro rebaje +Z (mm) / +Z侧台阶外径（mm）
Big_Step_Diam_Pos = 25.000; // [0.000:0.100:500.000]

// Recess depth +Z (mm) / Profondità scasso lato +Z (mm) / Profundidad rebaje +Z (mm) / +Z侧台阶深度（mm）
Big_Step_Depth_Pos = 1.500; // [0.000:0.100:50.000]

// Recess outer diameter -Z — used only if not symmetric / Diametro scasso -Z — solo se non simmetrico / Diámetro rebaje -Z — solo si no simétrico / -Z侧台阶外径（非对称时）
Big_Step_Diam_Neg = 25.000; // [0.000:0.100:500.000]

// Recess depth -Z — used only if not symmetric / Profondità scasso -Z — solo se non simmetrico / Profundidad rebaje -Z — solo si no simétrico / -Z侧台阶深度（非对称时）
Big_Step_Depth_Neg = 1.500; // [0.000:0.100:50.000]

// Safety margin around pinion base (keeps it solid) / Margine keepout attorno alla base del pignone (la mantiene piena) / Margen keepout alrededor de la base del piñón / 小齿轮基部保护边距（保持实心）
Big_Step_Keepout_Extra = 0.20; // [0.00:0.05:5.00]


// =================== 3) Pinion / Pignone / Piñón / 小齿轮 ====================

/* [Pinion / Pignone / Piñón / 小齿轮] */

// Number of teeth — pinion / Numero denti pignone / Número de dientes piñón / 小齿轮齿数
Pinion_Teeth = 12; // [4:1:300]

// TOTAL outer diameter — pinion (mm) / Diametro TOTALE pignone (mm) / Diámetro TOTAL piñón (mm) / 小齿轮总直径（mm）
Pinion_Diam_Tot = 12.000; // [1.000:0.001:500.000]

// Pinion thickness (mm) / Spessore pignone (mm) / Espesor piñón (mm) / 小齿轮厚度（mm）
Pinion_Thickness = 6.000; // [0.100:0.100:100.000]

// Smooth pinion — cylinder instead of toothed gear / Pignone liscio — cilindro senza denti / Piñón liso — cilindro sin dientes / 光滑小齿轮（无齿圆柱）
Pinion_Smooth = false;

// Smooth pinion diameter (mm) — used only if Pinion_Smooth = true / Diametro pignone liscio (mm) — solo se Pinion_Smooth = true / Diámetro piñón liso (mm) — solo si Pinion_Smooth = true / 光滑小齿轮直径（mm），仅当Pinion_Smooth=true时使用
Pinion_Smooth_Diam = 10.000; // [0.100:0.100:500.000]


/* [Pinion - read only / Pignone - solo lettura / Piñón - solo lectura / 小齿轮-只读] */

// [AUTO] Pinion tooth size — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Pinion_Taglia_Dente = 0;

// [AUTO] Pinion pitch diameter — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Pinion_Diam_Utile = 0;

// [AUTO] Pinion base diameter (approx) — DO NOT MODIFY / NON MODIFICARE / NO MODIFICAR / 请勿修改
Pinion_Diam_Base = 0;


// =================== 4) Hub & Shaft / Mozzo & Albero / Cubo & Eje / 轮毂和轴 =

/* [Hub & Shaft / Mozzo & Albero / Cubo & Eje / 轮毂和轴] */

// Shaft outer diameter (mm) / Diametro esterno albero/mozzo (mm) / Diámetro exterior eje/cubo (mm) / 轴/轮毂外径（mm）
Shaft_Diam = 6.000; // [0.100:0.100:100.000]

// Shaft protrusion on +Z side (mm) / Sporgenza albero lato +Z (mm) / Saliente eje lado +Z (mm) / +Z方向轴延伸长度（mm）
Shaft_Len_Pos = 12.000; // [0.000:0.100:200.000]

// Shaft protrusion on -Z side (mm) / Sporgenza albero lato -Z (mm) / Saliente eje lado -Z (mm) / -Z方向轴延伸长度（mm）
Shaft_Len_Neg = 4.000; // [0.000:0.100:200.000]

// Enable hollow hub / through-hole / Abilita mozzo cavo / foro passante / Habilitar cubo hueco / agujero pasante / 启用空心轮毂/通孔
Shaft_Hole_Enable = false;

// Through-hole diameter (mm) — used only if Shaft_Hole_Enable = true / Diametro foro passante (mm) — solo se Shaft_Hole_Enable = true / Diámetro agujero pasante (mm) — solo si Shaft_Hole_Enable = true / 通孔直径（mm），仅当Shaft_Hole_Enable=true时使用
Shaft_Hole_Diam = 4.000; // [0.000:0.100:100.000]

// Extra height added to through-hole to avoid coplanar artifacts / Extra altezza foro per evitare artefatti coplanari / Altura extra del agujero para evitar artefactos coplanares / 通孔额外高度（防止共面伪影）
Shaft_Hole_Extra = 0.60; // [0.00:0.10:5.00]


// =================== 5) Pinion Placement / Posizionamento / Posición / 位置 ===

/* [Pinion Placement / Posizionamento pignone / Posición piñón / 小齿轮位置] */

// Gap between big gear face and pinion base (mm) — 0 = flush / Distanza tra faccia ruota e base pignone (mm) — 0 = a contatto / Distancia entre cara rueda y base piñón (mm) — 0 = ras / 大齿轮端面到小齿轮底面间距（mm），0=贴合
Pinion_Base_Offset = 0.000; // [0.000:0.100:200.000]

// Place pinion on +Z side (true) or -Z side (false) / Pignone sul lato +Z (true) o lato -Z (false) / Piñón en lado +Z (true) o lado -Z (false) / 小齿轮在+Z侧(true)或-Z侧(false)
Pinion_Same_Side = true;


// =================== 6) Teeth & Helix / Denti & Elica / Dientes & Hélice / 齿形和螺旋 =

/* [Teeth & Helix (advanced) / Denti & Elica (avanzato) / Dientes & Hélice (avanzado) / 齿形和螺旋（高级）] */

// Big gear helical angle — 0=straight, +left-hand, -right-hand / Angolo elica ruota — 0=dritto, +sinistra, -destra / Ángulo helicoidal rueda — 0=recto, +izquierda, -derecha / 大齿轮螺旋角（0=直齿，+左旋，-右旋）
Big_Helical_Angle = 0; // [-60:1:60]

// Pinion helical angle — same sign convention / Angolo elica pignone — stessa convenzione / Ángulo helicoidal piñón — misma convención / 小齿轮螺旋角（同方向约定）
Pinion_Helical_Angle = 0; // [-60:1:60]

// Herringbone (double-helix) — requires Helical_Angle ≠ 0 / Doppia elica (herringbone) — richiede angolo elica ≠ 0 / Doble hélice (espiga) — requiere ángulo ≠ 0 / 人字齿（需要螺旋角≠0）
Herringbone = false;


// =================== 7) Preview & Measurements / Anteprima / Vista previa / 预览 =

/* [Preview & Measurements / Anteprima & Misure / Vista previa & Medidas / 预览和尺寸] */

// Show bounding box in preview — DISABLE before STL export / Mostra box di ingombro in anteprima — DISABILITA prima dell'export STL / Mostrar caja límite — DESHABILITAR antes de exportar STL / 显示包围盒（导出STL前请关闭）
Show_Debug_Box = false;

// Show engraved dimension labels — DISABLE before STL export / Mostra etichette 3D con misure — DISABILITA prima dell'export STL / Mostrar etiquetas 3D grabadas — DESHABILITAR antes de exportar STL / 显示刻印尺寸标签（导出STL前请关闭）
Show_Dimension_Labels = false;

// Rendering quality preset / Qualità di rendering / Calidad de renderizado / 渲染质量
Resolution = 3; // [4: Ultra, 3: High/Alto/Alta/高, 2: Medium/Medio/Media/中, 1: Low/Basso/Baja/低]

// Preview color / Colore anteprima / Color vista previa / 预览颜色
Color = "#d2eeff"; // color


// =================== 8) Hidden — Calculations / Calcoli / Cálculos / 计算 ===

/* [Hidden] */

Face = (Resolution == 4) ? [1, 0.1]
    : (Resolution == 3) ? [2, 0.2]
    : (Resolution == 2) ? [3, 0.2]
    : [4, 0.4];

$fa = Face[0];
$fs = Face[1];

Clearance = 0.4;
Backlash  = 0;

// ---- Tooth sizes (calculated from Diam and Teeth) ----
Big_Taglia_Dente    = Big_Diam_Tot    / (Big_Teeth    + 2);
Pinion_Taglia_Dente = Pinion_Diam_Tot / (Pinion_Teeth + 2);

// ---- Derived diameters ----
Big_Diam_Utile = Big_Taglia_Dente * Big_Teeth;
Big_Diam_Base  = Big_Taglia_Dente * (Big_Teeth - 2.5);

Pinion_Diam_Utile = Pinion_Taglia_Dente * Pinion_Teeth;
Pinion_Diam_Base  = Pinion_Taglia_Dente * (Pinion_Teeth - 2.5);

// ---- Effective outer diameters ----
Big_OD_Eff = Big_Diam_Tot;

Pinion_OD_Eff =
    Pinion_Smooth ? Pinion_Smooth_Diam : Pinion_Diam_Tot;

// ---- Z extents ----
function _pinion_center_z() =
    Pinion_Same_Side
        ? ( Big_Thickness/2 + Pinion_Base_Offset + Pinion_Thickness/2 )
        : ( -Big_Thickness/2 - Pinion_Base_Offset - Pinion_Thickness/2 );

function _big_min_z()     = -Big_Thickness/2;
function _big_max_z()     =  Big_Thickness/2;
function _pinion_min_z()  = _pinion_center_z() - Pinion_Thickness/2;
function _pinion_max_z()  = _pinion_center_z() + Pinion_Thickness/2;
function _shaft_min_z()   = -Shaft_Len_Neg;
function _shaft_max_z()   =  Shaft_Len_Pos;

function _overall_min_z() = min(_big_min_z(), _pinion_min_z(), _shaft_min_z());
function _overall_max_z() = max(_big_max_z(), _pinion_max_z(), _shaft_max_z());
function _overall_len()   = _overall_max_z() - _overall_min_z();
function _overall_diam()  = 2 * max(Big_OD_Eff/2, Pinion_OD_Eff/2, Shaft_Diam/2);

// ---- Multi-language text helper ----
function _t(en, it, es, zh) =
    Language == "it" ? it :
    Language == "es" ? es :
    Language == "zh" ? zh :
    en;

// ---- Recess safety clamps ----
function _safe_step_diam(d)  = min(d, Big_Diam_Base);
function _safe_step_depth(h) = min(max(h, 0), Big_Thickness);


// =================== ECHO DIMENSIONS ========================================

module _echo_dims() {
    echo(_t("=== PART DIMENSIONS (mm) ===",
            "=== DIMENSIONI PEZZO (mm) ===",
            "=== DIMENSIONES PIEZA (mm) ===",
            "=== 零件尺寸 (mm) ==="));
    echo(str(_t("Big gear total Ø:    ",
                "Ruota Ø totale:      ",
                "Rueda Ø total:       ",
                "大齿轮总直径：      "), Big_OD_Eff, " mm"));
    echo(str(_t("Pinion total Ø:      ",
                "Pignone Ø totale:    ",
                "Piñón Ø total:       ",
                "小齿轮总直径：      "), Pinion_OD_Eff, " mm"));
    echo(str(_t("Max part Ø:          ",
                "Ø massimo pezzo:     ",
                "Ø máximo pieza:      ",
                "零件最大直径：      "), _overall_diam(), " mm"));
    echo(str(_t("Total length:        ",
                "Lunghezza totale:    ",
                "Longitud total:      ",
                "总长度：            "), _overall_len(), " mm"));
    echo(str(_t("Big gear tooth size: ",
                "Taglia dente ruota:  ",
                "Módulo diente rueda: ",
                "大齿轮齿模：        "), round(Big_Taglia_Dente*1000)/1000, " mm"));
    echo(str(_t("Pinion tooth size:   ",
                "Taglia dente pignone:",
                "Módulo diente piñón: ",
                "小齿轮齿模：        "), round(Pinion_Taglia_Dente*1000)/1000, " mm"));
    if (abs(Big_Taglia_Dente - Pinion_Taglia_Dente) > 0.01)
        echo(str(_t("⚠ WARNING: tooth sizes differ! Gears may not mesh. Δ=",
                    "⚠ ATTENZIONE: taglie dente diverse! Gli ingranaggi potrebbero non ingranare. Δ=",
                    "⚠ ADVERTENCIA: módulos diferentes. Los engranajes pueden no engranar. Δ=",
                    "⚠ 警告：齿模不同！齿轮可能无法正常啮合。Δ="),
                  round(abs(Big_Taglia_Dente - Pinion_Taglia_Dente)*1000)/1000, " mm"));
}


// =================== DEBUG VISUALS ==========================================

module debug_visuals() {
    total_d   = _overall_diam();
    total_len = _overall_len();
    z_center  = (_overall_min_z() + _overall_max_z()) / 2;

    if (Show_Debug_Box)
        %translate([0,0,z_center])
            cube([total_d, total_d, total_len], center = true);

    if (Show_Dimension_Labels) {
        big_txt = round(Big_OD_Eff*100)/100;
        pin_txt = round(Pinion_OD_Eff*100)/100;
        len_txt = round(total_len*100)/100;

        label = str(
            _t("Big Ø=","Ruota Ø=","Rueda Ø=","大Ø="), big_txt, "  ",
            _t("Pin Ø=","Pign Ø=","Piñ Ø=","小Ø="),  pin_txt, "  ",
            "L=", len_txt, " mm"
        );

        ts = max(total_d * 0.065, 2);
        translate([0, -total_d * 0.75, _overall_min_z() - 1.2])
            linear_extrude(height = 0.8)
                text(label, size = ts, halign = "center", valign = "top");
    }
}


// =================== MAIN RENDER ============================================

module main() {
    _echo_dims();
    debug_visuals();
    color(Color)
        compound_spur_gear_with_pinion();
}

main();


// =================== GEOMETRY ===============================================

// ---- BIG GEAR (with optional ring recess + pinion keepout) -----------------

module big_gear_with_internal_step() {

    step_d_pos = _safe_step_diam(Big_Step_Diam_Pos);
    step_h_pos = _safe_step_depth(Big_Step_Depth_Pos);
    step_d_neg = Big_Step_Symmetric ? step_d_pos : _safe_step_diam(Big_Step_Diam_Neg);
    step_h_neg = Big_Step_Symmetric ? step_h_pos : _safe_step_depth(Big_Step_Depth_Neg);

    // Keepout: ring cutter avoids removing material under pinion base
    Keepout_Diam = Pinion_OD_Eff + Big_Step_Keepout_Extra * 2;

    module step_ring_cutter(step_d, step_h) {
        if (step_d > Keepout_Diam && step_h > 0) {
            difference() {
                cyl(d = step_d,       h = step_h + 0.02, center = true);
                cyl(d = Keepout_Diam, h = step_h + 0.04, center = true);
            }
        }
    }

    difference() {
        spur_gear(
            circ_pitch     = undef,
            mod            = Big_Taglia_Dente,
            teeth          = Big_Teeth,
            thickness      = Big_Thickness,
            pressure_angle = Pressure_Angle,
            shaft_diam     = 0,
            helical        = Big_Helical_Angle,
            herringbone    = Herringbone,
            backlash       = Backlash,
            clearance      = Clearance
        );

        // +Z recess
        if (Big_Step_Enable && Big_Step_Enable_Pos && step_d_pos > 0 && step_h_pos > 0)
            translate([0, 0, Big_Thickness/2 - step_h_pos/2])
                step_ring_cutter(step_d_pos, step_h_pos);

        // -Z recess
        if (Big_Step_Enable && Big_Step_Enable_Neg && step_d_neg > 0 && step_h_neg > 0)
            translate([0, 0, -Big_Thickness/2 + step_h_neg/2])
                step_ring_cutter(step_d_neg, step_h_neg);
    }
}


// ---- PINION (toothed or smooth) --------------------------------------------

module pinion_body() {
    pz = _pinion_center_z();

    if (Pinion_Smooth) {
        translate([0, 0, pz])
            cyl(d = Pinion_Smooth_Diam, h = Pinion_Thickness, center = true);
    } else {
        translate([0, 0, pz])
            spur_gear(
                circ_pitch     = undef,
                mod            = Pinion_Taglia_Dente,
                teeth          = Pinion_Teeth,
                thickness      = Pinion_Thickness,
                pressure_angle = Pressure_Angle,
                shaft_diam     = 0,
                helical        = Pinion_Helical_Angle,
                herringbone    = Herringbone,
                backlash       = Backlash,
                clearance      = Clearance
            );
    }
}


// ---- SHAFT / HUB -----------------------------------------------------------

module shaft_body() {
    sh = _shaft_max_z() - _shaft_min_z();
    sm = (_shaft_max_z() + _shaft_min_z()) / 2;
    translate([0, 0, sm])
        cyl(d = Shaft_Diam, h = sh, center = true);
}


// ---- ASSEMBLY + OPTIONAL THROUGH-HOLE --------------------------------------

module compound_spur_gear_with_pinion() {
    difference() {
        union() {
            big_gear_with_internal_step();
            pinion_body();
            shaft_body();
        }

        // Global through-hole (hollow hub)
        if (Shaft_Hole_Enable && Shaft_Hole_Diam > 0) {
            zc = (_overall_min_z() + _overall_max_z()) / 2;
            translate([0, 0, zc])
                cyl(d = Shaft_Hole_Diam,
                    h = _overall_len() + Shaft_Hole_Extra,
                    center = true);
        }
    }
}
