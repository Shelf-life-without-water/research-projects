/* The presentation rig operates on a licensed, textured scan. See SCAN-LICENSE.txt. */
const asset = name => new URL(name, import.meta.url).href;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const vertexShader = `
attribute vec3 position, normal;
attribute vec2 texcoord;
uniform float yaw,pitch,phase,activation,speech;
uniform int expression;
uniform vec2 projection;
varying vec3 surfaceNormal, localPoint, eyePoint;
varying vec2 uv;

float region(vec2 p,vec2 center,vec2 radius) {
  vec2 d=(p-center)/radius;
  return exp(-dot(d,d));
}

vec3 pose(vec3 p){
  vec2 xy=vec2(abs(p.x),p.y);
  float front=smoothstep(0.45,1.6,p.z);
  float side=sign(p.x);
  float mouth=region(xy,vec2(.46,.35),vec2(.38,.44));
  float brow=region(xy,vec2(.72,2.06),vec2(.53,.43));
  float cheek=region(xy,vec2(1.04,1.10),vec2(.47,.67));
  float chin=region(xy,vec2(0.,-.18),vec2(.99,.61));
  float jaw=(1.-smoothstep(.12,.68,p.y))*region(xy,vec2(0.,.02),vec2(1.12,1.09));
  vec3 d=vec3(0.);
  if(expression==0) {
    d.x=side*(.105*mouth+.048*cheek);
    d.y=.168*mouth+.085*cheek+.028*brow;
    d.z=.055*cheek-.055*mouth;
  } else if(expression==1) {
    d.x=-side*.069*brow;
    d.y=brow*(.19-.18*abs(p.x))-.12*mouth+.034*chin;
    d.z=.06*brow+.03*chin;
  } else {
    d.y=.158*brow-.105*jaw;
    d.x=-side*.10*mouth;
    d.z=.035*mouth;
  }
  p+=front*activation*d;
  p.y-=speech*front*(.205*jaw+.028*mouth);
  p.z+=speech*front*(-.06*jaw+.028*mouth);
  return p;
}

vec3 turn(vec3 p){
  float c=cos(yaw),s=sin(yaw);
  vec3 a=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
  c=cos(pitch);s=sin(pitch);
  return vec3(a.x,c*a.y-s*a.z,s*a.y+c*a.z);
}

void main(){
  vec3 deformed=pose(position);
  vec3 axis=abs(normal.y)<.90?vec3(0.,1.,0.):vec3(1.,0.,0.);
  vec3 t=normalize(cross(axis,normal)), b=cross(normal,t);
  vec3 n=normalize(cross(pose(position+t*.025)-deformed,pose(position+b*.025)-deformed));
  vec3 p=turn(deformed);
  localPoint=position;surfaceNormal=turn(n);uv=texcoord;eyePoint=p;
  gl_Position=vec4(p.x*projection.x,(p.y+.02)*projection.y,-p.z*.08,1.);
}`;

const fragmentShader = `
precision mediump float;
uniform sampler2D albedo, detail;
uniform int mode,linePass;
varying vec3 surfaceNormal,localPoint,eyePoint;
varying vec2 uv;
void main(){
  float surfaceMix=mode==1?1.:mode==2?smoothstep(-.15,.50,localPoint.x):0.;
  if(linePass==1){
    if(surfaceMix<.01) discard;
    gl_FragColor=vec4(.61,.84,.79,.52*surfaceMix);
    return;
  }
  vec3 n=normalize(surfaceNormal);
  vec3 rgb=texture2D(albedo,uv).rgb;
  vec3 fine=texture2D(detail,uv).rgb*2.-1.;
  n=normalize(n+vec3(fine.x,fine.y,0.)*.105);
  vec3 key=normalize(vec3(-.65,.88,1.06));
  vec3 fill=normalize(vec3(.78,.30,.90));
  float diffuse=max(dot(n,key),0.);
  float softFill=max(dot(n,fill),0.);
  float rim=pow(1.-max(n.z,0.),3.);
  float gloss=pow(max(dot(n,normalize(key+vec3(0.,0.,1.))),0.),29.);
  vec3 skin=rgb*(vec3(.43,.43,.46)+diffuse*vec3(.58,.54,.50)+softFill*vec3(.13,.16,.20));
  skin+=vec3(.089,.077,.067)*gloss+rim*vec3(.042,.051,.07);
  vec3 clay=vec3(.08,.18,.18)+vec3(.13,.20,.19)*diffuse+vec3(.04,.09,.09)*rim;
  gl_FragColor=vec4(mix(skin,clay,surfaceMix),1.);
}`;

function makeProgram(gl) {
  const program=gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertexShader],[gl.FRAGMENT_SHADER,fragmentShader]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

async function getScan() {
  const response=await fetch(asset('LeePerrySmith.glb'));
  if(!response.ok) throw Error('Scan unavailable.');
  const data=await response.arrayBuffer();
  const jsonLength=new DataView(data).getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,jsonLength)));
  const binaryStart=28+jsonLength;
  function attribute(id,kind,width){
    const accessor=json.accessors[id], view=json.bufferViews[accessor.bufferView];
    return new kind(data,binaryStart+(view.byteOffset||0)+(accessor.byteOffset||0),accessor.count*width);
  }
  const mesh=json.meshes[0].primitives[0];
  const faces=attribute(mesh.indices,Uint16Array,1);
  const edges=[],seen=new Set();
  for(let i=0;i<faces.length;i+=3){
    for(let j=0;j<3;j++){
      const a=faces[i+j],b=faces[i+(j+1)%3];
      const key=(Math.min(a,b)*65536)+Math.max(a,b);
      if(!seen.has(key)){edges.push(a,b);seen.add(key);}
    }
  }
  return {position:attribute(mesh.attributes.POSITION,Float32Array,3),normal:attribute(mesh.attributes.NORMAL,Float32Array,3),
    texcoord:attribute(mesh.attributes.TEXCOORD_0,Float32Array,2),faces,edges:new Uint16Array(edges)};
}

function loadImage(file) {
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(Error('Texture unavailable.'));
    img.src=asset(file);
  });
}

export function mountFace(container) {
  const canvas=document.createElement('canvas');
  canvas.tabIndex=0;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','Interactive 3D human head scan. Drag or use the arrow keys to rotate. Press Home to reset.');
  Object.assign(canvas.style,{width:'100%',height:'100%',display:'block',position:'absolute',inset:'0',touchAction:'pan-y',opacity:'0',cursor:'grab'});
  const poster=document.createElement('img');
  poster.alt='Portrait render of the scanned human head.';
  poster.src=asset('portrait.webp');
  Object.assign(poster.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',pointerEvents:'none'});
  container.append(poster,canvas);
  let disposed=false, renderer=null,frame=0, dragging=null;
  const state={mode:'skin',strength:0,phase:0,speech:0,expression:'smile',yaw:-12,pitch:-1};
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:false});
  const resources=[];
  function schedule(){
    if(!renderer||disposed||frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(disposed)return;
      renderer();
    });
  }
  const set=changes=>{
    if(!changes) return;
    if(['skin','mesh','hybrid'].includes(changes.mode))state.mode=changes.mode;
    if(['smile','concern','surprise'].includes(changes.expression))state.expression=changes.expression;
    for(const key of ['strength','phase','speech'])if(Number.isFinite(changes[key]))state[key]=clamp(changes[key],0,1);
    if(Number.isFinite(changes.yaw))state.yaw=clamp(changes.yaw,-85,85);
    if(Number.isFinite(changes.pitch))state.pitch=clamp(changes.pitch,-22,22);
    schedule();
  };
  function resetView(){set({yaw:-12,pitch:-1});}
  canvas.onpointerdown=e=>{
    if(e.button!==0||!renderer) return;
    dragging={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:state.yaw,pitch:state.pitch};
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
  };
  canvas.onpointermove=e=>{
    if(dragging&&e.pointerId===dragging.id) set({yaw:dragging.yaw+(e.clientX-dragging.x)*.35,pitch:dragging.pitch+(e.clientY-dragging.y)*.23});
  };
  canvas.onlostpointercapture=()=>{dragging=null;canvas.style.cursor='grab';};
  canvas.onpointerup=canvas.onpointercancel=e=>{if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);};
  canvas.onkeydown=e=>{
    if(e.key==='Home')resetView();
    else if(e.key==='ArrowLeft')set({yaw:state.yaw-7});
    else if(e.key==='ArrowRight')set({yaw:state.yaw+7});
    else if(e.key==='ArrowUp')set({pitch:state.pitch-5});
    else if(e.key==='ArrowDown')set({pitch:state.pitch+5});
    else return;
    e.preventDefault();
  };
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
  observer?.observe(container);
  window.addEventListener('resize',schedule);
  const inputs=Promise.all([getScan(),loadImage('Map-COL.jpg')]);
  let softwareCanvas=null, softwarePending=null;
  async function useSoftware(){
    const [scan,skin]=await inputs;
    const {createSoftwareRenderer}=await import('./software.js');
    if(disposed)return false;
    softwareCanvas=gl?document.createElement('canvas'):canvas;
    if(softwareCanvas!==canvas){
      softwareCanvas.setAttribute('aria-hidden','true');
      Object.assign(softwareCanvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
      container.insertBefore(softwareCanvas,canvas);
    }
    const draw=createSoftwareRenderer(softwareCanvas,scan,skin);
    renderer=()=>draw(state);
    renderer();
    poster.hidden=true;poster.style.display='none';
    canvas.style.opacity=softwareCanvas===canvas?'1':'0';
    container.dataset.faceReady='true';container.dataset.faceRenderer='software';
    return true;
  }
  function software(){
    if(!softwarePending)softwarePending=useSoftware().catch(()=>false);
    return softwarePending;
  }
  const ready=(async()=>{
    if(!gl)return software();
    const [[scan,skin],normalMap]=await Promise.all([inputs,loadImage('Infinite-Level_02_Tangent_SmoothUV.jpg')]);
    if(disposed)return false;
    const prog=makeProgram(gl);
    resources.push(()=>gl.deleteProgram(prog));
    gl.useProgram(prog);
    const u={};
    for(const name of ['yaw','pitch','phase','activation','speech','expression','projection','mode','linePass','albedo','detail'])u[name]=gl.getUniformLocation(prog,name);
    for(const [key,width] of [['position',3],['normal',3],['texcoord',2]]){
      const buf=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,scan[key],gl.STATIC_DRAW);
      const attr=gl.getAttribLocation(prog,key);
      gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,width,gl.FLOAT,false,0,0);
      resources.push(()=>gl.deleteBuffer(buf));
    }
    function indexBuffer(values){
      const b=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,values,gl.STATIC_DRAW);
      resources.push(()=>gl.deleteBuffer(b));
      return b;
    }
    const faces=indexBuffer(scan.faces), edges=indexBuffer(scan.edges);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    for(const [i,img,name] of [[0,skin,'albedo'],[1,normalMap,'detail']]){
      const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.uniform1i(u[name],i);resources.push(()=>gl.deleteTexture(tex));
    }
    gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    renderer=()=>{
      const ratio=Math.min(window.devicePixelRatio||1,1.75);
      const w=Math.max(1,Math.round(container.clientWidth*ratio)),h=Math.max(1,Math.round(container.clientHeight*ratio));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const zoom=Math.min(2/8.75,(w/h)*2/8.75);
      gl.uniform2f(u.projection,zoom*h/w,zoom);
      const accent=Math.sin(Math.PI*state.phase);
      gl.uniform1f(u.yaw,(state.yaw+accent*.7)*Math.PI/180);
      gl.uniform1f(u.pitch,(state.pitch+accent*state.strength*2.1)*Math.PI/180);
      gl.uniform1f(u.phase,state.phase);gl.uniform1f(u.activation,state.strength);gl.uniform1f(u.speech,state.speech);
      gl.uniform1i(u.expression,['smile','concern','surprise'].indexOf(state.expression));
      gl.uniform1i(u.mode,['skin','mesh','hybrid'].indexOf(state.mode));
      gl.uniform1i(u.linePass,0);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces);gl.drawElements(gl.TRIANGLES,scan.faces.length,gl.UNSIGNED_SHORT,0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if(state.mode!=='skin'){
        gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(u.linePass,1);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,edges);gl.drawElements(gl.LINES,scan.edges.length,gl.UNSIGNED_SHORT,0);gl.disable(gl.BLEND);
      }
    };
    renderer();poster.hidden=true;poster.style.display='none';canvas.style.opacity='1';container.dataset.faceReady='true';container.dataset.faceRenderer='webgl';
    return true;
  })().catch(software).then(ok=>{if(!ok&&!disposed){canvas.hidden=true;canvas.style.display='none';container.dataset.faceReady='false';}return ok;});
  canvas.addEventListener('webglcontextlost',()=>{if(disposed)return;renderer=null;canvas.style.opacity='0';poster.hidden=false;poster.style.display='block';container.dataset.faceReady='false';software();});
  function destroy(){
    disposed=true;if(frame)cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule);
    resources.forEach(release=>release());poster.remove();softwareCanvas?.remove();canvas.remove();
  }
  return {set,resetView,destroy,ready};
}
