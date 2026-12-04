'use strict';
const byId = id => document.getElementById(id);
const timeInput = byId('time-count'), freqInput = byId('freq-count');
const T = 64, F = 8;
let seed = 2026;
let spectrum = null;
function permutation(length, seedValue) {
  const values = Array.from({length}, (_,i) => i);
  let state = seedValue >>> 0;
  for (let i = values.length - 1; i > 0; i--) {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    const j = Math.floor((state / 4294967296)*(i+1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function fillRange(control) {
  const fraction = (Number(control.value)-Number(control.min))/(Number(control.max)-Number(control.min));
  control.style.setProperty('--fill', (100*fraction).toFixed(2)+'%');
}
function drawGrid(canvas, view, times, bands) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const pix = Math.min(window.devicePixelRatio || 1,2.5);
  const cw = Math.round(width*pix), ch = Math.round(height*pix);
  if (canvas.width!==cw || canvas.height!==ch) {canvas.width=cw;canvas.height=ch;}
  const ctx = canvas.getContext('2d');
  ctx.setTransform(pix,0,0,pix,0,0);
  ctx.fillStyle='#0b1521';ctx.fillRect(0,0,width,height);
  const gap = width < 360 ? .48 : 1.0, dx=width/T, dy=height/F;
  for (let f=0;f<F;f++) for(let t=0;t<T;t++) {
    const vT=times.has(t), vF=bands.has(f);
    const energy=spectrum?spectrum[(F-1-f)*T+t]/255:.55;
    let rgb;
    if(view==='map') {
      rgb = vT&&vF ? [179,163,243] : vT ? [100,209,194] : vF ? [234,165,105] : [38,55,71];
    } else {
      const visible = view==='temporal' ? vT : vF;
      const ink = view==='temporal' ? [106,214,197] : [244,175,113];
      rgb = visible ? ink.map(x=>Math.round(x*(.34+.66*energy))) : [29,43,57];
    }
    ctx.fillStyle='rgb('+rgb.join(',')+')';
    ctx.fillRect(t*dx+.2,(F-1-f)*dy+.2,Math.max(.6,dx-gap),Math.max(.8,dy-gap));
  }
}
function draw() {
  const nt = Number(timeInput.value), nf = Number(freqInput.value);
  const times = new Set(permutation(T,seed).slice(0,nt));
  const bands = new Set(permutation(F,seed+1957).slice(0,nf));
  byId('time-value').textContent=nt+' / 64';
  byId('freq-value').textContent=nf+' / 8';
  timeInput.setAttribute('aria-valuetext',nt+' of 64 time positions');
  freqInput.setAttribute('aria-valuetext',nf+' of 8 bands');
  fillRange(timeInput);fillRange(freqInput);
  const quantities = {shared:nt*nf, predtime:(T-nt)*nf, predfreq:nt*(F-nf), hidden:(T-nt)*(F-nf)};
  for(const [key,value] of Object.entries(quantities)) byId(key).textContent=String(value);
  ['temporal','frequency','map'].forEach(id=>drawGrid(byId(id),id,times,bands));
}
const thumb = new Image();
thumb.addEventListener('load',()=> {
  const canvas=document.createElement('canvas');canvas.width=T;canvas.height=F;
  const ctx=canvas.getContext('2d');ctx.drawImage(thumb,0,0,T,F);
  const rgba=ctx.getImageData(0,0,T,F).data;
  spectrum=Array.from({length:T*F},(_,i)=>rgba[i*4]);
  draw();
});thumb.src='./speech-mask.png';
timeInput.addEventListener('input',draw);freqInput.addEventListener('input',draw);
byId('resample').addEventListener('click',()=>{seed+=317;draw();});
byId('restore').addEventListener('click',()=>{seed=2026;timeInput.value=25;freqInput.value=4;draw();});
if ('ResizeObserver' in window) new ResizeObserver(draw).observe(byId('map')); else window.addEventListener('resize',draw);
draw();
const resultModes = {
  frozen:{
    description:'A linear classifier reads features from the frozen encoder.',
    note:'Scores in percent. Source: Table 2 of the paper.',
    rows:[['AudioSet-20K','mAP','29.40','32.21'],['AudioSet-2M','mAP','38.33','39.32'],['ESC-50','Accuracy','93.00','94.85']]
  },
  tuned:{
    description:'The full encoder is fine-tuned separately for each task.',
    note:'Scores in percent. Both AudioSet-2M models were evaluated on the same 18,886 clips. Source: Table 1 of the paper.',
    rows:[['AudioSet-20K','mAP','42.5','43.2'],['AudioSet-2M','mAP','49.1','50.1'],['ESC-50','Accuracy','97.5','98.1'],['Speech Commands V2','Accuracy','98.4','98.4'],['Speech Commands V1','Accuracy','99.0','99.1']]
  }
};
function results(mode) {
  for(const id of Object.keys(resultModes)) byId(id).setAttribute('aria-pressed',String(id===mode));
  const active=resultModes[mode];
  byId('protocol').textContent=active.description;
  byId('table-note').textContent=active.note;
  const rows=active.rows.map(data=>{
    const row=document.createElement('tr');
    data.forEach((value,i)=>{const cell=document.createElement(i===0?'th':'td');if(!i) cell.scope='row';cell.textContent=value;row.append(cell);});
    return row;
  });byId('scores').replaceChildren(...rows);
}
for(const id of Object.keys(resultModes)) byId(id).addEventListener('click',()=>results(id));
const audio=byId('sound'),play=byId('play'),seek=byId('seek'),scan=document.querySelector('.scan');
let frame=0;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function reflect() {
  const current=audio.currentTime||0,duration=Number.isFinite(audio.duration)?audio.duration:Number(seek.max);

  seek.value=current;fillRange(seek);
  seek.setAttribute('aria-valuetext',current.toFixed(2)+' seconds');
  byId('clock').textContent=current.toFixed(2)+' / '+duration.toFixed(2)+' s';
  scan.hidden=audio.paused||reduced;scan.style.left=(6+current/duration*81)+'%';
  if(!audio.paused&&!audio.ended&&!reduced) frame=requestAnimationFrame(reflect);
}
function playing() {
  const on=!audio.paused&&!audio.ended;
  play.classList.toggle('is-playing',on);
  play.setAttribute('aria-label',on?'Pause the audio example':'Play the speech recording');
  play.title=play.getAttribute('aria-label');
  cancelAnimationFrame(frame);reflect();
}
play.addEventListener('click',async()=>{
  if(!audio.paused){audio.pause();return;}
  if(audio.ended||audio.currentTime>=Number(seek.max))audio.currentTime=0;
  try {await audio.play();} catch {byId('clock').textContent='Audio unavailable';}
});
audio.addEventListener('loadedmetadata',()=>{if(Number.isFinite(audio.duration))seek.max=audio.duration;});
['playing','pause','ended','loadedmetadata'].forEach(event=>audio.addEventListener(event,playing));
audio.addEventListener('timeupdate',()=>{if(reduced||audio.paused)reflect();});
seek.addEventListener('input',()=>{audio.currentTime=Number(seek.value);cancelAnimationFrame(frame);reflect();});
