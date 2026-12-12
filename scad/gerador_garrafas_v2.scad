// Gerador de garrafas V2 - mm
/* [Modelo] */
formato="retangular"; // [circular,oval,quadrado,retangular]
parte="conjunto"; // [garrafa,tampa,conjunto,montado,decoracao]
altura=120;
largura=65;
profundidade=40;
raio_cantos=8;
altura_ombro=22;
altura_gargalo=18;
diametro_gargalo=23;
altura_base_curva=3;
/* [Paredes] */
oca=true;
parede=2;
fundo=3;
/* [Tampa e rosca] */
tipo_fechamento="rosca"; // [rosca,pressao]
voltas_rosca=2.5; // [0.5:0.5:5]
passo_rosca=3; // [2:0.5:5]
altura_dente=0.9;
folga_radial=0.3;
parede_tampa=2.4;
topo_tampa=2.4;
altura_tampa=15;
textura_tampa="linhas"; // [lisa,linhas,diagonal,diamante,horizontal]
quantidade_linhas=24;
profundidade_textura=0.6;
inclinacao_textura=35;
/* [Decoracao frontal] */
modo="texto"; // [nenhum,texto,adesivo,logo]
acabamento="relevo"; // [relevo,gravado,separado]
linha_1="Small";
linha_2="Batch";
tamanho_texto=10;
fonte="Liberation Sans:style=Bold";
altura_decoracao=48;
largura_adesivo=40;
altura_adesivo=28;
raio_adesivo=3;
profundidade_adesivo=0.6;
arquivo_logo="logo_exemplo.svg";
largura_logo=35;
altura_logo=25;
relevo=0.8;
/* [Hidden] */
$fn=96;
e=0.02;
w=largura;
d=(formato=="circular" || formato=="quadrado")?largura:profundidade;
r=min(raio_cantos,min(w,d)/2-0.05);
zombro=altura-altura_gargalo-altura_ombro;
zg=altura-altura_gargalo;
rr=diametro_gargalo/2;
hr=voltas_rosca*passo_rosca;
ht=max(altura_tampa,hr+topo_tampa+2);
assert(zombro>fundo+altura_base_curva && rr>parede && min(w,d)>2*parede+2*altura_base_curva,"Dimensoes invalidas");
assert(tipo_fechamento!="rosca" || hr+2<=altura_gargalo,"Aumente a altura do gargalo ou reduza voltas/passo");
assert(profundidade_textura<parede_tampa && profundidade_adesivo<parede && relevo<parede,"Profundidade excessiva");
module perfil(a,b,c){
 if(formato=="circular" || formato=="oval") scale([a/2,b/2]) circle(r=1);
 else { rr=max(0.05,min(c,min(a,b)/2-0.01)); offset(r=rr) square([a-2*rr,b-2*rr],center=true); }
}
module fatia(z,a,b,c,redondo=false){ translate([0,0,z]) linear_extrude(height=e) if(redondo) circle(d=a); else perfil(a,b,c); }
module corpo(interno=false){
 p=interno?parede:0;
 a=w-2*p; b=d-2*p; g=diametro_gargalo-2*p;
 zb=interno?fundo:0;
 hull(){fatia(zb,a-2*altura_base_curva,b-2*altura_base_curva,r-p-altura_base_curva); fatia(zb+altura_base_curva,a,b,r-p);}
 hull(){fatia(zb+altura_base_curva,a,b,r-p); fatia(zombro,a,b,r-p);}
 hull(){fatia(zombro,a,b,r-p); fatia(zg,g,g,0,true);}
 hull(){fatia(zg,g,g,0,true); fatia(altura+(interno?1:-e),g,g,0,true);}
}

// Helice de perfil trapezoidal, construida com malha de secoes radiais.
module helice(rad,h,p,depth,extra=0){
 n=ceil(h/p*72); a=p*0.28+extra; b=p*0.10+extra;
 pts=[for(i=[0:n]) for(q=[[rad-0.12,-a],[rad+depth,-b],[rad+depth,b],[rad-0.12,a]]) let(t=i/n*360*h/p) [q[0]*cos(t),q[0]*sin(t),i/n*h+q[1]]];
 faces=concat([[0,3,2,1]], [for(i=[0:n-1]) for(j=[0:3]) for(k=[0:1]) k==0?[4*i+j,4*i+(j+1)%4,4*(i+1)+(j+1)%4]:[4*i+j,4*(i+1)+(j+1)%4,4*(i+1)+j]], [[4*n,4*n+1,4*n+2,4*n+3]]);
 polyhedron(pts,faces,convexity=12);
}
module casco(){difference(){union(){corpo();if(tipo_fechamento=="rosca") translate([0,0,altura-hr-1]) helice(rr,hr,passo_rosca,altura_dente);}if(oca) corpo(true);}}
module arte2d(){
 if(modo=="texto") for(i=[0:1]) translate([0,(0.5-i)*tamanho_texto*1.15]) text(i==0?linha_1:linha_2,size=tamanho_texto,font=fonte,halign="center",valign="center");
 if(modo=="logo") resize([largura_logo,altura_logo],auto=false) import(arquivo_logo,center=true);
 if(modo=="adesivo") offset(r=raio_adesivo) square([largura_adesivo-2*raio_adesivo,altura_adesivo-2*raio_adesivo],center=true);
}
module mascara(){translate([0,-d/2-3,altura_decoracao]) rotate([90,0,0]) translate([0,0,-(d/2+4)]) linear_extrude(height=d/2+8) arte2d();}
// Faixa frontal conformada ao casco, inclusive em formatos curvos.
module faixa(t){hull(){fatia(altura_base_curva,w+2*t,d+2*t,max(0.05,r+t));fatia(zombro,w+2*t,d+2*t,max(0.05,r+t));}}
module camada_externa(t){difference(){faixa(t);faixa(-0.15);}}
module camada_interna(t){difference(){corpo();translate([0,0,0]) hull(){fatia(altura_base_curva,w-2*t,d-2*t,max(0.05,r-t));fatia(zombro,w-2*t,d-2*t,max(0.05,r-t));}}}
module frente(){translate([-w,-d,-1]) cube([2*w,d,altura+2]);}
module decoracao(){intersection(){mascara();frente();camada_externa(relevo);}}
module recorte(){intersection(){mascara();frente();camada_interna(modo=="adesivo"?profundidade_adesivo:relevo);}}
module garrafa(){if(modo=="adesivo" || (modo!="nenhum" && acabamento=="gravado")) difference(){casco();recorte();} else union(){casco();if(modo!="nenhum" && acabamento=="relevo") decoracao();}}
module sulcos(rad,h,sinal){
 for(i=[0:quantidade_linhas-1]) rotate([0,0,i*360/quantidade_linhas]) linear_extrude(height=h,twist=sinal*h/rad*tan(inclinacao_textura)*180/PI,slices=sinal==0?1:ceil(h)) translate([rad,0]) circle(r=profundidade_textura,$fn=8);
}
module tampa(){
 ri=rr+folga_radial+(tipo_fechamento=="rosca"?altura_dente:0); ro=ri+parede_tampa;
 difference(){union(){difference(){cylinder(r=ro,h=ht);translate([0,0,-e]) cylinder(r=ri,h=ht-topo_tampa+e);} if(tipo_fechamento=="rosca") intersection(){translate([0,0,1+passo_rosca/2]) helice(rr+folga_radial,max(0.1,hr-passo_rosca/2),passo_rosca,altura_dente+0.15,-0.08); cylinder(r=ri+0.2,h=ht-topo_tampa);}}
 if(textura_tampa=="linhas") sulcos(ro,ht,0);
 if(textura_tampa=="diagonal" || textura_tampa=="diamante") sulcos(ro,ht,1);
 if(textura_tampa=="diamante") sulcos(ro,ht,-1);
 if(textura_tampa=="horizontal") for(z=[2:2:ht-1]) translate([0,0,z]) rotate_extrude() translate([ro,0]) circle(r=profundidade_textura,$fn=8);
 }
}
module tampa_impressao(){translate([0,0,ht]) rotate([180,0,0]) tampa();}
if(parte=="garrafa") garrafa();
if(parte=="tampa") tampa_impressao();
if(parte=="decoracao" && modo!="adesivo" && modo!="nenhum") decoracao();
if(parte=="conjunto"){garrafa();translate([w/2+rr+parede_tampa+15,0,0]) tampa_impressao();}
if(parte=="montado"){garrafa();translate([0,0,altura-(ht-topo_tampa)+0.3]) rotate([0,0,360*(altura-(ht-topo_tampa)+0.3-(altura-hr-2))/passo_rosca]) tampa();}
