include <BOSL2/std.scad>

$fn=24;  // Reduced for faster rendering

spacing=2;
strength=1;
diameter=15;
layers=7;
bore_diameter=2;  // Set to 0 for no hole

shape_type="xenopod"; // [xenopod, hexcore, quadplate, pentaform, smoothshell, dodecalith, starburst, hexastar]

function get_shape_sides(shape) = 
    shape == "xenopod" ? 8 :
    shape == "hexcore" ? 6 :
    shape == "quadplate" ? 4 :
    shape == "pentaform" ? 5 :
    shape == "dodecalith" ? 12 :
    36;

function get_shape_angle(shape) = 
    shape == "smoothshell" ? 0 : 180 / get_shape_sides(shape);

function get_min_diameter(shape, str, sp) =
    shape == "smoothshell" ? str*2 + sp :
    (str*2 + sp) / cos(get_shape_angle(shape));

d = max(get_min_diameter(shape_type, strength, spacing), diameter);
width = shape_type == "smoothshell" ? d - strength*2 - spacing : 
        d*cos(get_shape_angle(shape_type)) - strength*2 - spacing;
l = layers;

module shape_2d(){
    union(){
        for(i=[0:l-1]){
            translate([i*(spacing+strength),0])
                square([strength,width],true);
        }
        for(i=[0:1]){
            translate([(l-1)*i*(spacing+strength),(strength/2+spacing/4+width/2)*pow(-1,l*i)])
                square([strength,strength+spacing/2],true);
        }
        for(i=[0:l-2]){
            translate([i*(spacing+strength),0])
                translate([(spacing/2+strength/2),-width/2*pow(-1,i)])
                    difference(){
                        circle(d=strength*2+spacing);
                        circle(d=spacing);
                        translate([0,(strength+spacing/2)*pow(-1,i)])
                            square([strength*2+spacing,strength*2+spacing],true);
            }
        }
    }
}

module shape_mask(){
    size = width+strength*2+spacing;
    shape_diameter = size * 1.05;
    
    if(shape_type == "smoothshell"){
        translate([-strength/2,0,size*(1-pow(2,1/2))/2])
            rotate([45,0,0])
                intersection(){
                    cube([l*(spacing+strength)-spacing, size, size], false);
                    translate([0, size/2, size/2])
                        rotate([0,90,0])
                            rotate([0,0,45])
                                linear_extrude(height=l*(spacing+strength)-spacing)
                                    rect([shape_diameter*0.85, shape_diameter*0.85], rounding=shape_diameter*0.2);
                }
    }
    else if(shape_type == "starburst"){
        translate([-strength/2,0,size*(1-pow(2,1/2))/2])
            rotate([45,0,0])
                intersection(){
                    cube([l*(spacing+strength)-spacing, size, size], false);
                    translate([0, size/2, size/2])
                        rotate([0,90,0])
                            linear_extrude(height=l*(spacing+strength)-spacing)
                                star(n=5, d=shape_diameter);
                }
    }
    else if(shape_type == "hexastar"){
        translate([-strength/2,0,size*(1-pow(2,1/2))/2])
            rotate([45,0,0])
                intersection(){
                    cube([l*(spacing+strength)-spacing, size, size], false);
                    translate([0, size/2, size/2])
                        rotate([0,90,0])
                            linear_extrude(height=l*(spacing+strength)-spacing)
                                star(n=6, d=shape_diameter);
                }
    }
    else {
        sides = get_shape_sides(shape_type);
        rot_z = 
            shape_type == "quadplate" ? 45 :
            shape_type == "xenopod" ? 22.5 :
            shape_type == "pentaform" ? 0 :
            shape_type == "hexcore" ? 0 :
            shape_type == "dodecalith" ? 15 :
            0;
            
        translate([-strength/2,0,size*(1-pow(2,1/2))/2])
            rotate([45,0,0])
                intersection(){
                    cube([l*(spacing+strength)-spacing, size, size], false);
                    translate([0, size/2, size/2])
                        rotate([0,90,0])
                            rotate([0,0,rot_z])
                                cylinder(h=l*(spacing+strength)-spacing, d=shape_diameter, $fn=sides);
                }
    }
}

rotate([45,0,0])
    difference(){
        intersection(){
            linear_extrude(height = width+strength*2+spacing){
                shape_2d();
            }
            shape_mask();
        }
        // Bore hole running along length of spring (500mm total, centered)
        if(bore_diameter > 0){
            translate([0, 0, (width+strength*2+spacing)/2])
                rotate([0, 90, 0])
                    cylinder(d=bore_diameter, h=500, center=true, $fn=24);
        }
    }
