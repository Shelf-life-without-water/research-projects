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
const originals=[{"src": "/samp/figures/tab1.png?v=2ffb6d8d9e", "ref": "https://www.yuliangresearch.com/papers/samp.pdf#page=5"}, {"src": "/samp/figures/tab2.png?v=dbe2588340", "ref": "https://www.yuliangresearch.com/papers/samp.pdf#page=6"}, {"src": "/samp/figures/tab3.png?v=f2500f4fb1", "ref": "https://www.yuliangresearch.com/papers/samp.pdf#page=7"}];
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
 if(!music){const line=$('.beam');line.style.left=(sound.progress*100)+'%';line.hidden=!t;$('.scan').hidden=!t;$('.scan').style.left=(6+sound.progress*81)+'%'}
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
 base.src="/samp/speech-mask.png";
 nt.oninput=nf.oninput=draw;
 $('#newMask').onclick=()=>{seed+=317;draw()};
 $('#resetMask').onclick=()=>{seed=2026;nt.value=25;nf.value=4;draw()};
 new ResizeObserver(draw).observe($('.matrix'));draw();
}else{
 const files=[];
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
   if(!buffers)buffers=await Promise.all(files.map(raw=>context.decodeAudioData(Uint8Array.from(atob(raw),x=>x.charCodeAt(0)).buffer)));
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
