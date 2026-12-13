(()=>{
 const chart=document.querySelector('.turn-graph'),control=chart.querySelector('input');
 const guide=chart.querySelector('.cursor'),line=guide.querySelector('path');
 const dots=[...guide.querySelectorAll('circle')];
 const paths=[...chart.querySelectorAll('.curve')];
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 const points=paths.map(p=>{
  const total=p.getTotalLength(),ys=[];
  for(let i=0;i<=800;i++){
   const pt=p.getPointAtLength(total*i/800);ys.push(pt)
  }
  return ys
 });
 const idx=(ar,x)=>{
  let left=0,right=ar.length-1;
  while(right-left>1){const mid=(left+right)>>1;if(ar[mid].x<=x)left=mid;else right=mid}
  const a=ar[left],b=ar[right];return a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x)
 };
 let animation=0;
 function display(t){
   const x=4+592*t;
   guide.setAttribute('transform','translate('+x+',0)');
   line.style.opacity=Math.abs(t-.6)<.006?'0':'.52';
   for(let i=0;i<2;i++){
    dots[i].setAttribute('cy',idx(points[i],x));
   }
   control.value=Math.round(1000*t);
   control.setAttribute('aria-valuetext',t<.6?'Before the reply':t>.6?'During the reply':'Start of the reply');
   guide.classList.add('set')
 }
 function choose(t){cancelAnimationFrame(animation);display(Math.max(0,Math.min(1,t)))}
 function center(){choose(.6)}
 function intro(){
  const origin=performance.now();
  function frame(now){
   const fraction=Math.min(1,(now-origin)/1900);
   display(.24+.36*(1-Math.pow(1-fraction,1.7)));
   if(fraction<1)animation=requestAnimationFrame(frame)
  }
  if(reduced.matches)center();else animation=requestAnimationFrame(frame)
 }
 control.addEventListener('input',()=>choose(Number(control.value)/1000));
 control.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||e.buttons||document.activeElement===control)return;
  const r=control.getBoundingClientRect();choose((e.clientX-r.left)/r.width)
 });
 control.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&document.activeElement!==control)center()});
 control.addEventListener('blur',center);
 control.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();center();control.blur()}});
 reduced.addEventListener('change',center);intro()
})();
