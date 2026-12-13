const sound={layers:[true,true,true,true],progress:0,running:false};
(()=>{
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const modal=$('#viewerDialog'),detail=$('.dbody'),zoom=$('#zoomToggle'),image=detail.querySelector('img');
function zoomTo(on){
 detail.classList.toggle('zoom',on);zoom.setAttribute('aria-label',on?'Fit image':'Zoom in');zoom.setAttribute('aria-pressed',String(on));zoom.querySelector('svg').innerHTML=on?'<path d="M5 12h14"/>':'<path d="M5 12h14M12 5v14"/>';
 detail.scrollTop=0;detail.scrollLeft=0
}
function openFigure(src,label,ref){
 image.src=src;image.alt=label;
 $('#diagramTitle').textContent=label;$('#originalLink').href=ref;zoomTo(false);modal.showModal()
}
for(const b of all('.figure-open'))b.onclick=()=>openFigure(b.querySelector('img').src,b.dataset.title,b.nextElementSibling.querySelector('a').href);
const originals=[{"src": "/stemmatching/figures/tab1.png?v=53d12b21d7", "ref": "https://www.yuliangresearch.com/papers/stemmatching.pdf#page=6"}, {"src": "/stemmatching/figures/tab2.png?v=0edd417562", "ref": "https://www.yuliangresearch.com/papers/stemmatching.pdf#page=7"}, {"src": "/stemmatching/figures/tab3.png?v=d5072bd7b7", "ref": "https://www.yuliangresearch.com/papers/stemmatching.pdf#page=7"}];
all('button[data-table]').forEach(b=>{const i=Number(b.dataset.table)-1;b.onclick=()=>openFigure(originals[i].src,'Table '+(i+1)+' · '+b.parentNode.querySelector('h3').textContent,originals[i].ref)});
modal.onclick=e=>{if(e.target===modal)modal.close()};
$('#closeDialog').onclick=()=>modal.close();
image.onclick=zoom.onclick=()=>zoomTo(!detail.classList.contains('zoom'));
const tabs=all('.tabset button'),panels=all('.tab-panel');
tabs.forEach((b,k)=>{b.onclick=()=>{tabs.forEach((x,i)=>{x.setAttribute('aria-pressed',String(k===i));panels[i].hidden=k!==i})}});
function fill(ctrl){ctrl.style.setProperty('--fill',(ctrl.value-ctrl.min)/(ctrl.max-ctrl.min)*100+'%')}
const music=document.body.classList.contains('stems'),playerButtons=all('.play'),errorBox=$('#soundStatus'),rangeInputs=all('.progress'),clocks=all('.timeclock');
const duration=music?10:4.755;
let handle=0;
function updatePlay(){
 for(const node of playerButtons){
   node.classList.toggle('playing',sound.running);
   node.setAttribute('aria-label',(sound.running?'Pause':'Play')+(music?' example loop':' speech recording'))
 }
 document.dispatchEvent(new Event('soundupdate'))
}
function move(t){
 sound.progress=t/duration;
 const label=music?'0:'+String(Math.floor(t)).padStart(2,'0')+' / 0:10':t.toFixed(2)+' / 4.76 s';
 for(const n of clocks)n.textContent=label;
 for(const n of rangeInputs){n.value=t;fill(n);n.setAttribute('aria-valuetext',t.toFixed(2)+' seconds')}
 if(!music){$('.scan').hidden=!t;$('.scan').style.left=(6+sound.progress*81)+'%'}
 if(!sound.running)document.dispatchEvent(new Event('soundupdate'))
}
if(!music){
 const audio=$('#speech');
 function paint(){cancelAnimationFrame(handle);move(audio.currentTime);if(!audio.paused)handle=requestAnimationFrame(paint)}
 playerButtons[0].onclick=async()=>{errorBox.textContent='';try{if(audio.paused)await audio.play();else audio.pause()}catch{errorBox.textContent='Open the page in a browser to play the recording.'}};
 audio.onplay=audio.onpause=()=>{sound.running=!audio.paused;paint();updatePlay()};
 audio.onended=()=>{audio.currentTime=0;move(0);updatePlay()};
 for(const bar of rangeInputs)bar.oninput=()=>{audio.currentTime=Number(bar.value);paint()};
 const nt=$('#timeCount'),nf=$('#freqCount'),base=new Image();let seed=2026,energy=[];
 function order(n,s){const ar=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){s=(Math.imul(1664525,s)+1013904223)>>>0;const j=Math.floor(s/4294967296*(i+1));[ar[i],ar[j]]=[ar[j],ar[i]]}return ar}
 function draw(){
  const t=+nt.value,f=+nf.value;
  const xset=new Set(order(64,seed).slice(0,t)),yset=new Set(order(8,seed+1957).slice(0,f));
  $('#nt').textContent=t+' / 64';$('#nf').textContent=f+' / 8';
  fill(nt);fill(nf);
  const counts=[t*f,(64-t)*f,t*(8-f),(64-t)*(8-f)];
  all('.legend strong').forEach((b,i)=>b.textContent=counts[i]);
  const cols=['#7b5ac9','#e3952b','#2488bd','#e8ecf3'];
  for(const [k,c] of all('.masks canvas,.matrix canvas').entries()){
   const w=c.clientWidth,h=c.clientHeight,scale=Math.min(3,window.devicePixelRatio*1.3);
   c.width=Math.round(w*scale);c.height=Math.round(h*scale);
   const g=c.getContext('2d');g.setTransform(scale,0,0,scale,0,0);
   const dx=w/64,dy=h/8,gap=Math.min(2,dx*.14);
   for(let y=0;y<8;y++)for(let x=0;x<64;x++){
    const tOn=xset.has(x),fOn=yset.has(7-y);
    const visible=k===0?tOn:fOn;
    g.fillStyle=k===2?cols[(tOn?0:1)+(fOn?0:2)]:!visible?'#eef1f7':k===0?cols[2]:cols[1];
    g.globalAlpha=k===2||!visible?1:.32+.68*((energy[y*64+x]??160)/255);
    g.fillRect(dx*x,dy*y,dx-gap,dy-gap)
   }
  }
 }
 base.onload=()=>{const c=document.createElement('canvas');c.width=64;c.height=8;const g=c.getContext('2d');g.drawImage(base,0,0);const data=g.getImageData(0,0,64,8).data;energy=Array.from({length:512},(_,i)=>data[i*4]);draw()};
 base.src="";
 nt.oninput=nf.oninput=draw;
 $('#newMask').onclick=()=>{seed+=317;draw()};
 $('#resetMask').onclick=()=>{seed=2026;nt.value=25;nf.value=4;draw()};
 new ResizeObserver(draw).observe($('.matrix'));draw();
}else{
 const files=["drums","bass","guitar","keys"].map(n=>"/stemmatching/assets/"+n+".mp3");
 let context,buffers,gains,nodes=[],offset=0,origin=0,master;
 const muted=[false,false,false,false],solo=[false,false,false,false];
 function pos(){return sound.running?Math.max(0,context.currentTime-origin)%duration:offset}
 function sync(){
  all('.tr-row').forEach((row,i)=>{
   const on=!muted[i]&&(!solo.includes(true)||solo[i]);
   sound.layers[i]=on;row.classList.toggle('off',!on);
   row.querySelector('.mute').setAttribute('aria-pressed',String(muted[i]));row.querySelector('.solo').setAttribute('aria-pressed',String(solo[i]));
   if(gains)gains[i].gain.setTargetAtTime(on?1:0,context.currentTime,.008)
  });document.dispatchEvent(new Event('soundupdate'))
 }
 all('.tr-row').forEach((row,i)=>{
  row.querySelector('.mute').onclick=()=>{muted[i]=!muted[i];if(muted[i])solo[i]=false;sync()};
  row.querySelector('.solo').onclick=()=>{solo[i]=!solo[i];if(solo[i])muted[i]=false;sync()}
 });
 $('#resetMix').onclick=()=>{solo.fill(false);muted.fill(false);sync()};
 function stop(){for(const node of nodes){node.stop();node.disconnect()}nodes=[]}
 function start(t){
  stop();const then=context.currentTime+.024;origin=then-t;
  nodes=buffers.map((buffer,i)=>{const s=context.createBufferSource();s.buffer=buffer;s.loop=true;s.loopEnd=Math.min(duration,buffer.duration);s.connect(gains[i]);s.start(then,t%s.loopEnd);return s})
 }
 function reflect(){cancelAnimationFrame(handle);move(pos());if(sound.running)handle=requestAnimationFrame(reflect)}
 async function toggle(){
  errorBox.textContent='';
  if(sound.running){offset=pos();sound.running=false;stop();reflect();updatePlay();return}
  playerButtons.forEach(b=>b.disabled=true);
  try{
   if(!context){
    context=new (window.AudioContext||window.webkitAudioContext)();master=context.createGain();master.gain.value=.65;master.connect(context.destination);
    gains=files.map((_,i)=>{const g=context.createGain();g.gain.value=sound.layers[i]?1:0;g.connect(master);return g})
   }
   await context.resume();
   if(!buffers)buffers=await Promise.all(files.map(async url=>{const r=await fetch(url);if(!r.ok)throw Error('Track unavailable');return context.decodeAudioData(await r.arrayBuffer())}));
   start(offset);sound.running=true
  }catch{errorBox.textContent='Open the page in a browser with Web Audio support to play the mix.'}
  finally{playerButtons.forEach(b=>b.disabled=false);reflect();updatePlay()}
 }
 for(const b of playerButtons)b.onclick=toggle;
 for(const bar of rangeInputs)bar.oninput=()=>{offset=Number(bar.value)%duration;if(sound.running)start(offset);reflect()};
 sync()
}
move(0);
})();
(()=>{
 const opt=[...document.querySelectorAll('[data-inst]')],summary=document.querySelector('.task-numbers');
 if(opt.length){
  const rows=[...document.querySelectorAll('table[aria-describedby="stem-key"] tbody tr')].slice(0,14);
  const select=b=>b.getAttribute('aria-pressed')==='true';
  function task(){
   const inputs=opt.filter(select).map(b=>b.dataset.inst).join('');
   const outputs=opt.filter(b=>!select(b)).map(b=>b.textContent.toLowerCase());
   const row=rows.find(a=>a.cells[0].textContent===inputs);
   for(const b of opt)b.disabled=inputs.length===1&&select(b)||inputs.length===3&&!select(b);
   for(const a of rows)a.classList.toggle('picked',a===row);
   const listed=outputs.length===3?outputs[0]+', '+outputs[1]+' and '+outputs[2]:outputs.join(' and ');
   document.getElementById('taskTarget').textContent='Generate '+listed;
   summary.replaceChildren();
   for(const [j,label] of [[5,'StemMatching'],[4,'SyncTrack']]){
    const el=document.createElement('div'),value=document.createElement('b'),method=document.createElement('span');value.textContent=row.cells[j].textContent;method.textContent=label;el.append(value,method);summary.append(el)
   }
  }
  for(const b of opt)b.onclick=()=>{b.setAttribute('aria-pressed',String(!select(b)));task()};
  task();
 }
 for(const scroller of document.querySelectorAll('.table-scroll')){
  const prompt=document.createElement('div');prompt.className='sidehint';prompt.textContent='Scroll horizontally to compare all columns  ↔';prompt.hidden=true;
  scroller.before(prompt);
  const adjust=()=>prompt.hidden=scroller.clientWidth===0||scroller.scrollWidth<=scroller.clientWidth+1;
  new ResizeObserver(adjust).observe(scroller);adjust()
 }
})();
(()=>{
const canvas=document.getElementById('art'),ink=canvas.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let enabled=true, inView=true, busy=false, last=0, pointer=-1, tilt=0;
const pi=Math.PI,r=pi*2,clamp=x=>Math.max(0,Math.min(x,1));
const mix=(a,b,t)=>a+(b-a)*t;
const mono='12px "DM Mono",monospace';
let scale=1;
function size(){
 const width=Math.round(canvas.getBoundingClientRect().width*Math.min(2.4,devicePixelRatio*1.4));
 if(width>0){canvas.width=width;canvas.height=Math.round(width*425/660);scale=width/660;cycle()}
}
const isMusic=document.body.classList.contains('stems');
const paper=document.createElement('canvas');paper.width=1584;paper.height=1020;
const ctx=paper.getContext('2d');
const mel=[];
const pt=(u,d,z)=>[38+437*u+145*d,323+66*u-155*d-z*(159+7*d)];
function terrain(){
 ctx.setTransform(2.4,0,0,2.4,0,0);ctx.clearRect(0,0,660,425);
 const levels=mel.length,nt=mel[0].length;
 ctx.save();
 ctx.lineWidth=.72;ctx.strokeStyle='#c9d3eb';
 for(let k=0;k<=8;k++){
  ctx.beginPath();ctx.moveTo(...pt(k/8,-.06,0));ctx.lineTo(...pt(k/8,1.07,0));ctx.stroke()
 }
 for(let k=0;k<=6;k++){
  ctx.beginPath();ctx.moveTo(...pt(-.02,k/6,0));ctx.lineTo(...pt(1.025,k/6,0));ctx.stroke()
 }
 ctx.restore();
 const gradient=ctx.createLinearGradient(56,0,612,0);
 ['#246ad6','#1457fd','#0b31bb','#5339f6','#8345ef','#12aabf'].forEach((color,i)=>gradient.addColorStop(i/5,color));
 ctx.lineJoin='round';
 for(let f=levels-1;f>=0;f--){
  const d=f/(levels-1);
  const shade=ctx.createLinearGradient(0,135-134*d,0,389-145*d);
  shade.addColorStop(0,d<.5?'rgba(28,67,246,.76)':'rgba(79,42,209,.61)');
  shade.addColorStop(.62,d<.35?'rgba(63,149,247,.22)':'rgba(141,135,255,.25)');
  shade.addColorStop(1,'rgba(222,244,255,.72)');
  const path=new Path2D();
  for(let i=0;i<nt;i++){
    const u=i/(nt-1),z=mel[f][i]/255;
    const [x,y]=pt(u,d,z);
    if(i===0)path.moveTo(x,y);else path.lineTo(x,y)
  }
  const fill=new Path2D(path);
  fill.lineTo(...pt(1,d,0));fill.lineTo(...pt(0,d,0));fill.closePath();
  ctx.globalAlpha=.89;ctx.fillStyle='#fff';ctx.fill(fill);ctx.globalAlpha=.81;ctx.fillStyle=shade;ctx.fill(fill);
  ctx.strokeStyle=gradient;ctx.globalAlpha=.64+.26*(1-d);
  ctx.lineWidth=d>.8?.88:1.15;
  ctx.stroke(path);
  if(f%5===0){ctx.strokeStyle='#ffffffbd';ctx.globalAlpha=1;ctx.lineWidth=.42;ctx.save();ctx.translate(0,1.4);ctx.stroke(path);ctx.restore()}
 }
 ctx.globalAlpha=1;ctx.font=mono;ctx.fillStyle='#59667e';ctx.textAlign='center';
 for(let i=0;i<=4;i++){
  const t=i*.25, [x,y]=pt(t,-.042,0);
  ctx.beginPath();ctx.strokeStyle='#4e5a76';ctx.lineWidth=.9;ctx.moveTo(x,y);ctx.lineTo(x-3,y+4);ctx.stroke();ctx.fillText((4.755*t+1e-8).toFixed(2)+'s',x-4,y+18);
 }
 ctx.save();ctx.translate(593,152);ctx.rotate(-.82);ctx.fillText('MEL FREQUENCY',0,0);ctx.restore();
}
function slice(u,active){
 const g=ink;g.save();
 const x=clamp(u), t=Math.round(x*(mel[0].length-1));
 const bottom=pt(x,0,0), far=pt(x,1,0);
 const v=g.createLinearGradient(bottom[0],bottom[1],far[0],far[1]-105);
 v.addColorStop(0,'rgba(70,192,255,.31)');v.addColorStop(1,'rgba(156,201,255,.03)');
 g.beginPath();g.moveTo(...bottom);g.lineTo(...far);g.lineTo(far[0],far[1]-123);g.lineTo(bottom[0],bottom[1]-123);g.closePath();g.fillStyle=v;g.fill();
 g.beginPath();g.moveTo(bottom[0],bottom[1]-123);g.lineTo(far[0],far[1]-123);g.lineTo(...far);
 g.setLineDash([3,4]);g.lineWidth=1;g.strokeStyle='#3d70e773';g.stroke();g.setLineDash([]);
 g.beginPath();
 for(let f=mel.length-1;f>=0;f--){const xy=pt(x,f/(mel.length-1),mel[f][t]/255);if(f===mel.length-1)g.moveTo(...xy);else g.lineTo(...xy)}
 g.lineWidth=3;g.strokeStyle='#ffffffe0';g.stroke();g.lineWidth=1.5;g.strokeStyle='#00a3cf';g.stroke();
 g.beginPath();g.arc(bottom[0],bottom[1],5,0,r);g.fillStyle='#0c34bc';g.fill();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();
 if(active){
 const bx=far[0],by=Math.max(19,far[1]-137);
 g.fillStyle='#152142';g.beginPath();g.roundRect(bx-32,by-14,64,25,12);g.fill();g.fillStyle='white';g.textAlign='center';g.font=mono;g.fillText((x*4.755).toFixed(2)+' s',bx,by+3)
 }
 g.restore()
}
function record(rgb,k){
 const disc=document.createElement('canvas');disc.width=disc.height=1100;
 const c=disc.getContext('2d');c.translate(550,550);c.scale(540,540);
 const color=(level,a=1)=>'rgba('+rgb.map(x=>Math.round(level<0?x*(1+level):x+(255-x)*level)).join(',')+','+a+')';
 function circle(radius){c.beginPath();c.arc(0,0,radius,0,r)}
 const lacquer=c.createConicGradient(.73+k*.52,0,0);
 const stops=[[0,-.25],[.07,-.08],[.13,.43],[.141,.23],[.153,.58],[.19,.10],[.23,-.03],[.296,-.36],[.34,-.22],[.428,.17],[.449,.34],[.47,.16],[.519,-.31],[.574,-.15],[.638,.39],[.653,.60],[.699,.07],[.742,-.07],[.792,-.37],[.84,-.24],[.91,.13],[.949,.43],[1,-.25]];
 for(const [p,l] of stops)lacquer.addColorStop(p,color(l));
 c.fillStyle=lacquer;circle(.994);c.fill();
 c.lineWidth=.007;c.strokeStyle=color(-.42);c.stroke();
 for(let i=0;i<159;i++){
  const rad=.325+i*.00407;
  c.strokeStyle=(i%32===2)?color(-.28,.7):i%2?'#ffffff68':'#10112745';c.lineWidth=i%32===2?.007:.0018;circle(rad);c.stroke()
 }
 for(const a of [.945,.957,.975,.983,.325,.285]){circle(a);c.strokeStyle='#ffffffa6';c.lineWidth=.0028;c.stroke()}
 circle(.29);c.fillStyle='#111423';c.fill();
 circle(.267);c.lineWidth=.003;c.strokeStyle=color(.58);c.stroke();
 circle(.066);c.fillStyle=color(.18);c.fill();
 circle(.02);c.fillStyle='#f2efff';c.fill();
 c.scale(.001,.001);c.textAlign='center';c.fillStyle='#fff';c.font='600 46px "DM Sans", sans-serif';c.fillText('0'+(k+1),0,-118);
 c.font='34px "DM Mono",monospace';c.fillText('STEM '+(k+1),0,157);
 return disc;
}
let discs=[],angle=0;
function vinyls(t){
 const g=ink;
 let px=298+tilt*7;
 g.save();g.translate(309,377);g.rotate(-.128);g.scale(1,.165);
 const halo=g.createRadialGradient(0,0,2,0,0,218);halo.addColorStop(0,'rgba(53,36,116,.27)');halo.addColorStop(.54,'rgba(77,51,147,.12)');halo.addColorStop(1,'rgba(126,92,178,0)');g.fillStyle=halo;g.fillRect(-220,-220,440,440);g.restore();
 const a=sound;
 const pal=['#5842d8','#dc4596','#e96a19','#0c95ad'];
 for(let i=3;i>=0;i--){
  const live=a.layers[i],sel=pointer===i;
  let cy=104+i*73+Math.sin(t*.0008+i*.8)*3, cx=px-17*i;
  if(pointer>=0&&!reduced.matches)cy+=(i-pointer)*4.5;
  let rad=201+(sel?7:0);
  g.save();g.translate(cx,cy);g.rotate(-.14+.011*tilt);g.scale(1,.374);g.globalAlpha=live?.98:.2;
  g.fillStyle=['#281f74','#922b63','#bc5415','#075a78'][i];g.beginPath();g.arc(0,10,rad*.993,0,r);g.fill();
  g.rotate(angle*(.93+.08*i)+i*.14);g.drawImage(discs[i],-rad*1.0185,-rad*1.0185,rad*2.037,rad*2.037);
  g.restore();
  g.save();g.globalAlpha=live?1:.42;
  const sx=cx+rad*.917,sy=cy+1,y=cy+24;
  g.strokeStyle=pal[i];g.fillStyle=pal[i];g.lineWidth=1.1;g.beginPath();g.moveTo(sx,sy);g.lineTo(501,sy);g.lineTo(523,y);g.lineTo(545,y);g.stroke();g.beginPath();g.arc(sx,sy,3.5,0,r);g.fill();g.strokeStyle='#fff';g.stroke();
  g.fillStyle=sel?pal[i]:'#222636';g.font='500 18px "DM Sans",sans-serif';g.textAlign='left';g.fillText(['Drums','Bass','Guitar','Piano'][i],554,y+6);g.restore();
 }
}
function paint(now){
 busy=false;
 if(!inView||document.hidden||!enabled)return;
 if(now-last<33&&!reduced.matches){cycle();return}
 const delta=Math.min(90,now-last);last=now;
 ink.setTransform(scale,0,0,scale,0,0);ink.clearRect(0,0,660,425);
 const time=reduced.matches?0:now;
 if(isMusic){
  if(!reduced.matches)angle+=delta*(sound.running?.00083:.000095);
  vinyls(time)
 }else{
  ink.drawImage(paper,0,0,660,425);
  let pos=sound.running||sound.progress>0?sound.progress:pointer>=0?pointer:.48+.32*Math.sin(time*.00039);
  slice(pos,sound.running||pointer>=0)
 }
 if(!reduced.matches||sound.running)cycle()
}
function cycle(){if(!busy&&inView){busy=true;requestAnimationFrame(paint)}}
if(isMusic){discs=[[97,70,230],[217,61,139],[247,124,29],[0,161,184]].map(record)}
else terrain();
canvas.addEventListener('pointermove',e=>{
 const p=canvas.getBoundingClientRect(),x=(e.clientX-p.left)/p.width*660,y=(e.clientY-p.top)/p.height*425;
 pointer=isMusic?Math.max(0,Math.min(3,Math.round((y-105+(x-280)*.095)/73))):clamp((x-110)/437);
 tilt=(x-330)/330;cycle()
});
canvas.addEventListener('pointerleave',()=>{pointer=-1;tilt=0;cycle()});
new IntersectionObserver(([e])=>{inView=e.isIntersecting;cycle()}).observe(canvas);
new ResizeObserver(size).observe(canvas);
document.addEventListener('visibilitychange',cycle);
document.addEventListener('soundupdate',cycle);
reduced.addEventListener('change',cycle);
document.fonts.ready.then(()=>{if(isMusic)discs=[[97,70,230],[217,61,139],[247,124,29],[0,161,184]].map(record);else terrain();size()});
size()
})();
