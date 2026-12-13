
(()=>{
 const root=document.getElementById('mx-page');
 const get=s=>root.querySelector(s);
 const all=s=>Array.from(root.querySelectorAll(s));
 const scenes=[{"key":"vehicle","title":"GoPro · Vehicle plate","id":"Sequence 0854, frame 12 · Figure 1","alt":"Parked cars along a tree-lined street","subject":"the vehicle plate","rect":[0,44.444,20,22.222],"full":[1280,720],"crop":[256,160],"scene":"/motionx/assets/vehicle-scene.webp","input":"/motionx/assets/vehicle-input.webp","output":"/motionx/assets/vehicle-output.webp","sharp":"/motionx/assets/vehicle-sharp.webp"},{"key":"bark","title":"GoPro · Tree bark","id":"Sequence 0862, frame 26 · Figure 3","alt":"Tree trunks beside a sunlit path","subject":"the bark ridges","rect":[17.344,9.722,20,22.222],"full":[1280,720],"crop":[256,160],"scene":"/motionx/assets/bark-scene.webp","input":"/motionx/assets/bark-input.webp","output":"/motionx/assets/bark-output.webp","sharp":"/motionx/assets/bark-sharp.webp"},{"key":"foliage","title":"RealBlur-R · Window foliage","id":"Scene 125-2 · Figure 4","alt":"Window and foliage above stacked pallets","subject":"the foliage and window frame","rect":[67.857,33.333,29.762,33.069],"full":[672,378],"crop":[200,125],"scene":"/motionx/assets/foliage-scene.webp","input":"/motionx/assets/foliage-input.webp","output":"/motionx/assets/foliage-output.webp","sharp":"/motionx/assets/foliage-sharp.webp"}];
 const cut=get('#mx-cut'),frame=get('.mx-frame'),rect=get('.mx-map rect');
 let scene=0,mode='output';
 function drawCut(){
  const q=Number(cut.value);
  get('.mx-peek').style.setProperty('--mx-split',q+'%');
  cut.setAttribute('aria-valuetext',q+' percent blurred input');
  get('.mx-tag').hidden=q<22;
  get('.mx-after').hidden=q>65;
 }
 function showMode(key){
  mode=key;
  const example=scenes[scene],caption=key==='output'?'MotionX':'Reference';
  get('#mx-restored').src=example[key];
  get('#mx-restored').alt=(key==='output'?'MotionX restoration of ':'Sharp reference for ')+example.subject;
  get('.mx-after').textContent=caption;
  cut.setAttribute('aria-label','Compare blurred input with '+(key==='output'?'MotionX':'sharp reference'));
  all('[data-mx-result]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mxResult===mode)));
 }
 function showScene(index){
  scene=index;
  const ex=scenes[scene],flip=ex.rect[0]>50;
  get('.mx-counter').textContent='0'+(scene+1)+' / 03';
  get('#mx-full').src=ex.scene;
  get('#mx-full').alt=ex.alt;
  get('.mx-blurred').src=ex.input;
  get('.mx-blurred').alt='Blurred input showing '+ex.subject;
  get('#mx-scene-title').textContent=ex.title;
  get('#mx-scene-info').textContent=ex.id;
  frame.dataset.reverse=String(flip);
  const [x,y,w,h]=ex.rect.map((v,i)=>v*(i%2===0?16:9));
  for(const [k,v] of Object.entries({x,y,width:w,height:h}))rect.setAttribute(k,v.toFixed(2));
  const lead=flip?x:x+w,target=flip?952:648;
  get('.mx-map path').setAttribute('d','M'+lead+' '+y+'L'+target+' 175M'+lead+' '+(y+h)+'L'+target+' 725');
  all('[data-mx-scene]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.mxScene)===scene)));
  showMode(mode);drawCut();
 }
 all('[data-mx-result]').forEach(b=>b.addEventListener('click',()=>showMode(b.dataset.mxResult)));
 all('[data-mx-scene]').forEach(b=>b.addEventListener('click',()=>showScene(Number(b.dataset.mxScene))));
 cut.addEventListener('input',drawCut);

 showScene(0);
})();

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
const originals=[{"src": "/motionx/figures/tab1.png?v=c02a09f38f", "ref": "https://arxiv.org/pdf/2612.00266v1#page=5"}, {"src": "/motionx/figures/tab2.png?v=c5f16f45b1", "ref": "https://arxiv.org/pdf/2612.00266v1#page=7"}, {"src": "/motionx/figures/tab3.png?v=936dd53318", "ref": "https://arxiv.org/pdf/2612.00266v1#page=7"}, {"src": "/motionx/figures/tab4.png?v=b0e7328010", "ref": "https://arxiv.org/pdf/2612.00266v1#page=8"}];
all('button[data-table]').forEach(b=>{const i=Number(b.dataset.table)-1;b.onclick=()=>openFigure(originals[i].src,'Table '+(i+1)+' · '+b.parentNode.querySelector('h3').textContent,originals[i].ref)});
modal.onclick=e=>{if(e.target===modal)modal.close()};
$('#closeDialog').onclick=()=>modal.close();
image.onclick=zoom.onclick=()=>zoomTo(!detail.classList.contains('zoom'));
})();
(()=>{ for(const scroller of document.querySelectorAll('.table-scroll')){
  const prompt=document.createElement('div');prompt.className='sidehint';prompt.textContent='Scroll horizontally to compare all columns  ↔';prompt.hidden=true;
  scroller.before(prompt);
  const adjust=()=>prompt.hidden=scroller.clientWidth===0||scroller.scrollWidth<=scroller.clientWidth+1;
  new ResizeObserver(adjust).observe(scroller);adjust()
 }
})();

(()=>{
 document.querySelectorAll('.mx-set').forEach(set=>{
   const buttons=[...set.querySelectorAll('.tabset button')];
   for(const b of buttons)b.addEventListener('click',()=>{
    for(const x of buttons){
      const selected=b===x;
      x.setAttribute('aria-pressed',String(selected));
      document.getElementById(x.getAttribute('aria-controls')).hidden=!selected;
    }
   });
 });
 const clock=document.getElementById('mx-time'),dot=document.querySelector('.mx-probe');
 function showTime(){
   const t=Number(clock.value)/100;
   const value=.4+.4*Math.max(0,t-.25)/.75;
   document.getElementById('mx-tv').textContent=clock.value+'%';
   document.getElementById('mx-value').textContent=value.toFixed(4);
   clock.setAttribute('aria-valuetext',clock.value+'% of exposure, intensity '+value.toFixed(4));
   clock.style.setProperty('--fill',clock.value+'%');
   // PDF coordinate transform from the axes of Figure S1, page 11.
   dot.style.left=100*(356.232+192.547*t-329)/225+'%';
   dot.style.top=100*(276.1091-77.9199*value-197)/110+'%';
 }
 clock.addEventListener('input',showTime);
 document.getElementById('mx-md').onclick=()=>{clock.value=50;showTime()};
 showTime();
})();
