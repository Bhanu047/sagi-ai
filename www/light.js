// Sagi light cores. Eleven designs, all drawn by math from points of light, with a glow pass.
// No pictures are used. Each design is a small GLSL body that places every point.
(function () {
  'use strict';

  // Phases that grow smoothly in JS, so speeding up or reversing never makes the light jump:
  //   rot: turning     flow: light running along paths (runs backwards when listening)
  //   emit: things being sent out (faster when talking)
  var HEAD = `#version 300 es
precision highp float;
uniform float t, rot, flow, emit, R, conv, think, talk, voice, listen, N, occl, scale_;
uniform mat3 cam;
uniform vec3 gold, cyan;
const vec3 warm=vec3(1.,.9,.72);
out vec3 vCol;
uint hs(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float rnd(uint i, uint k){return float(hs(i*8u+k)&0xffffffu)/16777216.0;}
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1,0,0,0,c,s,0,-s,c);}
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s,0,1,0,s,0,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0,-s,c,0,0,0,1);}
vec3 sph(float u,float v){float z=2.*u-1.,s=sqrt(max(0.,1.-z*z)),p=6.2832*v;return vec3(s*cos(p),z,s*sin(p));}
float comet(float x,float k){x=fract(x);return exp(-x*k)+smoothstep(.98,1.,x);}
void main(){
  uint id=uint(gl_VertexID); float fid=float(gl_VertexID);
  float a=rnd(id,0u),b=rnd(id,1u),c=rnd(id,2u),d=rnd(id,3u),e=rnd(id,4u);
  vec3 p=vec3(0); vec3 col=warm; float br=0.; float sz=1.; float glass=0.;
`;
  var TAIL = `
  p=cam*p;
  if(glass>0.){float f=1.-abs(normalize(p).z);br*=.02+2.2*pow(f,4.);}
  float behind=occl*step(0.,p.z)*(1.-smoothstep(R*.7,R*1.05,length(p.xy)));
  br=max(br,0.)*(1.-.55*behind);
  float zc=p.z+3.6;
  gl_Position=vec4(p.xy*2.55/zc,0.,1.);
  gl_PointSize=max(1.,sz*SCALE*3.2/zc);
  vCol=col*br;
}`;

  var D = {};

  D.heart = { name: 'Heart', pitch: .32, occl: 1, what: 'A woven orb of light threads around a warm heart.', glsl: `
  if(fid<N*.16){
    float r=R*.30*pow(a,.85);
    vec3 dd=sph(b,c); p=r*vec3(dd.x*cos(rot*.8)-dd.z*sin(rot*.8),dd.y,dd.x*sin(rot*.8)+dd.z*cos(rot*.8));
    p*=1.0+.10*talk*voice*sin(18.*r-t*14.);
    col=mix(vec3(1.,.95,.82),gold,smoothstep(0.,R*.3,r));
    br=.09*(1.3-a)*(1.+.25*sin(t*1.3+a*9.));
  } else if(fid<N*.72){
    if(d<.78){
      float j=floor(rnd(id,5u)*30.);
      float hj=h1(j*.73), gj=h1(j*1.91+3.);
      float pn=6.2832*hj + rot*(.05+.08*gj)*(mod(j,2.)<.5?1.:-1.)*1.6;
      float tn=acos(2.*gj-1.) + .25*sin(t*.2+j);
      vec3 n=vec3(sin(tn)*cos(pn), cos(tn), sin(tn)*sin(pn));
      vec3 u=normalize(cross(n, abs(n.y)<.95?vec3(0,1,0):vec3(1,0,0)));
      vec3 w=cross(n,u);
      float th=6.2832*b;
      float rr=R*(.86+.16*hj)*(1.0-.16*conv*(.6+.4*sin(t*2.+j)));
      rr*=1.0+.10*talk*voice*sin(3.*th+t*7.+j);
      p=rr*(cos(th)*u+sin(th)*w) + n*R*.012*(c-.5) + (u*cos(th)+w*sin(th))*R*.012*(rnd(id,6u)-.5);
      float head=comet(th/6.2832 - flow*(.10+.12*gj) - hj, 9.);
      col=mix(gold, vec3(1.,.9,.7), head);
      if(hj>.78) col=mix(col, cyan, .55);
      col=mix(col, cyan, listen*.8);
      br=.045+.42*head;
    } else {
      p=R*.95*pow(c,.5)*sph(a,b+rot*.05);
      col=mix(gold,cyan,listen*.7); br=.03;
    }
  } else if(fid<N*.94){
    float k=floor(a*3.);
    float rr=R*(1.28+.13*k)*(1.0-.18*conv)+R*.02*(c-.5);
    float th=6.2832*b + rot*(.35+.12*k)*(k==1.?-1.:1.);
    vec3 q=vec3(cos(th)*rr,(d-.5)*R*.02,sin(th)*rr);
    p=rz(.45+k*1.05+.15*sin(t*.11+k))*rx(1.05+.5*k+.2*sin(t*.07+k*2.))*q;
    float head=comet((th/6.2832)*(2.+k)-flow*(.12+.05*k),7.);
    vec3 rc=k==1.?gold:mix(cyan,vec3(.85,.95,1.),.3*k);
    col=mix(rc,vec3(1.,.97,.9),head*head*.5); br=.035+.26*head*head; sz=1.+head*.5;
  } else {
    float life=fract(emit*.22+a);
    float g=mix(life,1.-life,listen);
    p=sph(b,c)*R*(1.03+g*(.7+.5*d));
    col=mix(vec3(1.,.9,.7),cyan,listen); br=.35*sin(3.1416*life)*(.4+.6*d); sz=1.2;
  }` };

  D.nebula = { name: 'Nebula', pitch: 1.0, occl: 0, what: 'A small galaxy: arms of gold dust turning round a bright centre.', glsl: `
  float om=1.3/(0.3+b*1.6);
  if(d<.16){
    float rb=R*.34*pow(b,1.4);
    vec3 dd=sph(c,e+rot*om*.05);
    p=rb*vec3(dd.x,dd.y*.6,dd.z);
    col=mix(vec3(1.,.96,.86),gold,b); br=.11*(1.2-b)*(1.+.3*talk*voice);
  } else {
    float arms=3., k=floor(a*arms);
    float r=R*1.5*pow(b,.7);
    r*=1.0-.22*conv*(1.-b);
    float spread=((c-.5)+(e-.5))*(.22+.45*b);
    float th=k*6.2832/arms + 2.8*log(r/R+.06) + spread + rot*om*.35;
    p=vec3(r*cos(th), R*.07*(rnd(id,5u)-.5)*(1.3-b), r*sin(th));
    float knot=pow(.5+.5*sin(th*3.+r/R*9.-flow*.6),4.);
    float wave=talk*voice*(.5+.5*sin(r/R*18.-t*10.));
    col=mix(gold,cyan,smoothstep(.35,1.1,r/R));
    col=mix(col,warm,knot*.6); col=mix(col,cyan,listen*.6);
    br=(.05+.10*knot+.25*wave)*(1.2-.6*r/(R*1.5))*(1.-abs(spread)*1.1);
  }` };

  D.pulse = { name: 'Pulse', pitch: .3, occl: 1, what: 'Shells of light ripple out from the centre, like sound.', glsl: `
  if(d<.14){
    p=R*.24*pow(a,.8)*sph(b,c+rot*.1);
    col=mix(vec3(1.,.96,.86),gold,a); br=.12*(1.2-a)*(1.+.5*talk*voice);
  } else {
    float sh=floor(a*5.);
    float life=fract(emit*.2+sh/5.);
    float g=mix(life,1.-life,listen);
    vec3 dir=sph(b,c+rot*.03);
    float wob=.07*sin(4.*6.2832*c+3.*dir.y+t+sh)*sin(t*.6+sh*1.7);
    p=dir*R*(.22+1.2*g)*(1.+wob)+dir*R*.008*(e-.5);
    float fade=sin(3.1416*g); fade*=fade;
    float lat=pow(.5+.5*sin(dir.y*11.+sh*2.1+t*.4),6.)+pow(.5+.5*sin(atan(dir.z,dir.x)*8.+sh),8.);
    col=mix(warm,gold,g); col=mix(col,cyan,.45*g+listen*.45);
    br=(.05+.30*lat)*fade;
  }` };

  D.constellation = { name: 'Constellation', pitch: .3, occl: 0, what: 'Stars that link with lines of light; thinking lights up the links.', glsl: `
  const float NS=64.;
  mat3 M=ry(rot*.08)*rx(.2*sin(t*.1));
  #define STAR(j) (R*(.55+.6*pow(h1(j*3.1+.7),.8))*sph(h1(j*1.3),h1(j*2.7+.3)))
  if(a<.14){
    float j=floor(b*NS);
    vec3 s=STAR(j)*(1.-.15*conv);
    p=M*(s+R*.01*sph(c,d)*pow(e,2.));
    float tw=.6+.4*sin(t*(1.5+h1(j)*2.)+j);
    col=h1(j*5.)>.7?cyan:warm; col=mix(col,cyan,listen*.6);
    br=.14*tw*(1.+.6*talk*voice)*(1.-pow(e,.3)*.6); sz=1.5;
  } else {
    float j=floor(b*NS);
    vec3 sj=STAR(j);
    float b1=1e9,b2=1e9,b3=1e9; vec3 n1=sj,n2=sj,n3=sj;
    for(float m=0.;m<NS;m++){
      if(m==j) continue;
      vec3 sm=STAR(m); float dd=distance(sj,sm);
      if(dd<b1){b3=b2;n3=n2;b2=b1;n2=n1;b1=dd;n1=sm;}
      else if(dd<b2){b3=b2;n3=n2;b2=dd;n2=sm;}
      else if(dd<b3){b3=dd;n3=sm;}
    }
    float pick=floor(c*3.);
    vec3 sm=pick<.5?n1:(pick<1.5?n2:n3); float len=pick<.5?b1:(pick<1.5?b2:b3);
    float u=d;
    p=M*mix(sj,sm,u)*(1.-.15*conv);
    float vis=smoothstep(R*.95,R*.4,len);
    float head=comet(u-flow*.45-h1(j+pick)*3.,9.);
    float act=.25+1.1*think+.4*listen+.6*talk*voice;
    col=mix(gold,warm,head); col=mix(col,cyan,listen*.6+.25*step(.7,h1(j*5.)));
    br=vis*(.012+.13*head*act);
  }` };

  D.helix = { name: 'Helix', pitch: .1, occl: 0, what: 'Two strands of light twist around each other; pulses climb them.', glsl: `
  float y=(2.*b-1.)*R*1.18;
  float env=sin(3.1416*b);
  float rad=R*.44*(.3+.7*env)*(1.-.15*conv)*(1.+.16*talk*voice*sin(b*22.-t*10.));
  float ang=y/R*3.0 + rot*.9;
  if(a<.64){
    float s=step(.32,a);
    float an=ang+s*3.1416;
    p=vec3(rad*cos(an),y,rad*sin(an))+R*.014*(sph(c,d)*pow(e,1.5));
    float head=comet(b*2.5-flow*.32-s*.5,7.);
    col=mix(s>.5?gold:mix(gold,cyan,.55),warm,head); col=mix(col,cyan,listen*.6);
    br=(.03+.30*head)*(.4+.6*env);
  } else {
    float n=floor(c*24.), yb=(n+.5)/24.;
    float yy=(2.*yb-1.)*R*1.18, en=sin(3.1416*yb);
    float rd=R*.44*(.3+.7*en)*(1.-.15*conv);
    float an=yy/R*3.0+rot*.9;
    vec3 A=vec3(rd*cos(an),yy,rd*sin(an)), B=vec3(-rd*cos(an),yy,-rd*sin(an));
    p=mix(A,B,d);
    float lit=comet(yb*2.5-flow*.32,5.)+.5*talk*voice;
    col=mix(gold,cyan,d); col=mix(col,cyan,listen*.5);
    br=(.012+.08*lit)*en;
  }` };


  D.lattice = { name: 'Lattice', pitch: .3, occl: 1, what: 'A sphere woven from a net of light; waves of light roll across it.', glsl: `
  const float NN=92.;
  #define NODE(j) sph(1.-(j+.5)/NN, fract((j)*.618034))
  mat3 M=ry(rot*.15)*rx(.25*sin(t*.13));
  float Rs=R*(1.-.14*conv)*(1.+.05*talk*voice*sin(t*13.));
  vec3 src=normalize(vec3(sin(flow*.21),.4*cos(flow*.17),cos(flow*.21)));
  if(a<.1){
    float j=floor(b*NN); vec3 n=NODE(j);
    p=M*(n*Rs+R*.012*sph(c,d)*pow(e,2.));
    float ph=acos(clamp(dot(n,src),-1.,1.))/3.1416;
    float wv=comet(ph*2.-flow*.35,6.);
    col=mix(gold,warm,wv); col=mix(col,cyan,listen*.7);
    br=.10+.35*wv; sz=1.4;
  } else if(a<.86){
    float j=floor(b*NN); vec3 nj=NODE(j);
    float b1=1e9,b2=1e9,b3=1e9; vec3 n1=nj,n2=nj,n3=nj;
    for(float m=0.;m<NN;m++){ if(m==j) continue; vec3 nm=NODE(m); float dd=distance(nj,nm);
      if(dd<b1){b3=b2;n3=n2;b2=b1;n2=n1;b1=dd;n1=nm;} else if(dd<b2){b3=b2;n3=n2;b2=dd;n2=nm;} else if(dd<b3){b3=dd;n3=nm;} }
    float pick=floor(c*3.); vec3 nm=pick<.5?n1:(pick<1.5?n2:n3);
    vec3 n=normalize(mix(nj,nm,d));
    p=M*(n*Rs);
    float ph=acos(clamp(dot(n,src),-1.,1.))/3.1416;
    float wv=comet(ph*2.-flow*.35,6.);
    col=mix(gold,warm,wv); col=mix(col,cyan,listen*.7+.3*step(.75,h1(j)));
    br=.022+.20*wv;
  } else {
    p=R*.22*pow(a,1.6)*sph(c,d+rot*.1);
    col=mix(vec3(1.,.95,.85),gold,c); br=.09*(1.+.6*talk*voice);
  }` };

  D.chladni = { name: 'Harmonics', pitch: .3, occl: 1, what: 'Patterns of sound drawn on a sphere; the pattern changes as she speaks or thinks.', glsl: `
  vec3 dir=sph(a,b+rot*.03);
  float th=acos(dir.y), ph=atan(dir.z,dir.x);
  float mt=flow*.12+talk*voice*1.5;
  float k=floor(mt), f=smoothstep(.15,.85,fract(mt));
  float n1=2.+mod(k*3.,5.), m1=1.+mod(k*2.,4.);
  float n2=2.+mod((k+1.)*3.,5.), m2=1.+mod((k+1.)*2.,4.);
  float v=mix(cos(n1*th)*cos(m1*ph+rot*.2), cos(n2*th)*cos(m2*ph+rot*.2), f);
  float line=exp(-v*v*55.);
  if(c<.9){
    float Rs=R*(1.-.14*conv)*(1.+.035*v*(1.+3.*talk*voice));
    p=dir*Rs;
    col=mix(gold,warm,line); col=mix(col,cyan,listen*.75+.35*step(0.,v)*(1.-line)*.4);
    br=.012+.20*line;
  } else {
    p=R*.28*pow(d,1.6)*sph(e,a+rot*.2);
    col=mix(vec3(1.,.95,.85),gold,d); br=.07*(1.+.6*talk*voice);
  }` };

  D.ripple = { name: 'Ripple', pitch: .5, occl: 0, what: 'A pool of light; her voice drops into it and rings spread out.', glsl: `
  float rr=R*1.55*sqrt(a), an=6.2832*b;
  vec2 q=vec2(rr*cos(an),rr*sin(an))+R*.01*vec2(c-.5,d-.5);
  float r=length(q)/R;
  float dirn=mix(1.,-1.,listen);
  float w1=sin(r*15.-flow*3.4);
  float amp=(.16+.10*think+.25*talk*voice)*exp(-r*.7)*(1.-.4*conv);
  vec2 s2=vec2(cos(rot*.7),sin(rot*.7))*R*.7;
  float w2=think*sin(length(q-s2)/R*11.-flow*4.)*.7;
  float y=R*amp*(w1+w2);
  p=vec3(q.x,y,q.y)*vec3(1.,1.,1.);
  float crest=pow(clamp((w1+w2)*.5+.5,0.,1.),4.);
  float edge=1.-smoothstep(1.2,1.55,r);
  col=mix(mix(gold,cyan,r*.6),warm,crest); col=mix(col,cyan,listen*.6);
  br=(.02+.17*crest)*edge*(1.25-.45*r);
  if(e<.05){ p=R*.13*pow(c,1.2)*sph(d,a)+vec3(0.,R*(.18+.08*sin(t*1.4)),0.); col=warm; br=.16; }` };


  D.chakra = { name: 'Chakra', pitch: .0, occl: 0, what: 'The spinning discus of Vishnu: a serrated wheel of light ringed with fire.', glsl: `
  float spin=rot*(.9+.0*think)*(1.-1.6*listen)+flow*.15;
  float Rr=R*.92*(1.-.12*conv)*(1.+.05*talk*voice);
  float th=6.2832*b;
  vec2 q; float lit=0.;
  if(a<.30){
    float teeth=36., f=fract(th*teeth/6.2832);
    float tip=Rr*(1.+.16*(1.-abs(2.*f-1.)));
    float r=mix(Rr*.96,tip,pow(c,.35));
    q=vec2(cos(th),sin(th))*r; lit=.6+.4*pow(c,.35);
    col=mix(gold,warm,lit);
  } else if(a<.52){
    float k=floor(c*3.), rr=Rr*(k<.5?.9:(k<1.5?.74:.3));
    q=vec2(cos(th),sin(th))*(rr+R*.006*(d-.5)); lit=.5;
    col=k<1.5?gold:warm;
  } else if(a<.74){
    float n=12., k=floor(c*n), u=d;
    float r=mix(Rr*.3,Rr*.74,u);
    float an=k*6.2832/n + .35*u + (e-.5)*.05*(1.-u*.5);
    q=vec2(cos(an),sin(an))*r; lit=.5+.5*comet(u-flow*.5-k*.08,6.);
    col=mix(gold,warm,lit);
  } else if(a<.80){
    q=vec2(cos(th),sin(th))*Rr*.26*pow(c,.25); lit=1.; col=mix(gold,vec3(1.,.95,.85),c);
  } else {
    float life=fract(emit*.55+c);
    float r=Rr*(1.12+.32*life*(.6+.4*sin(th*9.+t*5.)));
    float an=th+life*.25;
    q=vec2(cos(an),sin(an))*r;
    col=mix(vec3(1.,.8,.4),vec3(1.,.35,.08),life); lit=1.-life;
  }
  float cs=cos(spin), sn=sin(spin);
  q=mat2(cs,sn,-sn,cs)*q;
  p=vec3(q, R*.01*(e-.5));
  p=rx(.35+.08*sin(t*.4))*ry(.25*sin(t*.23))*p;
  col=mix(col,cyan,listen*.7);
  br=a<.30?.05+.10*lit:(a<.52?.06:(a<.74?.03+.10*lit:(a<.80?.05+.06*c:.10*lit*lit)));
  br*=1.+.5*talk*voice+.3*think;` };

  D.voice = { name: 'Voice', pitch: .0, occl: 0, what: 'A ring that moves with her voice: bars reach out when she talks and in when she listens.', glsl: `
  float n=120., k=floor(a*n);
  float an=k*6.2832/n + rot*.04;
  float idle=.06+.04*sin(k*.35+t*1.4)*sin(k*.13-t*.9);
  float spec=.5+.5*sin(k*.9+t*11.)*sin(k*.37-t*7.)+.25*sin(k*2.3+t*17.);
  spec=clamp(spec,0.,1.)*(.4+.6*pow(sin(3.1416*fract(k/n*2.)),.5));
  float lvl=idle+talk*voice*spec*.55+listen*(.08+.22*spec*(.5+.5*sin(t*3.)))+think*.12*(.5+.5*sin(k*.5-flow*6.));
  float R0=R*.82;
  if(b<.82){
    float u=c;
    float dirn=mix(1.,-.75,listen);
    float r=R0+dirn*u*lvl*R*1.15;
    float w=6.2832/n*.32*(d-.5)*2.;
    vec2 q=vec2(cos(an+w),sin(an+w))*r;
    p=vec3(q,0.);
    float tipb=smoothstep(.6,1.,u);
    col=mix(gold,warm,tipb); col=mix(col,cyan,u*.5+listen*.6);
    br=(.06+.16*tipb)*(.6+1.8*lvl);
  } else if(b<.94){
    float th=6.2832*c;
    float wv=sin(th*6.+flow*2.)*.05+sin(th*11.-flow*3.)*.03*(1.+3.*talk*voice);
    vec2 q=vec2(cos(th),sin(th))*R*(.5+wv*(.5+talk*voice));
    p=vec3(q,0.); col=mix(cyan,warm,.3); br=.07;
  } else {
    p=R*.2*pow(c,.9)*sph(d,e); p.z*=.3;
    col=mix(vec3(1.,.95,.85),gold,c); br=.09*(1.+1.2*talk*voice);
  }` };


  var PART_FS = `#version 300 es
precision highp float;
in vec3 vCol; out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.)discard;o=vec4(vCol*exp(-d*3.5),1.);}`;
  var QUAD_VS = `#version 300 es
in vec2 a; out vec2 v; void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
  var DOWN_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D s; uniform vec2 px;
void main(){vec3 c=texture(s,v).rgb*4.;c+=texture(s,v+px*vec2(-1,-1)).rgb;c+=texture(s,v+px*vec2(1,-1)).rgb;
c+=texture(s,v+px*vec2(-1,1)).rgb;c+=texture(s,v+px*vec2(1,1)).rgb;o=vec4(c/8.,1.);}`;
  var UP_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D s; uniform vec2 px;
void main(){vec3 c=vec3(0);
c+=texture(s,v+px*vec2(-2,0)).rgb;c+=texture(s,v+px*vec2(2,0)).rgb;c+=texture(s,v+px*vec2(0,-2)).rgb;c+=texture(s,v+px*vec2(0,2)).rgb;
c+=2.*texture(s,v+px*vec2(-1,-1)).rgb;c+=2.*texture(s,v+px*vec2(1,-1)).rgb;c+=2.*texture(s,v+px*vec2(-1,1)).rgb;c+=2.*texture(s,v+px*vec2(1,1)).rgb;
o=vec4(c/12.,1.);}`;
  var OUT_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D s,g; uniform float bloom, ex, fade, day; uniform vec3 ink;
void main(){vec3 c=texture(s,v).rgb+texture(g,v).rgb*bloom*(1.-.75*day);
c=(1.-exp(-c*ex))*fade;
float m=max(c.r,max(c.g,c.b));
float a=clamp(m*1.15,0.,1.);
if(day>.5){
  // on a light page, light cannot glow: the same shapes are drawn in deep ink of the colour instead
  vec3 h=c/max(m,1e-4);
  float white=min(h.r,min(h.g,h.b));
  vec3 k=mix(h*.58,ink,smoothstep(.55,1.,white));
  a=clamp(pow(m,.85)*1.35,0.,1.);
  o=vec4(k*a,a);
} else o=vec4(c,a);}`;

  var STATES = {
    rest:   { conv: 0, think: 0, talk: 0, listen: 0 },
    listen: { conv: 1, think: 0, talk: 0, listen: 1 },
    think:  { conv: 0, think: 1, talk: 0, listen: 0 },
    talk:   { conv: 0, think: .15, talk: 1, listen: 0 }
  };

  function compile(g, type, src) {
    var s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) + '\n' + src.split('\n').map(function (l, i) { return (i + 1) + ': ' + l; }).join('\n'));
    return s;
  }
  function prog(g, vs, fs) {
    var p = g.createProgram(); g.attachShader(p, compile(g, g.VERTEX_SHADER, vs)); g.attachShader(p, compile(g, g.FRAGMENT_SHADER, fs));
    g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
    var u = {}, n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = g.getActiveUniform(p, i).name; u[nm] = g.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }

  // One renderer can draw any design. Sagi uses one for her core (copied to every place it shows)
  // and a small one for the previews in Look.
  function Light(cv, opt) {
    opt = opt || {};
    var g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!g) throw new Error('no webgl2');
    this.g = g; this.cv = cv;
    this.hdr = !!g.getExtension('EXT_color_buffer_float');
    this.N = opt.points || 110000;
    this.progs = {};
    this.D = prog(g, QUAD_VS, DOWN_FS); this.U = prog(g, QUAD_VS, UP_FS); this.O = prog(g, QUAD_VS, OUT_FS);
    var q = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, q);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    this.vao = g.createVertexArray();
    this.qvao = g.createVertexArray(); g.bindVertexArray(this.qvao);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.bindVertexArray(null);
    this.t = 0; this.rot = 0; this.flow = 0; this.emit = 0;
    this.s = 'rest'; this.v = 0; this.m = Object.assign({}, STATES.rest);
    this.fade = 1; this.next = null;
    this.c1 = [1, .62, .22]; this.c2 = [.35, .85, 1]; this.day = 0;
    this.use(opt.design || 'pulse', true);
  }

  Light.prototype.program = function (id) {
    if (!this.progs[id]) this.progs[id] = prog(this.g, HEAD + D[id].glsl + TAIL.replace('SCALE', 'scale_'), PART_FS);
    return this.progs[id];
  };
  // switch design with a short fade, so it never pops
  Light.prototype.use = function (id, now) {
    if (!D[id]) id = 'pulse';
    if (now || !this.id) { this.program(id); this.id = id; this.next = null; this.pitch = D[id].pitch; return; }
    if (id !== this.id && id !== this.next) { this.program(id); this.next = id; }
  };
  // the two colours of the design (0..1), from Sagi's colour setting
  Light.prototype.tint = function (a, b, day) { this.c1 = a; this.c2 = b; this.day = day ? 1 : 0; };

  Light.prototype.target = function (w, h) {
    var g = this.g, tx = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tx);
    g.texImage2D(g.TEXTURE_2D, 0, this.hdr ? g.RGBA16F : g.RGBA8, w, h, 0, g.RGBA, this.hdr ? g.HALF_FLOAT : g.UNSIGNED_BYTE, null);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    var fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tx, 0);
    return { t: tx, f: fb, w: w, h: h };
  };
  // px: the drawing size in pixels (square). Changes only when it really changes.
  Light.prototype.size = function (px) {
    var g = this.g;
    if (px) { px = Math.max(16, Math.round(px)); if (this.cv.width !== px) { this.cv.width = px; this.cv.height = px; } }
    var w = this.cv.width, h = this.cv.height;
    if (this.W === w && this.H === h) return;
    if (this.base) [this.base].concat(this.mips).forEach(function (x) { g.deleteTexture(x.t); g.deleteFramebuffer(x.f); });
    this.W = w; this.H = h; this.base = this.target(w, h); this.mips = [];
    for (var i = 1; i <= 5; i++) this.mips.push(this.target(Math.max(1, w >> i), Math.max(1, h >> i)));
  };
  Light.prototype.state = function (s) { if (STATES[s]) this.s = s; };
  Light.prototype.voice = function (x) { this.v = Math.max(0, Math.min(1, x || 0)); };

  Light.prototype.pass = function (P, dst, src, px) {
    var g = this.g;
    g.bindFramebuffer(g.FRAMEBUFFER, dst.f); g.viewport(0, 0, dst.w, dst.h);
    g.useProgram(P.p); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, src.t);
    g.uniform1i(P.u.s, 0); g.uniform2f(P.u.px, px[0], px[1]);
    g.bindVertexArray(this.qvao); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };

  // time moves on: the state eases in, and the phases grow smoothly
  Light.prototype.advance = function (dt) {
    var S = STATES[this.s], m = this.m, k = 1 - Math.exp(-dt * 2.0);
    for (var key in S) m[key] += (S[key] - m[key]) * k;
    var tv = m.talk * this.v;
    this.t += dt;
    this.rot += dt * (1 + 3 * m.think) * (1 - .4 * m.listen);
    this.flow += dt * (1 + 2.5 * m.think) * (1 - 1.7 * m.listen);
    this.emit += dt * (1 + 1.5 * m.think + 2.2 * tv);
    if (this.next) { this.fade -= dt * 3; if (this.fade <= 0) { this.fade = 0; this.id = this.next; this.next = null; } }
    else if (this.fade < 1) this.fade = Math.min(1, this.fade + dt * 3);
    this.pitch += (D[this.id].pitch - this.pitch) * k;
  };

  // draw a design. With no id: the current one, with its fade. With an id: that one (for previews).
  Light.prototype.render = function (id) {
    this.size();
    var own = !id; id = id || this.id;
    var g = this.g, m = this.m, tv = m.talk * this.v;
    var t = this.t, P = this.program(id), u = P.u;
    var ax = (own ? this.pitch : D[id].pitch) + .05 * Math.sin(t * .13), ay = .22 * Math.sin(t * .09);
    var cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
    var cam = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];

    g.bindFramebuffer(g.FRAMEBUFFER, this.base.f); g.viewport(0, 0, this.W, this.H);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE);
    g.useProgram(P.p);
    g.uniform1f(u.t, t); g.uniform1f(u.rot, this.rot); g.uniform1f(u.flow, this.flow); g.uniform1f(u.emit, this.emit);
    g.uniform1f(u.R, .62); g.uniform1f(u.N, this.N); g.uniform1f(u.occl, D[id].occl);
    g.uniform1f(u.conv, m.conv); g.uniform1f(u.think, m.think); g.uniform1f(u.talk, m.talk);
    g.uniform1f(u.voice, this.v); g.uniform1f(u.listen, m.listen);
    g.uniform1f(u.scale_, this.W / 900 * 2.2 * Math.sqrt(110000 / this.N));
    g.uniform3fv(u.gold, this.c1); g.uniform3fv(u.cyan, this.c2);
    g.uniformMatrix3fv(u.cam, false, cam);
    g.bindVertexArray(this.vao); g.drawArrays(g.POINTS, 0, this.N);
    g.disable(g.BLEND);

    var src = this.base, i;
    for (i = 0; i < this.mips.length; i++) { this.pass(this.D, this.mips[i], src, [.5 / src.w, .5 / src.h]); src = this.mips[i]; }
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE);
    for (i = this.mips.length - 1; i > 0; i--) { var s = this.mips[i]; this.pass(this.U, this.mips[i - 1], s, [.5 / s.w, .5 / s.h]); }
    g.disable(g.BLEND);

    var O = this.O;
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, this.W, this.H);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    g.useProgram(O.p);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.base.t); g.uniform1i(O.u.s, 0);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.mips[0].t); g.uniform1i(O.u.g, 1);
    g.uniform1f(O.u.bloom, .9 + .5 * tv); g.uniform1f(O.u.ex, 1.25); g.uniform1f(O.u.fade, own ? this.fade : 1);
    g.uniform1f(O.u.day, this.day); g.uniform3f(O.u.ink, this.c1[0] * .5, this.c1[1] * .5, this.c1[2] * .5);
    g.bindVertexArray(this.qvao); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };
  Light.prototype.step = function (dt) { this.advance(dt); this.render(); };

  D.navagraha = { name: 'Navagraha', pitch: .55, occl: 0, what: 'Nine heavenly bodies: planets circle the sun, each at its own pace and colour.', glsl: `
  float k=floor(a*8.);
  vec3 pc[8]; pc[0]=vec3(.75,.9,.6); pc[1]=vec3(1.,.85,.8); pc[2]=vec3(.9,.95,1.); pc[3]=vec3(1.,.35,.2);
  pc[4]=gold; pc[5]=vec3(.45,.6,1.); pc[6]=vec3(.6,.5,.8); pc[7]=cyan;
  float rr=R*(.42+k*.135)*(1.-.12*conv);
  float spd=1.8/pow(.42+k*.135,1.5)*.08;
  mat3 tilt=rz(.15*sin(k*2.3))*rx(.12*cos(k*1.7));
  if(b<.45){
    float th=6.2832*c;
    float pos=fract(rot*spd+h1(k*3.));
    float x=fract(th/6.2832-pos);
    float tl=exp(-fract(pos-th/6.2832)*9.);
    p=tilt*vec3(rr*cos(th),R*.004*(d-.5),rr*sin(th));
    col=mix(pc[int(k)],warm,.2); col=mix(col,cyan,listen*.5);
    br=.008+.10*tl*(1.+think);
  } else if(b<.92){
    float pos=fract(rot*spd+h1(k*3.));
    float th=6.2832*pos;
    float ps=R*(.025+.012*mod(k,3.))*(1.+.4*talk*voice);
    vec3 cen=tilt*vec3(rr*cos(th),0.,rr*sin(th));
    p=cen+ps*pow(c,.4)*sph(d,e);
    if(k==6.&&e<.3){ float an=6.2832*c; p=cen+vec3(cos(an),0.,sin(an))*ps*2.2; }
    col=pc[int(k)]; col=mix(col,cyan,listen*.4);
    br=.14;
  } else {
    p=R*.2*pow(c,1.2)*sph(d,e+rot*.05); col=mix(vec3(1.,.96,.85),gold,c); br=.10*(1.+.5*talk*voice);
  }` };

  var ORDER = ['pulse', 'heart', 'voice', 'chakra', 'lattice', 'chladni', 'ripple', 'nebula', 'constellation', 'helix', 'navagraha'];
  window.SagiLight = { Light: Light, LIST: ORDER, info: D };
})();
