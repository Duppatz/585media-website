/* ODA Stay studio | WebGL2, centimetre-independent model units.
   Coordinate system Y up, camera on +Z. All surfaces, lighting and motion
   are authored here. No photographs, environment maps or network I/O. */
(() => {
"use strict";
const surface=document.createElement("canvas");
const gl=surface.getContext("webgl2",{alpha:false,antialias:true,powerPreference:"low-power"});
const instances=new Set();
const add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,s)=>a.map(v=>v*s);
const norm=a=>mul(a,1/(Math.hypot(...a)||1));
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const I=p=>p,pi=Math.PI;
function pose(x,y,z,rx=0,ry=0,rz=0,base=I){
 const [a,b,c]=[rx,ry,rz].map(Math.cos),[d,e,f]=[rx,ry,rz].map(Math.sin);
 return ([u,v,w])=>{
  const j=v*a-w*d,k=v*d+w*a,l=u*b+k*e;
  return base([x+l*c-j*f,y+l*f+j*c,z+k*b-u*e]);
 };
}
// Metallic/roughness workflow. Linear lighting, procedural studio reflectors,
// GGX direct highlight, Fresnel, filmic output and filtered depth shadows.
const vs=`#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 color;
layout(location=3) in vec2 material;
layout(location=4) in vec2 uv;
uniform mat3 view,light;
uniform vec3 target;
uniform float scale,aspect;
uniform bool depthPass;
out vec3 P,N,C,S;out vec2 M,U;
void main(){
 P=p;N=n;C=color;M=material;U=uv;S=light*(p-vec3(0,1,0))*vec3(.22,.22,-.13);
 vec3 a=view*(p-target);float w=1.-a.z*.083;
 gl_Position=depthPass?vec4(S,1.):vec4(a.xy*vec2(scale/aspect,scale),-a.z*.105,w);
}`;
const fs=`#version 300 es
precision highp float;
in vec3 P,N,C,S;in vec2 M,U;
out vec4 pixel;
uniform bool depthPass;
uniform vec3 eye,L;
uniform highp sampler2DShadow shadowMap;
uniform sampler2D printMap;
float band(float x,float r,float k){return 1.-smoothstep(r,r+k,abs(x));}
vec3 studio(vec3 d,float r){
 float k=.135+r*r*1.66;
 vec3 h=mix(vec3(.065,.048,.036),vec3(.29,.35,.47),smoothstep(-.28,.88,d.y));
 vec2 side=d.yz/max(.01,abs(d.x));
 vec2 top=d.xz/max(.01,d.y);
 float left=band(side.y-.24,.28,k)*band(side.x-.58,.86,k);
 float right=band(side.y+.18,.12,k)*band(side.x-.51,.56,k);
 h+=vec3(2.4,2.25,2.1)*(d.x<0.?left:right);
 h+=vec3(2.65,2.6,2.5)*band(top.x+.42,.58,k)*band(top.y-.15,.49,k);
 h+=vec3(1.5,1.55,1.62)*band(top.x-.8,.095,k)*band(top.y,.84,k);
 h+=vec3(.85,.68,.54)*band(d.y+.23,.045,k);
 h*=1.-.83*band(d.y-.04,.11,k);
 h+=vec3(1.6,1.87,2.15)*smoothstep(.68,1.,-d.z)*smoothstep(-.22,.53,d.y);
 return h;
}
float visible(vec3 n){
 vec3 t=S*.5+.5;
 if(max(abs(S.x),abs(S.y))>.99)return 1.;
 float sum=0.;
 t.z-=max(.00045,.0016*(1.-dot(n,L)));
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
 sum+=texture(shadowMap,t+vec3(float(i),float(j),0.)*(M.y>1.?.006:.00145));
 return mix(sum/9.,1.,smoothstep(.74,.99,max(abs(S.x),abs(S.y))));
}
void main(){
 if(depthPass){pixel=vec4(1);return;}
 vec3 n=normalize(N),v=normalize(eye-P),h=normalize(v+L);
 float vis=visible(n),rough=M.y,metal=M.x;
 float grain=fract(sin(dot(floor(P.xz*300.+P.y*215.),vec2(127.1,311.7)))*4375.34)-.5;
 if(metal>.8)n=normalize(n+vec3(0.,.004*sin(P.y*770.)+.004*grain,0.));
 vec3 base=pow(C,vec3(2.2))*(1.+grain*.05);
 if(U.x>=0.)base=mix(base,vec3(.013,.026,.043),texture(printMap,U).a);
 float nv=max(.001,dot(n,v)),nl=max(.0,dot(n,L)),nh=max(.0,dot(n,h));
 vec3 f=mix(vec3(.029),base,metal);
 float a=rough*rough,k=(rough+1.)*(rough+1.)*.125;
 float d=a*a/(3.14159*pow(nh*nh*(a*a-1.)+1.,2.));
 vec3 spec=d*f/(4.*(nv*(1.-k)+k)*(nl*(1.-k)+k));
 vec3 env=studio(reflect(-v,n),rough);
 vec3 F=f+(max(vec3(1.-rough),f)-f)*pow(1.-nv,5.);
 vec3 rgb=base*(1.-metal)*(.29+.14*n.y+vis*nl*.93)+env*F*(1.-rough*.72)+spec*vis*nl*2.;
 rgb*=.68+.32*smoothstep(.0,.32,P.y);
 if(rough>1.){
  float fall=exp(-dot(P.xz,P.xz)*.065);
  rgb=mix(vec3(.016,.029,.036),vec3(.21,.265,.275),fall);
  rgb*=.55+.45*vis;
  rgb*=1.-.78*exp(-dot(P.xz,P.xz)*.83);
  rgb+=grain*.004;
 }
 rgb=(rgb*(2.51*rgb+.03))/(rgb*(2.43*rgb+.59)+.14);
 pixel=vec4(pow(clamp(rgb,0.,1.),vec3(.4545)),1.);
}`;
const ink=[.115,.128,.15,.24,.34],
 leather=[.175,.128,.103,.05,.62],paper=[.93,.91,.85,0,.65],
 enamel=[.115,.19,.275,.4,.24],floor=[.1,.1,.1,0,2],black=[.025,.025,.025,0,.9];
let data=[],faces=[],mesh,index;
const meshes=new Map();
function grid(w,h,sample,mat,T=I,print=false){
 // Topology is immutable per model. Animate rigid groups with the pose basis
 // instead of rebuilding profiles, bevels, indices or UVs on every frame.
 const start=data.length/13,o=T([0,0,0]);
 const seq=index++;
 if(mesh){
  const {first,end}=mesh.groups[seq],src=mesh.local,dst=mesh.world;
  if(print&&h===42)for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){const [p,n]=sample(i/w,j/h);src.set([...p,...n],first+(j*(w+1)+i)*13)}
  const X=add(T([1,0,0]),mul(o,-1)),Y=add(T([0,1,0]),mul(o,-1)),Z=add(T([0,0,1]),mul(o,-1));
  for(let i=first;i<end;i+=13){
   for(let k=0;k<3;k++){
    dst[i+k]=o[k]+src[i]*X[k]+src[i+1]*Y[k]+src[i+2]*Z[k];
    dst[i+3+k]=src[i+3]*X[k]+src[i+4]*Y[k]+src[i+5]*Z[k];
   }
  }
  return;
 }
 groups.push({first:data.length,end:data.length+(w+1)*(h+1)*13});
 for(let y=0;y<=h;y++)for(let x=0;x<=w;x++){
  const [p,n]=sample(x/w,y/h,x,y);
  data.push(...p,...n,...mat,...(print?[x/w,1-y/h]:[-1,-1]));
  if(x&&y){const i=start+y*(w+1)+x;faces.push(i-w-2,i-w-1,i,i-w-2,i,i-1)}
 }
}
function box(T,w,h,d,r,m){
 const half=[w/2,h/2,d/2];r=Math.min(r,...half);
 const seg=r>0?5:1;
 for(let a=0;a<3;a++)for(const side of [-1,1]){
  grid(seg,seg,(u,v,i,j)=>{
   const p=[0,0,0];p[a]=side*half[a];
   const coord=(t,l)=>r?[ -l,-l+r*.5,-l+r,l-r,l-r*.5,l ][t]:(t*2-1)*l;
   p[(a+1)%3]=coord(i,half[(a+1)%3]);p[(a+2)%3]=coord(j,half[(a+2)%3]);
   const q=p.map((s,k)=>Math.sign(s)*Math.min(Math.abs(s),half[k]-r));
   const n=r?norm(add(p,mul(q,-1))):p.map((_,k)=>k===a?side:0);
   return [add(q,mul(n,r)),n];
  },m,T)
 }
}
function lathe(T,profile,m){
 grid(72,profile.length-1,(u,v,i,j)=>{
  const [r,y]=profile[j],a=profile[Math.max(j-1,0)],b=profile[Math.min(j+1,profile.length-1)];
  const x=Math.cos(u*2*pi),z=Math.sin(u*2*pi),dy=b[1]-a[1];
  return [[r*x,y,r*z],norm([dy*x,a[0]-b[0],dy*z])];
 },m,T)
}
function disc(T,r,h,m){
 const e=Math.min(h*.26,r*.08);
 lathe(T,[[0,0],[r-e,0],[r,e],[r,h-e],[r-e,h],[0,h]],m)
}
function mark(T,w,h,m){grid(1,1,(u,v)=>[[(u-.5)*w,(v-.5)*h,0],[0,0,1]],m,T,true)}
let groups=[];
const alloy=[.73,.765,.78,.85,.36],rubber=[.085,.096,.115,.04,.67],porcelain=[.94,.945,.9,.015,.24],
 shell=[.15,.35,.45,.35,.33],trim=[.78,.32,.12,.12,.51],ceramic=[.16,.27,.33,.045,.29];
function torus(T,r,tube,mat,start=0,sweep=2*pi){
 grid(48,12,(u,v)=>{
  const a=start+u*sweep,b=v*pi*2,x=Math.cos(a),y=Math.sin(a),h=r+tube*Math.cos(b);
  return [[x*h,y*h,tube*Math.sin(b)],[x*Math.cos(b),y*Math.cos(b),Math.sin(b)]];
 },mat,T)
}
function suitcase(base,t){
 const T=(x,y,z,a=0,b=0,c=0)=>pose(x,y,z,a,b,c,base);
 // Two moulded hard shells, recessed ribbing, compression seam, castors.
 for(const x of [-.59,.59])for(const z of [-.27,.27]){
  box(T(x,.23,z),.18,.23,.14,.054,ink);
  for(const dx of [-.072,.072])disc(T(x+dx-.027,.113,z,0,0,-pi/2),.106,.054,rubber);
  disc(T(x+.099,.113,z,0,0,-pi/2),.05,.014,alloy);
 }
 box(T(0,1.27,0),1.59,1.978,.88,.18,rubber);
 for(const z of [-.24,.24])box(T(0,1.27,z),1.63,2.01,.438,.152,shell);
 for(const s of [-1,1])box(T(0,1.27,s*.037),1.616,1.997,.028,.014,alloy);
 for(let i=-3;i<=3;i++){
  box(T(i*.184,1.27,.453),.094,1.64,.067,.033,shell);
 }
 for(const y of [.52,2.01])for(const x of [-.763,.763])box(T(x,y,.26),.102,.24,.32,.047,ink);
 const rise=.42*t;
 for(const x of [-.35,.35]){
  box(T(x,2.09+rise,-.24),.068,.66,.073,.023,alloy);
  box(T(x,2.255,-.24),.119,.09,.14,.032,rubber);
 }
 box(T(0,2.43+rise,-.24),.84,.121,.145,.05,ink);
 box(T(0,2.48+rise,-.24),.245,.027,.083,.012,alloy);
 box(T(0,2.27,.19),.65,.09,.144,.04,rubber);
 const tag=T(.38,2.18,.53,-.05,.11,.26+.12*Math.sin(2*pi*t));
 box(pose(0,-.12,0,0,0,0,tag),.062,.37,.035,.01,leather);
 box(pose(0,-.5,.02,0,0,0,tag),.378,.58,.077,.038,trim);
 for(let i=0;i<3;i++)box(pose(0,-.47-i*.067,.061,0,0,0,tag),.21,.016,.008,0,leather);
}
function meal(t){
 lathe(I,[[0,.05],[.72,.05],[.89,.065],[1.21,.143],[1.45,.188],[1.48,.22],[1.465,.256],[1.34,.24],[1.15,.196],[.79,.145],[0,.132]],porcelain);
 const up=.19*t,T=pose(-.12,.146+up,.08,0,.16,-.046*t);
 lathe(T,[[0,0],[.46,0],[.52,.03],[.52,.105],[.61,.15],[.77,.32],[.84,.59],[.888,.99],[.886,1.077],[.865,1.093],[.84,1.091],[.82,1.074],[.815,.84],[0,.82]],ceramic);
 torus(pose(.965,.617,0,0,0,0,T),.352,.083,ceramic,-1.98,3.96);
 disc(pose(0,.955,0,0,0,0,T),.818,.026,[.55,.27,.115,0,.39]);
 // Rosetta foam on the coffee surface.
 for(const sign of [-1,1])for(let j=0;j<7;j++){
  grid(18,2,(u,v)=>{
   const q=(.48-.038*j)*u;
   const z=.45-j*.125-.22*u*u+.096*Math.sin(pi*u)*(v-.5);
   return [[sign*q,.987,z],[0,1,0]];
  },porcelain,T);
 }
 grid(2,8,(u,v)=>[[(u-.5)*.036*(1-v),.99,.57-v*1.1],[0,1,0]],porcelain,T);
 for(let i=0;i<3;i++){
  const bean=pose(-.78+i*.26,.095,1.42+(i%2)*.18,0,.4+i*.9);
  grid(22,14,(u,v)=>{
   const a=u*pi*2,b=v*pi,s=Math.sin(b),n=[Math.cos(a)*s,Math.sin(a)*s,Math.cos(b)];
   return [[.114*n[0],.085*n[1]-.025*Math.exp(-90*n[0]*n[0]),.176*n[2]],n];
  },[.275,.131,.088,0,.56],bean);
 }
}
function printer(progress){
 const T=pose(0,.025,.06,0,-.06);
 box(pose(0,.65,0,0,0,0,T),2.27,1.31,1.85,.195,ink);
 box(pose(0,.83,0,0,0,0,T),2.222,.043,1.839,.021,rubber);
 box(pose(0,1.271,-.01,0,0,0,T),2.15,.18,1.57,.09,shell);
 box(pose(0,1.352,-.16,0,0,0,T),1.83,.047,.19,.022,black);
 box(pose(0,1.38,-.045,0,0,0,T),1.75,.026,.042,.01,alloy);
 box(pose(-.72,1.361,.43,0,0,0,T),.28,.032,.14,.014,ink);
 for(let i=0;i<7;i++)box(pose(.63,.29+i*.05,.928,0,0,0,T),.47,.026,.008,0,rubber);
 const l=1.06+progress*.87;
 grid(2,42,(u,v)=>{
  const q=l*v;
  return [[(u-.5)*1.38,1.35+1.68*Math.sin(.677*q),-.16+.15*q*q-.25*q],norm([0,.25-.3*q,1.137*Math.cos(.677*q)])];
 },paper,T,true);
}
function model(key,t){
 index=0;data.length=faces.length=0;
 grid(1,1,(u,v)=>[[(u-.5)*100,0,(v-.5)*100],[0,1,0]],floor);
 const travel=1-(1-t)**3,pulse=Math.sin(pi*t)**2;
 // Public discovery objects. No property records or QR payloads.
 if(key==="book"){
  const T=pose(0,1.08,0,-.21,-.08);
  box(pose(0,.064,0),2.32,.12,1.15,.052,leather);
  box(T,2.23,2,.19,.085,enamel);
  box(pose(0,0,.12,0,0,0,T),2.14,1.92,.09,.043,paper);
  box(pose(0,.69,.17,0,0,0,T),2.16,.5,.08,.039,trim);
  for(let i=-2;i<3;i++){
   torus(pose(i*.39,.93,.08,0,pi/2,0,T),.193,.034,alloy);
   for(let j=0;j<3;j++){
    const active=i===1&&j===1;
    box(pose(i*.39,.19-j*.39,.18+(active?.12*pulse:0),0,0,0,T),.305,.3,.055,.027,active?trim:j===1&&i<=0?shell:[.6,.68,.71,0,.72]);
   }
  }
 }
 if(key==="clean"){
  for(let i=0;i<3;i++){
   const T=pose(0,.274+i*.544+(i===2?.42*(1-travel):0),0,0,-.13+i*.1);
   const cloth=i===1?ceramic:paper;
   box(T,2.28,.55,1.58,.26,cloth);
   for(let j=0;j<2;j++){
    box(pose(0,j*.14-.07,.757,0,0,0,T),1.85,.122,.092,.045,cloth);
    for(let s of [-1,1])box(pose(s*.68,j*.14-.07,.801,0,0,0,T),.047,.114,.011,.005,i===1?paper:ceramic);
   }
  }
  for(let j=0;j<2;j++){
   const T=pose(.69*j-.345,1.952,-.46,pi/2,0,0);
   disc(T,.325,.99,paper);
   for(let n=1;n<6;n++)torus(pose(0,0,1.0,0,0,0,T),.055*n,.015,porcelain);
  }
 }
 if(key==="chart"||key==="fiqi"){
  const wave=key==="fiqi",count=wave?17:5;
  box(pose(0,.102,0),2.54,.204,.85,.085,leather);
  box(pose(0,.21,0),2.44,.048,.76,.022,alloy);
  for(let i=0;i<count;i++){
   const height=wave?.32+1.42*Math.abs(Math.sin(.68*i+3.14*t))*Math.sin(.19*i):.21+[.48,1.05,.76,1.64,1.3][i]*travel;
   const T=pose((i-(count-1)/2)*(wave?.136:.46),.23+height/2,0);
   box(T,wave?.104:.39,height,wave?.23:.45,wave?.05:.06,wave?(i%4?porcelain:shell):i===3?trim:i%2?ceramic:shell);
  }
 }
 if(key==="service"){
  const T=pose(0,1.23,0,-.18,.08,-.04);
  box(T,1.84,2.4,.17,.08,leather);
  box(pose(0,0,.12,0,0,0,T),1.68,2.18,.08,.038,paper);
  box(pose(0,1.06,.19,0,0,0,T),.88,.29,.12,.056,alloy);
  for(let i=0;i<4;i++){
   box(pose(-.54,.6-.42*i,.17,0,0,0,T),.19,.19,.04,.018,i<1+travel*3?shell:alloy);
   for(let j=0;j<2;j++)box(pose(j?-.04:.13,.65-.42*i-.106*j,.18,0,0,0,T),j?.68:1.02,.041,.026,.012,j?alloy:ink);
  }
 }
 if(key==="rooms")suitcase(pose(0,0,0,0,-.12+.24*travel),travel);
 if(key==="pos")printer(t*t*(3-2*t));
 if(key==="menu")meal(pulse);
 if(key==="reception"){
  disc(I,1.27,.113,rubber);
  lathe(I,[[0,.09],[1.23,.09],[1.29,.134],[1.3,.161],[1.28,.21],[1.12,.25],[1.09,.33],[.98,.36],[0,.36]],leather);
  disc(pose(0,.19,0),1.29,.027,alloy);
  const dome=Array.from({length:40},(_,i)=>[1.025*Math.cos(i*pi/78),.52+.92*Math.sin(i*pi/78)]);
  lathe(I,[[0,.36],[1.076,.36],[1.098,.387],[1.096,.438],[1.058,.472],...dome],alloy);
  disc(pose(0,1.414,0),.216,.075,ink);
  lathe(pose(0,1.434-.15*Math.pow(Math.sin(pi*t),12),0),[[.073,0],[.073,.235],[.105,.245],[.286,.269],[.302,.296],[.303,.35],[.265,.39],[0,.4]],alloy);
  for(let i=0;i<2;i++){
   const T=pose(-1.52,.046+.08*i,1.05,-1.57,-.25+i*.22,0);
   box(T,1.07,.64,.075,.036,i?shell:ink);
   box(pose(-.34,0,.041,0,0,0,T),.132,.652,.008,0,i?paper:rubber);
  }
 }
 if(key==="staff"){
  const T=pose(0,1.28,.04,-.16,-.04,.14+.18*Math.exp(-3*t)*Math.sin(9*t));
  box(T,1.65,2.28,.132,.061,shell);
  box(pose(0,-.03,.07,0,0,0,T),1.53,1.98,.044,.021,paper);
  mark(pose(0,-.04,.093,0,0,0,T),1.51,1.94,paper);
  box(pose(0,1.11,.09,0,0,0,T),.39,.36,.16,.056,alloy);
  disc(pose(0,1.09,.171,pi/2,0,0,T),.059,.015,ink);
  torus(pose(0,1.37,.02,0,0,0,T),.14,.026,alloy);
  for(const sign of [-1,1]){
   const B=pose(sign*.52,2.78,-.015,0,0,-sign*.36,T);
   box(B,.268,2.88,.042,.02,enamel);
   for(const x of [-.103,.103])box(pose(x,0,.022,0,0,0,B),.01,2.83,.004,0,shell);
  }
 }
 if(key==="qr"){
  box(pose(0,.113,0),2.22,.214,1.185,.089,leather);
  box(pose(0,.22,0),2.036,.07,1.034,.034,ink);
  const T=pose(0,1.31,.0,-.153,.42*(1-travel));
  box(T,1.825,2.309,.102,.045,shell);
  box(pose(0,.03,.053,0,0,0,T),1.694,1.99,.012,.005,paper);
  mark(pose(0,.022,.061,0,0,0,T),1.65,1.944,paper);
 }
}
function setup(g){
 const program=g.createProgram();
 for(const [type,source] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
  const shader=g.createShader(type);g.shaderSource(shader,source);g.compileShader(shader);
  if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
  g.attachShader(program,shader);
 }
 g.linkProgram(program);
 if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
 g.useProgram(program);
 const loc=name=>g.getUniformLocation(program,name);
 const u=Object.fromEntries(["view","light","L","eye","target","scale","aspect","depthPass","shadowMap","printMap"].map(n=>[n,loc(n)]));
 const matrix=(axis,up=[0,1,0])=>{
  const x=norm(cross(up,axis)),y=cross(axis,x);
  return [0,1,2].flatMap(i=>[x[i],y[i],axis[i]]);
 };
 const light=norm([-.39,.94,.38]);
 g.uniform3fv(u.L,light);g.uniformMatrix3fv(u.light,false,matrix(light));
 g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());
 let off=0;
 [3,3,3,2,2].forEach((size,index)=>{g.enableVertexAttribArray(index);g.vertexAttribPointer(index,size,g.FLOAT,false,52,off);off+=4*size});
 g.enable(g.DEPTH_TEST);
 const texture=()=>{
  const tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,tex);
  for(const p of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,p,g.CLAMP_TO_EDGE);
  for(const p of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,p,g.LINEAR);
  return tex
 };
 const depth=texture(),res=768;
 g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,res,res,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);
 const fb=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,fb);
 g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,depth,0);
 g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
 g.uniform1i(u.shadowMap,0);g.uniform1i(u.printMap,1);
 g.activeTexture(g.TEXTURE1);
 const prints={};
 for(const k of ["staff","qr","pos","menu","reception","rooms"]){
  const label=document.createElement("canvas");label.width=384;label.height=480;
  const ctx=label.getContext("2d");ctx.textAlign="center";
  if(k==="staff"){
   ctx.font="bold 39px system-ui";ctx.fillText("STAFF",192,323);
   ctx.beginPath();ctx.arc(192,126,55,0,2*pi);ctx.fill();
   ctx.beginPath();ctx.arc(192,253,92,pi,pi*2);ctx.fill();
   for(let i=0;i<40;i++)ctx.fillRect(61+i*6.6,376,2+i%4,48);
  }else if(k==="qr"){
   ctx.font="bold 28px system-ui";ctx.fillText("GUEST SERVICES",192,56);
   // Decorative non-scannable matrix. Production guest codes come only from the QR service.
   for(let x=0;x<25;x++)for(let y=0;y<25;y++){
    const a=Math.min(x,24-x),b=Math.min(y,24-y);
    const on=a<8&&b<8&&(x<8||y<8)?a<7&&b<7&&(a===0||b===0||a===6||b===6||a>=2&&a<=4&&b>=2&&b<=4):Math.sin(x*152+y*42+x*y*2.61)>0;
    if(on)ctx.fillRect(42+x*12,90+y*12,12,12);
   }
   ctx.font="600 19px system-ui";ctx.fillText("PREVIEW",192,442);
  }else if(k==="pos"){
   for(let j=0;j<8;j++){
    ctx.fillRect(42,108+j*34,98+(j%3)*23,8);ctx.fillRect(268,108+j*34,72,8);
   }
   ctx.fillRect(42,80,300,3);ctx.fillRect(42,384,300,3);
   ctx.font="bold 24px system-ui";ctx.fillText("RECEIPT",192,51);
  }
  prints[k]=texture();g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,label);
  g.generateMipmap(g.TEXTURE_2D);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
 }
 return ({key,canvas},t)=>{
  const w=canvas.width,h=canvas.height;
  if(surface.width<w)surface.width=w;if(surface.height<h)surface.height=h;
  mesh=meshes.get(key);
  if(!mesh){
   groups=[];model(key,0);
   mesh={groups,local:new Float32Array(data),world:new Float32Array(data),indices:new Uint16Array(faces)};
   meshes.set(key,mesh);
  }
  model(key,t);
  g.bufferData(g.ARRAY_BUFFER,mesh.world,g.DYNAMIC_DRAW);
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,mesh.indices,g.DYNAMIC_DRAW);
  const a=.32+.32*(1-t)**2+(key==="staff"?-.54:0);
  const v=norm([Math.sin(a),key==="pos"?.34:key==="menu"?.685:.3,Math.cos(a)]);
  const y={book:1.09,clean:1.14,chart:1.05,fiqi:.94,service:1.28,staff:1.35,rooms:1.425,qr:1.26,pos:1.38,menu:.606,reception:.895}[key];
  g.uniform3fv(u.eye,add([0,y,0],mul(v,12)));g.uniform3fv(u.target,[0,y,0]);
  g.uniformMatrix3fv(u.view,false,matrix(v));
  g.uniform1f(u.scale,Math.min(({book:.65,clean:.632,chart:.68,fiqi:.69,service:.62,reception:.64,menu:.628,pos:.5,rooms:.587,qr:.606,staff:.624})[key],w/h*.47)*(1-.09*(1-t)**2));
  g.uniform1f(u.aspect,w/h);
  g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,prints[key]);g.activeTexture(g.TEXTURE0);
  for(const shadow of [true,false]){
   g.bindFramebuffer(g.FRAMEBUFFER,shadow?fb:null);
   g.bindTexture(g.TEXTURE_2D,shadow?null:depth);
   g.uniform1i(u.depthPass,shadow?1:0);
   g.viewport(0,0,shadow?res:w,shadow?res:h);
   g.clearColor(.05,.06,.07,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
   g.drawElements(g.TRIANGLES,mesh.indices.length,g.UNSIGNED_SHORT,0);
  }
  canvas.getContext("2d").drawImage(surface,0,surface.height-h,w,h,0,0,w,h);
 };
}
let draw;
const reduce=matchMedia("(prefers-reduced-motion:reduce)");
function mount(key,host){
 const canvas=document.createElement("canvas");
 canvas.setAttribute("aria-hidden","true");
 host.replaceChildren(canvas);
 const state={canvas,key};
 let raf=0,start=0,visible=false,played=false;
 function stop(){cancelAnimationFrame(raf);raf=0}
 function fail(){
  stop();host.replaceChildren();
  if(host.matches("button"))host.textContent="Explore services";
  else if(host.classList.contains("model"))host.removeAttribute("hidden");else host.hidden=true;
 }
 function paint(t){
  if(!host.isConnected||!visible||document.hidden)return;
  try{
   const w=host.clientWidth,h=host.clientHeight;
   if(!w||!h)return;
   const dpr=Math.min(t<1?1.4:2,Math.max(1.85,devicePixelRatio),880/w);
   const width=Math.round(w*dpr),height=Math.round(h*dpr);
   if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
   draw(state,t);
  }catch(e){fail();console.error(e)}
 }
 function frame(now){
  raf=0;
  if(!host.isConnected||!visible||document.hidden)return;
  const t=reduce.matches?1:Math.max(0,Math.min(1,(now-start)/1300));
  paint(t);
  if(t<1)raf=requestAnimationFrame(frame);
 }
 function play(){
  stop();start=performance.now();raf=requestAnimationFrame(frame);
 }
 if(!gl){fail();return}
 if(!draw){try{draw=setup(gl)}catch(e){fail();console.error(e);return}}
 const io=new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  if(!visible){stop();return}
  if(!played&&host.matches(".dx-art,.bell"))play();else paint(1);
  played=true;
 });
 io.observe(host);
 const ro=new ResizeObserver(()=>{if(!raf)paint(1)});ro.observe(host);
 const target=host.closest("button")||host;
 target.addEventListener("pointerenter",()=>{if(!raf&&!reduce.matches)play()});
 if(host.matches(".bell,.dx-art"))host.addEventListener("click",play);
 instances.add({host,clean(){stop();ro.disconnect();io.disconnect()},resume(){if(!raf)paint(1)}});
}
new MutationObserver(()=>{
 for(const item of instances)if(!item.host.isConnected){item.clean();instances.delete(item)}
}).observe(document.documentElement,{childList:true,subtree:true});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)instances.forEach(item=>item.resume())});
surface.addEventListener("webglcontextlost",e=>e.preventDefault());
surface.addEventListener("webglcontextrestored",()=>{draw=setup(gl);instances.forEach(item=>item.resume())});
window.odaStayArt=mount;
const desk=document.querySelector("#services .bell");
if(desk)mount("reception",desk);
})();
