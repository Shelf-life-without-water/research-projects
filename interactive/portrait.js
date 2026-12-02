import {coordinates, triangles} from './face-geometry.js';

const TAU = Math.PI * 2;
const clamp = n => Math.max(0, Math.min(1, n));
const renderers = new WeakMap();
const colors = [[0.88, 0.83, 0.71], [0.66, 0.95, 0.61]];

const leftEye = [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246];
const rightEye = [263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466];
const mouthRing = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];

function makeModel() {
  const vertices = [], faces = [];
  function vertex(x, y, z) {
    vertices.push([x, y, z]);
    return vertices.length - 1;
  }
  function triangle(a, b, c, material = 0) { faces.push([a, b, c, material]); }
  function band(a, b, material) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      triangle(a[i], b[i], a[j], material);
      triangle(a[j], b[i], b[j], material);
    }
  }
  for (let i = 0; i < coordinates.length; i += 3) {
    vertex(coordinates[i] / 100, coordinates[i + 1] / 100, coordinates[i + 2] / 100);
  }
  const apertures=[leftEye,rightEye,mouthRing].map(loop=>new Set(loop));
  for (let i = 0; i < triangles.length; i += 3) {
    const a=triangles[i], b=triangles[i+1], c=triangles[i+2];
    if (!apertures.some(ring=>ring.has(a)&&ring.has(b)&&ring.has(c))) triangle(a,b,c);
  }

  const rim = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
  let previous = rim;
  for (let s = 1; s < 15; s++) {
    const angle = (s / 15) * Math.PI / 2, t = Math.sin(angle), k = Math.cos(angle);
    const ring = rim.map(index => {
      const [x,y,z] = vertices[index];
      return vertex(x * (k + 0.09 * Math.sin(2 * angle)), y*k + (y>0 ? 3.6*y/8.26 : 0.5)*Math.sin(2*angle)+t*1.3, z*(1-t)-10.5*t);
    });
    band(previous,ring,1);
    previous=ring;
  }
  const pole=vertex(0,1.3,-10.5);
  for(let j=0;j<previous.length;j++) triangle(previous[j],pole,previous[(j+1)%previous.length],1);

  const neck = [[-5.6,4.05,3.8,-2.5],[-7.5,4.0,3.85,-2.7],[-9.4,3.8,3.65,-3],[-11.5,4.05,3.75,-3.0],[-12.7,4.6,4.15,-3.0],[-13.7,6.6,4.8,-3.0],[-14.7,9.55,5.35,-3.1],[-16.25,12.4,5.8,-3.3],[-18.5,13.7,6.0,-3.55],[-20.2,14.0,5.95,-3.7]];
  previous = null;
  for (const [y,w,d,cz] of neck) {
    const ring = Array.from({length:40},(_,i) => {
      const a=i*TAU/40;
      return vertex(w*Math.cos(a),y + Math.abs(Math.cos(a))*(y < -13 ? -0.8:0),cz+d*Math.sin(a));
    });
    if(previous) band(previous,ring,2);
    previous=ring;
  }
  for(const side of [-1,1]) {
    previous=null;
    for (let j=0;j<=6;j++){
      const r=1-j/7;
      const ring = Array.from({length:28},(_,i)=>{
        const a=i*TAU/28, sn=Math.sin(a),cs=Math.cos(a);
        return vertex(side*(7.6+0.6*Math.sin(j/6*Math.PI)+0.14*r*cs), 0.18+r*2.16*sn,-2.85+(0.87+0.24*sn)*r*cs+0.27*sn);
      });
      if(previous) band(previous,ring,3);
      previous=ring;
    }
    const anchor=vertex(side*7.7,0.2,-2.9);
    for(let i=0;i<previous.length;i++) triangle(previous[i],previous[(i+1)%previous.length],anchor,3);
  }
  function patch(loop, x,y,z, material) {
    const center=vertex(x,y,z);
    for(let i=0;i<loop.length;i++) triangle(loop[i],loop[(i+1)%loop.length],center,material);
  }
  patch(leftEye,-3.12,2.64,4.06,4);
  patch(rightEye,3.12,2.64,4.06,4);
  patch(mouthRing,0,-4.28,4.9,5);

  return {vertices,faces};
}
const model=makeModel();

function pose(state, index) {
  const time=Number.isFinite(state.time)?state.time:0;
  const cue=clamp(state.cue||0), strength=index?clamp(state.response||0):cue*0.60;
  const talk=index?clamp(state.speech||0):cue;
  const mouth=talk*(0.28+0.72*(0.48+0.32*Math.sin(time*15.1+index)+0.20*Math.sin(time*24.4)));
  const blink=Math.pow(Math.max(0, Math.cos(time*1.43+1.5+index*1.7)),180)*0.36;
  const smile=(state.expression==='smile'||!state.expression?strength:0);
  const worry=state.expression==='concern'?strength:0;
  const surprise=state.expression==='surprise'?strength:0;
  return {time,index,strength,mouth,blink,smile,worry,surprise};
}
function deformed(p, s) {
  let [x,y,z]=p;
  const a=Math.abs(x);
  if(z>0.5 && y<6.3 && y>-9.6) {
    const lips = Math.exp(-((y+4.3)**2)/1.25 - ((a-2.3)**2)/2.3);
    const cheeks = Math.exp(-((y+1.6)**2)/5.0 - ((a-4.0)**2)/2.0);
    const brows = Math.exp(-((y-4.55)**2)/0.9 - ((a-3.10)**2)/5.2);
    const eye = Math.exp(-((y-2.64)**2)/0.44 - ((a-3.12)**2)/2.65);
    const lower = clamp((-y-3.9)/1.1) * Math.exp(-((y+5.7)**2)/15.5 - x*x/14);
    y+=lips*(0.9*s.smile-0.60*s.worry)+cheeks*0.39*s.smile;
    x+=Math.sign(x)*lips*(0.35*s.smile-0.24*s.surprise);
    y+=brows*(0.92*s.surprise+s.worry*(0.92-0.36*(a-2))-0.1*s.smile);
    y+=eye*(y-2.64)*(0.52+s.surprise*0.80-s.blink*2.8-s.smile*0.20);
    y-=lower*(s.mouth*1.2+s.surprise*0.62);
    z+=cheeks*0.16*s.smile;
  }
  if(!s.index) { x*=1.022; y*=0.985; }
  return [x,y,z];
}
function makeSurface(s) {
  const points=model.vertices.map(p=>deformed(p,s));
  const normals=points.map(()=>[0,0,0]);
  const facet=[];
  for(const [a,b,c,material] of model.faces) {
    const p=points[a],u=points[b],v=points[c];
    const ax=u[0]-p[0], ay=u[1]-p[1], az=u[2]-p[2];
    const bx=v[0]-p[0], by=v[1]-p[1], bz=v[2]-p[2];
    let nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
    const center=material===3?[Math.sign(p[0])*7.45,.18,-2.85]:[0,material===2?-12:0,-2.3];
    const flip=material>=4 ? nz<0 : nx*(p[0]-center[0])+ny*(p[1]-center[1])*(material===2?0:1)+nz*(p[2]-center[2])<0;
    if(flip){ nx=-nx; ny=-ny; nz=-nz; }
    facet.push([nx,ny,nz]);
    for(const i of [a,b,c]){
      const n=normals[i]; n[0]+=nx; n[1]+=ny; n[2]+=nz;
    }
  }
  for(const n of normals) {const l=Math.hypot(...n)||1;n[0]/=l;n[1]/=l;n[2]/=l;}
  return {points,normals,facet};
}
function camera(index,s,w,h) {
  const dir=index?-1:1;
  const yaw=dir*(.78 + (index? .16:0) + 0.024*Math.sin(s.time*.9+index));
  const pitch=.025 + .022*Math.cos(s.time*1.3+index) + s.strength*(index?.055:.025);
  return {
    cy:Math.cos(yaw), sy:Math.sin(yaw), cp:Math.cos(pitch), sp:Math.sin(pitch),
    scale:Math.min(h/29.5,w/40.5), x:w*(index?.75:.25),y:h*.405
  };
}
function rotate(x,y,z,c) {
  const rz=-c.sy*x+c.cy*z;
  return [c.cy*x+c.sy*z,c.cp*y-c.sp*rz,c.sp*y+c.cp*rz];
}

const vertexShader = `
attribute vec3 point, normal, original;
attribute vec4 details;
uniform vec4 camera;
uniform vec2 anchor, viewport;
uniform float size;
varying vec3 local, nrm, bary;
varying float region;
vec3 rotate(vec3 p) {
  float z=-camera.y*p.x+camera.x*p.z;
  return vec3(camera.x*p.x+camera.y*p.z,camera.z*p.y-camera.w*z,camera.w*p.y+camera.z*z);
}
void main(){
  vec3 v=rotate(point+vec3(0.,0.,1.5));
  vec2 pixel=anchor+size*v.xy*vec2(1.,-1.);
  gl_Position=vec4(2.*pixel.x/viewport.x-1.,1.-2.*pixel.y/viewport.y,-v.z/48.,1.);
  local=original;nrm=rotate(normal);bary=details.xyz;region=details.w;
}`;
const fragmentShader = `
precision mediump float;
varying vec3 local,nrm,bary;
varying float region;
uniform vec3 tint;
uniform float density;
uniform vec2 sweep;
float bell(vec2 offset,vec2 dims){ vec2 p=offset/dims;return exp(-dot(p,p)); }
void main(){
  vec3 n=normalize(nrm);
  float a=abs(local.x),y=local.y,z=local.z;
  float diffuse=max(0.,dot(n,normalize(vec3(-.58,.75,.47))));
  float edge=pow(1.-min(1.,abs(n.z)),2.65);
  float bounce=max(0.,dot(n,normalize(vec3(.60,-.28,.37))));
  float material=.15+.71*pow(diffuse,.72)+.10*bounce;
  float tone=material;
  float light=diffuse;
  float facial=1.-step(.5,region);
  float browY=4.93-.24*pow(a-3.1,2.);
  tone-=facial*.15*bell(vec2(a-3.33,y-browY),vec2(1.3,.23));
  tone-=facial*.27*bell(vec2(a-1.06,y+1.73),vec2(.48,.28));
  tone-=facial*.18*bell(vec2(a-3.25,y-2.54),vec2(1.8,.72));
  tone+=facial*.10*bell(vec2(a-3.32,y-.40),vec2(2.0,1.25));
  tone-=facial*.12*bell(vec2(a,y+4.52),vec2(2.05,.39));
  if(region>2.5&&region<3.5) tone-=.18*bell(vec2(z+2.9,y-.02),vec2(.62,1.30));
  if(region>3.5&&region<4.5){
    float iris=length((vec2(a-3.08,y-2.62))/vec2(.47,.48));
    tone=mix(.09,.67,smoothstep(.73,1.,iris));
    tone+=.33*bell(vec2(a-3.06,y-2.78),vec2(.12,.12));
  }
  if(region>4.5)tone=.065;
  float lineFreq=2.45*max(.65,min(1.1,density));
  float scan=pow(.5+.5*cos((y+.22*z+.04*local.x)*6.283*lineFreq),8.);
  float wash=clamp(tone,0.,1.);
  float edgeDist=min(min(bary.x,bary.y),bary.z);
  float grid=1.-smoothstep(.002,.048,edgeDist);
  float dots=smoothstep(.82,1.,sin(local.x*12.9+z*3.0))*smoothstep(.76,1.,cos(y*15.3+z*.75));
  float ink=.035+pow(wash,1.53)*.68+.18*edge;
  float beam=exp(-1.8*abs(y-sweep.x));
  ink+=beam*sweep.y*(.10+.32*grid+.20*scan);
  ink+=scan*(.15*wash+.048)+grid*(.052+.050*light)+.12*dots*wash;
  ink+=.08*pow(max(0.,dot(n,normalize(vec3(-.43,.49,.77)))),16.);
  if(region>4.5) ink=.032;
  vec3 graphite=vec3(.025,.04,.036);
  gl_FragColor=vec4(graphite+tint*ink,1.);
}`;

function shader(gl,type,source) {
  const part=gl.createShader(type);
  gl.shaderSource(part,source);gl.compileShader(part);
  if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(part));
  return part;
}
function makeGL(gl) {
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,vertexShader));
  gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,fragmentShader));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const loc={};
  for(const name of ['camera','anchor','viewport','size','tint','density','sweep']) loc[name]=gl.getUniformLocation(program,name);
  const buffer=gl.createBuffer(),data=new Float32Array(model.faces.length*3*13);
  const attrs=[['point',3,0],['normal',3,3],['original',3,6],['details',4,9]].map(([key,n,k])=>[gl.getAttribLocation(program,key),n,k]);
  const original=model.vertices;
  let offset=0;
  for(const [a,b,c,id] of model.faces){
    for(const [j,i] of [a,b,c].entries()){
      data.set(original[i],offset+6);
      data[offset+9+j]=1;data[offset+12]=id;offset+=13;
    }
  }
  return (w,h,state)=>{
    gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [loc,n,k] of attrs){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,52,k*4);}
    gl.uniform2f(loc.viewport,w,h);
    for(const index of [0,1]){
      const s=pose(state,index), surface=makeSurface(s), c=camera(index,s,w,h);
      let k=0;
      for(const f of model.faces){
        for(let j=0;j<3;j++){const i=f[j];data.set(surface.points[i],k);data.set(surface.normals[i],k+3);k+=13;}
      }
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      gl.uniform4f(loc.camera,c.cy,c.sy,c.cp,c.sp);
      gl.uniform2f(loc.anchor,c.x,c.y);gl.uniform1f(loc.size,c.scale);
      gl.uniform3fv(loc.tint,colors[index]);gl.uniform1f(loc.density,c.scale/13);
      gl.uniform2f(loc.sweep,10-28*((s.time*.29+index*.15)%1),s.strength);
      gl.drawArrays(gl.TRIANGLES,0,model.faces.length*3);
    }
  };
}

function make2D(ctx) {
  return (w,h,state)=>{
    const dpr=ctx.canvas.width/w;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    for(const index of [0,1]){
      const s=pose(state,index), surface=makeSurface(s), c=camera(index,s,w,h);
      const pp=surface.points.map(([x,y,z])=>{
        const q=rotate(x,y,z+1.5,c);
        return [c.x+c.scale*q[0],c.y-c.scale*q[1],q[2]];
      });
      const ordered=model.faces.map(([a,b,d,material],i)=>({a,b,d,material,i,z:pp[a][2]+pp[b][2]+pp[d][2]})).sort((a,b)=>a.z-b.z);
      const color=colors[index];
      ctx.lineJoin='round';ctx.lineWidth=.45;
      for(const {a,b,d,material,i} of ordered) {
        const face=surface.facet[i],n=rotate(...face,c),len=Math.hypot(...n)||1;
        const tone=material===5?.035:material===4?.52:.13+.59*Math.max(0,(-.58*n[0]+.75*n[1]+.47*n[2])/len)+.055*(1-Math.abs(n[2])/len);
        const rgb=color.map(v=>Math.round(9+v*250*tone));
        ctx.fillStyle='rgb('+rgb.join(',')+')';
        ctx.strokeStyle='rgba('+color.map(v=>Math.round(v*210)).join(',')+',.26)';
        const u=pp[a],v=pp[b],q=pp[d];
        ctx.beginPath();ctx.moveTo(u[0],u[1]);ctx.lineTo(v[0],v[1]);ctx.lineTo(q[0],q[1]);ctx.closePath();ctx.fill();ctx.stroke();
        if(material===4){
          const center=pp[[a,b,d].find(v=>v>=468)];
          if(center) {
            ctx.save();ctx.clip();ctx.fillStyle='#15201a';
            ctx.beginPath();ctx.ellipse(center[0],center[1],c.scale*.37,c.scale*.46,0,0,TAU);ctx.fill();
            ctx.restore();
          }
        } else if(material<4) {
          const positions=[u,v,q], levels=[a,b,d].map(id=>model.vertices[id][1]+.22*model.vertices[id][2]+.04*model.vertices[id][0]);
          const low=Math.min(...levels),high=Math.max(...levels),step=.51;
          ctx.strokeStyle='rgba('+color.map(v=>Math.round(v*235)).join(',')+',.20)';
          ctx.lineWidth=.45;ctx.beginPath();
          for(let level=Math.ceil(low/step)*step;level<high;level+=step) {
            let start=null;
            for(let j=0;j<3;j++){
              const k=(j+1)%3;
              if((levels[j]<=level)!==(levels[k]<=level)) {
                const mix=(level-levels[j])/(levels[k]-levels[j]);
                const x=positions[j][0]+mix*(positions[k][0]-positions[j][0]);
                const y=positions[j][1]+mix*(positions[k][1]-positions[j][1]);
                if(start){ctx.moveTo(start[0],start[1]);ctx.lineTo(x,y);break;}
                start=[x,y];
              }
            }
          }
          ctx.stroke();
        }
      }
    }
  };
}
export function drawPortraits(canvas,state={}) {
  const w=canvas.clientWidth||state.width||600,h=canvas.clientHeight||state.height||300;
  const dpr=Math.min(window.devicePixelRatio||1,1.8);
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  let draw=renderers.get(canvas);
  if(!draw){
    let gl;
    try {gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:false,preserveDrawingBuffer:false});} catch {}
    if(gl) draw=makeGL(gl);
    else{const ctx=canvas.getContext('2d');if(!ctx)return;draw=make2D(ctx);}
    renderers.set(canvas,draw);
    canvas.addEventListener('webglcontextlost', e=>{e.preventDefault();});
    canvas.addEventListener('webglcontextrestored', ()=>{renderers.delete(canvas);drawPortraits(canvas,state);});
  }
  draw(w,h,state);
}
