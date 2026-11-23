// ====================================================================
// CERNIERA ROTOTRASLANTE TIPO AUTOBUS - HEAVY DUTY (PETG-CF)
// ====================================================================

$fn = 60; 

// --- PARAMETRI GEOMETRICI RINFORZATI ---
interasse_base = 50;          // Distanza perni staffa fissa (mm)
interasse_anta = 50;          // Distanza perni staffa mobile (mm)

lunghezza_biella = 130;       // Interasse fori biella (mm)
spessore_biella = 10;         // Spessore biella (Portato a 10mm per max rigidità)
gioco_fessura = 0.8;          // Gioco per inserimento rondelle nylon
altezza_fessura = spessore_biella + gioco_fessura; 

spessore_flangia = 6.5;       // Pareti a C rinforzate (mm)
altezza_C = altezza_fessura + (2 * spessore_flangia); 
profondita_fessura = 22;      

d_perno = 4.3;                 // Fori perni M4 (mm)
d_vite_legno = 4.5;            // Fori fissaggio vite 4mm (mm)

spessore_parete_vert = 6;      // Piastra di fissaggio rinforzata (mm)
altezza_flangia_vert = 55;     

// --- SELEZIONE PEZZO ---
// 0 = Set completo (da disporre sul piatto A1)
modo = 0; 

if (modo == 0) {
    translate([0, 0, 0])   staffa_montante_hd();
    translate([0, 60, 0])  biella_autobus_hd();
    translate([0, 140, 0]) biella_autobus_hd();
    translate([0, 220, 0]) staffa_anta_hd();
}

// ====================================================================
// MODULI RINFORZATI
// ====================================================================

module staffa_montante_hd() {
    union() {
        translate([0, 0, (altezza_flangia_vert - altezza_C)/2])
        difference() {
            cube([interasse_base + 34, 30, altezza_C]);
            
            // Fessura C
            translate([-1, 30 - profondita_fessura, spessore_flangia])
                cube([interasse_base + 36, profondita_fessura + 2, altezza_fessura]);
            
            // Fori M4 perni
            translate([17, 30 - (profondita_fessura/2), -1])
                cylinder(d=d_perno, h=altezza_C + 2);
            translate([17 + interasse_base, 30 - (profondita_fessura/2), -1])
                cylinder(d=d_perno, h=altezza_C + 2);
        }
        
        // Flangia di fissaggio a parete con rinforzi
        difference() {
            cube([interasse_base + 34, spessore_parete_vert, altezza_flangia_vert]);
            
            // 4 Fori svasati per viti legno
            translate([10, spessore_parete_vert + 1, 10]) rotate([90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([interasse_base + 24, spessore_parete_vert + 1, 10]) rotate([90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([10, spessore_parete_vert + 1, altezza_flangia_vert - 10]) rotate([90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([interasse_base + 24, spessore_parete_vert + 1, altezza_flangia_vert - 10]) rotate([90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
        }
    }
}

module staffa_anta_hd() {
    union() {
        translate([0, 0, (altezza_flangia_vert - altezza_C)/2])
        difference() {
            cube([interasse_anta + 34, 30, altezza_C]);
            
            // Fessura C
            translate([-1, 0, spessore_flangia])
                cube([interasse_anta + 36, profondita_fessura, altezza_fessura]);
            
            // Fori M4 perni
            translate([17, profondita_fessura/2, -1])
                cylinder(d=d_perno, h=altezza_C + 2);
            translate([17 + interasse_anta, profondita_fessura/2, -1])
                cylinder(d=d_perno, h=altezza_C + 2);
        }
        
        translate([0, 30 - spessore_parete_vert, 0])
        difference() {
            cube([interasse_anta + 34, spessore_parete_vert, altezza_flangia_vert]);
            
            translate([10, -1, 10]) rotate([-90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([interasse_anta + 24, -1, 10]) rotate([-90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([10, -1, altezza_flangia_vert - 10]) rotate([-90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
            translate([interasse_anta + 24, -1, altezza_flangia_vert - 10]) rotate([-90, 0, 0])
                cylinder(d=d_vite_legno, h=spessore_parete_vert + 2);
        }
    }
}

module biella_autobus_hd() {
    difference() {
        union() {
            hull() {
                cylinder(d=20, h=spessore_biella);
                translate([42, 48, 0]) cylinder(d=20, h=spessore_biella);
            }
            hull() {
                translate([42, 48, 0]) cylinder(d=20, h=spessore_biella);
                translate([88, 48, 0]) cylinder(d=20, h=spessore_biella);
            }
            hull() {
                translate([88, 48, 0]) cylinder(d=20, h=spessore_biella);
                translate([lunghezza_biella, 0, 0]) cylinder(d=20, h=spessore_biella);
            }
        }
        // Fori passanti per i perni M4
        translate([0, 0, -1]) cylinder(d=d_perno, h=spessore_biella + 2);
        translate([lunghezza_biella, 0, -1]) cylinder(d=d_perno, h=spessore_biella + 2);
    }
}