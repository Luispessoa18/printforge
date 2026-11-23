// PrintForge Electronics Enclosure
// Referência OpenSCAD paramétrica equivalente ao gerador nativo do editor.
// Unidades: mm. Confirme medidas de clones e revisões antes de imprimir.

board = "UNO";            // [UNO,MEGA,ORANGE_PI_5]
shield = "NONE";          // [NONE,L293D,CNC,TFT24]
part = "BOX";             // [BOX,LID]
mount = "HEATSET";        // [PIN,SELF_TAP,HEATSET,HEX_NUT]
wall = 2;
floor_t = 2;
lid_t = 2;
gap = 4;
standoff_h = 6;
headroom = 3;
corner_r = 4;
connector_clearance = 1;
lid_honeycomb = true;
floor_honeycomb = false;
honey_cell = 7;
fan = 40;                 // [0,30,40,60,80]
fan_style = "HONEY_INSIDE"; // [ROUND,HONEY_INSIDE,ROUND_HONEY_AROUND]
$fn = 64;

function board_data(k) =
  k == "MEGA" ? [101.6,53.3,1.6,13,[[14,2.5],[15.3,50.7],[66.1,7.6],[66.1,35.5],[90.2,50.7],[96.5,2.5]]] :
  k == "ORANGE_PI_5" ? [100,62,1.6,18,[[3.5,3.5],[96.5,3.5],[3.5,58.5],[96.5,58.5]]] :
  [68.6,53.3,1.6,13,[[14,2.5],[15.3,50.7],[66.1,7.6],[66.1,35.5]]];
function shield_h(k) = k == "L293D" ? 20 : k == "CNC" ? 24 : k == "TFT24" ? 16 : 0;
function fan_spacing(s) = s == 30 ? 24 : s == 40 ? 32 : s == 60 ? 50 : 71.5;
function fan_hole(s) = s <= 30 ? 3.2 : s <= 40 ? 3.4 : 4.3;

d = board_data(board);
bw=d[0]; bh=d[1]; pcb_t=d[2]; component_h=d[3]+shield_h(shield); holes=d[4];
iw=bw+2*gap; ih=bh+2*gap; ow=iw+2*wall; oh=ih+2*wall;
inside_h=standoff_h+pcb_t+component_h+headroom; box_h=floor_t+inside_h;

module rounded_rect(w,h,r,z) {
  linear_extrude(z) offset(r=r) square([w-2*r,h-2*r],center=true);
}
module honey(w,h,z0,t,only_r=0,outside_r=0) {
  r=honey_cell/2; dx=1.5*r; dy=sqrt(3)*r;
  for (x=[-w/2+2*r:dx:w/2-2*r], y=[-h/2+2*r:dy:h/2-2*r])
    let(yy=y+((round((x+w/2)/dx)%2)*dy/2), q=sqrt(x*x+yy*yy))
      if ((only_r<=0 || q+r<only_r) && (outside_r<=0 || q-r>outside_r))
        translate([x,yy,z0]) cylinder(r=r*.78,h=t,$fn=6);
}
module posts() {
  for (p=holes) translate([p[0]-bw/2,p[1]-bh/2,floor_t]) difference() {
    cylinder(d=7,h=standoff_h);
    if (mount=="SELF_TAP") translate([0,0,-.1]) cylinder(d=2.7,h=standoff_h+1);
    if (mount=="HEATSET") translate([0,0,standoff_h-4]) cylinder(d=4.2,h=5);
    if (mount=="HEX_NUT") translate([0,0,-.1]) cylinder(d=3.4,h=standoff_h+1);
  }
  if (mount=="PIN") for (p=holes)
    translate([p[0]-bw/2,p[1]-bh/2,floor_t+standoff_h]) cylinder(d1=2.8,d2=2.4,h=2.2);
}
module connector_cutouts() {
  // Recortes principais; posições típicas. Ajuste para sua revisão/clones.
  if (board=="UNO" || board=="MEGA") {
    translate([-ow/2-1,-bh/2+3, floor_t+standoff_h+1]) cube([wall+3,11+2*connector_clearance,12]);
    translate([-ow/2-1,-bh/2+31, floor_t+standoff_h+1]) cube([wall+3,13+2*connector_clearance,12]);
  }
  if (board=="ORANGE_PI_5") {
    translate([-ow/2-1,-25,floor_t+standoff_h+1]) cube([wall+3,12,8]);
    translate([-ow/2-1,-8,floor_t+standoff_h+1]) cube([wall+3,17,10]);
    translate([ow/2-wall-2,-26,floor_t+standoff_h+1]) cube([wall+3,19,16]);
    translate([ow/2-wall-2,0,floor_t+standoff_h+1]) cube([wall+3,26,17]);
  }
  if (shield=="L293D") {
    translate([ow/2-wall-2,-24,floor_t+standoff_h+7]) cube([wall+3,21,12]);
    translate([ow/2-wall-2,3,floor_t+standoff_h+7]) cube([wall+3,21,12]);
  }
  if (shield=="CNC") translate([ow/2-wall-2,-25,floor_t+standoff_h+7]) cube([wall+3,50,13]);
}
module enclosure() {
  difference() {
    rounded_rect(ow,oh,corner_r,box_h);
    translate([0,0,floor_t]) rounded_rect(iw,ih,max(.5,corner_r-wall),inside_h+1);
    connector_cutouts();
    if (floor_honeycomb) honey(iw-5,ih-5,-1,floor_t+2);
  }
  posts();
}
module lid() {
  difference() {
    union() {
      rounded_rect(ow,oh,corner_r,lid_t);
      translate([0,0,-2.5]) difference() {
        rounded_rect(iw-.4,ih-.4,max(.5,corner_r-wall),2.5);
        rounded_rect(iw-3.6,ih-3.6,max(.5,corner_r-wall-1.6),3);
      }
    }
    if (lid_honeycomb || fan_style=="ROUND_HONEY_AROUND")
      honey(iw-5,ih-5,-1,lid_t+2,0,fan_style=="ROUND_HONEY_AROUND" ? fan/2 : 0);
    if (fan>0 && (fan_style=="ROUND" || fan_style=="ROUND_HONEY_AROUND"))
      translate([0,0,-1]) cylinder(d=fan-4,h=lid_t+2);
    if (fan>0 && fan_style=="HONEY_INSIDE") honey(fan,fan,-1,lid_t+2,fan/2-2);
    if (fan>0) for (x=[-1,1],y=[-1,1])
      translate([x*fan_spacing(fan)/2,y*fan_spacing(fan)/2,-1]) cylinder(d=fan_hole(fan),h=lid_t+2);
    if (shield=="TFT24") translate([-27,-20,-1]) cube([54,40,lid_t+2]);
  }
}

if (part=="LID") lid(); else enclosure();
