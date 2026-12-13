(()=>{
 const sel=document.querySelector('.sitebar .pick'),choices=document.querySelector('.sitebar .choice'),list=[...document.querySelectorAll('.sitebar .site-links a')];
 function menu(open){choices.hidden=!open;sel.setAttribute('aria-expanded',String(open))}
 sel.addEventListener('click',()=>menu(choices.hidden));
 document.addEventListener('click',e=>{if(!sel.contains(e.target))menu(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!choices.hidden){menu(false);sel.focus()}});
 document.addEventListener('focusin',e=>{if(!choices.hidden&&!e.target.closest('.pick-holder'))menu(false)});
 const pages=list.map(a=>document.getElementById(a.hash.slice(1)));
 function track(){let key=-1;pages.forEach((node,i)=>{if(node&&node.getBoundingClientRect().top<innerHeight*.35)key=i});if(scrollY+innerHeight>=document.documentElement.scrollHeight-3)key=list.length-1;list.forEach((link,i)=>{if(key===i)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')})}
 addEventListener('scroll',track,{passive:true});addEventListener('resize',track);track();

})();
document.addEventListener('click',event=>{
 if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
 const jump=event.target.closest('a[href^="#"]');if(!jump)return;
 const id=jump.getAttribute('href').slice(1),node=document.getElementById(id);
 if(!node)return;event.preventDefault();
 if(id==='top'){window.scrollTo({top:0});return}
 node.scrollIntoView({block:'start'});
});

const oldAnchors={explorer:'masks',listen:'mix',viewer:'problem',method:'approach'};
function restoreBookmark(){
 const key=location.hash.slice(1);
 if(!Object.hasOwn(oldAnchors,key)||document.getElementById(key))return;
 const block=document.getElementById(oldAnchors[key]);
 if(block)block.scrollIntoView({behavior:'instant',block:'start'});
}
window.addEventListener('hashchange',restoreBookmark);
window.addEventListener('load',restoreBookmark);
