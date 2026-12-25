const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const menu=$('#nav'),viewer=$('#viewer'),hero=all('#frames img');
$('#menu').onclick=()=>menu.showModal();
all('.close').forEach(b=>b.onclick=()=>b.parentElement.close());
all('nav a').forEach(a=>a.onclick=()=>menu.close());
const number=n=>String(n+1).padStart(2,'0');
let index=0;
function slide(d){
 index=(index+d+hero.length)%hero.length;
 hero.forEach((im,i)=>im.classList.toggle('active',i===index));
 $('output').textContent=number(index);
 $('.counter s').style.width=(index+1)*100/hero.length+'%';
}
function wire(root,fn){
 const area=$(root);
 area.querySelectorAll('.arrows button').forEach((b,i)=>b.onclick=()=>fn(i?1:-1));
 let x,y;
 area.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY},{passive:true});
 area.addEventListener('touchend',e=>{
 const dx=x-e.changedTouches[0].clientX;
 if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(y-e.changedTouches[0].clientY)*1.5)fn(Math.sign(dx));
 },{passive:true});
}
wire('.stage',slide);
const photos=[
 ['portrait.webp','The ceremony','A couple beneath the flower canopy'],
 ['pre-wedding.png','Before the vows','A lakeside walk'],
 ['151128.jpg','Celebrations','Newlyweds under rose petals'],
 ['candid.png','Family','Bride surrounded by family'],
 ['151974.jpg','The embrace','Wedding bouquet in the evening light'],
 ['wedding.png','Rituals','A moment during the wedding ceremony'],
 ['151922.jpg','The table','Flowers set out for the reception'],
 ['151189.jpg','Afterglow','A family silhouetted against the sunset']
];
photos.forEach(([src,name,alt],i)=>{
 const el=document.createElement('figure');
 const split=name.lastIndexOf(' ')+1;
 const title=name.slice(0,split)+'<i>'+name.slice(split)+'</i>';
 el.innerHTML='<button aria-label="View '+name+'"><img loading="lazy" src="'+src+'" alt="'+alt+'"></button><figcaption><span>'+title+'</span><small>'+number(i)+'</small></figcaption>';
 el.querySelector('button').onclick=()=>openPhoto(i,false);
 $('#gallery').append(el);
});
let current=0,timer;
function show(i){
 current=(i+photos.length)%photos.length;
 const [src,name,alt]=photos[current],img=$('#viewer img');
 img.src=src;img.alt=alt;
 $('#viewer small').textContent=number(current)+' / '+name;
 if(motion)img.animate([{opacity:.2,scale:.96},{opacity:1,scale:1}],{duration:650});
}
function play(on){
 clearInterval(timer);
 timer=on?setInterval(()=>show(current+1),4800):null;
 $('#toggle').textContent=on?'Pause':'Play';
}
function openPhoto(i,auto){viewer.showModal();show(i);play(auto)}
function step(d){play(false);show(current+d)}
wire('#viewer',step);
$('#play').onclick=()=>openPhoto(0,true);
$('#toggle').onclick=()=>play(!timer);
viewer.onclose=()=>play(false);
document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)});
document.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||menu.open||e.target.closest('form'))return;
 const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
 if(d&&viewer.open)step(d);
 else if(d&&scrollY<innerHeight*.4)slide(d);
});
const tabs=all('#tabs button'),plans=all('.plans');
tabs.forEach((b,i)=>b.onclick=()=>{
 tabs.forEach((t,j)=>{t.setAttribute('aria-pressed',i===j);plans[j].hidden=i!==j});
});
tabs[0].click();
const form=$('form'),fields=form.elements;
all('#services details').forEach((d,i)=>{
 d.name='services';
 d.querySelector('a').dataset.event=['Wedding','Pre-wedding shoot','Cinematic film','Other celebration'][i];
});
all('[data-event]').forEach(a=>a.onclick=()=>{
 fields.event.value=a.dataset.event;
 fields.message.setCustomValidity('');
 fields.message.value=(a.dataset.package?'Package: '+a.dataset.package+' ('+a.dataset.event+')\n':'')+fields.message.value.replace(/^Package: .*\n/,'');
});
fields.event.onchange=()=>fields.message.value=fields.message.value.replace(/^Package: .*\n/,'');
const nameField=fields.namedItem('name');
const phoneField=fields.namedItem('phone');
for(const field of [nameField,phoneField,fields.message]){
 field.addEventListener('input',()=>field.setCustomValidity(''));
}
form.onsubmit=e=>{
 e.preventDefault();
 const phone=phoneField.value.trim();
 const digits=phone.replace(/\D/g,'');
 nameField.value=nameField.value.trim();
 nameField.setCustomValidity(!nameField.value?'Enter your name.':'');
 const validPhone=/^\+?[\d ().-]+$/.test(phone)&&digits.length>=7&&digits.length<=15;
 phoneField.setCustomValidity(validPhone?'':'Enter a phone number with 7 to 15 digits, including your country code if needed.');
 fields.message.setCustomValidity(fields.message.value.length>500?'Shorten your message to 500 characters.':'');
 if(!form.reportValidity())return;
 const data=new FormData(form);
 const content=['Hello SnapMoments Films!',...['name','phone','event','date','message'].map((key,i)=>['Name','Phone','Occasion','Date','Details'][i]+': '+(data.get(key)||'Undecided'))].join('\n');
 window.open('https://wa.me/917798754405?text='+encodeURIComponent(content),'_blank','noopener,noreferrer');
};
form.querySelector('[type=submit]').disabled=false;
const stage=$('.stage'),home=$('#home'),pan=$('.panorama'),header=$('header');
let last=0,queued=false;
const clamp=v=>Math.max(0,Math.min(1,v));
const prints=all('figure,.portrait');
if(motion && matchMedia('(pointer:fine)').matches){
 for(const el of [stage,...prints]){
  el.addEventListener('pointermove',e=>{
   if(e.pointerType==='touch')return;
   const r=el.getBoundingClientRect();
   const x=clamp((e.clientX-r.left)/r.width),y=clamp((e.clientY-r.top)/r.height);
   el.style.setProperty('--mx',2*x-1);
   el.style.setProperty('--my',2*y-1);
   el.style.setProperty('--light',x*100+'% '+y*100+'%');
  });
  el.addEventListener('pointerleave',()=>{
   el.style.removeProperty('--mx');
   el.style.removeProperty('--my');
  });
 }
}
function scrollScene(){
 queued=false;
 const y=scrollY,h=stage.offsetHeight;
 header.classList.toggle('away',y>h*.18&&y>last&&!menu.open);
 header.classList.toggle('scrolled',y>h*.2);
 document.querySelector(".controls").inert=motion&&y>(home.offsetHeight-h)*.57;
 last=y;
 if(!motion)return;
 const p=clamp(y/Math.max(1,home.offsetHeight-h));
 stage.style.setProperty('--pitch',-p*25+'deg');
 const bounds=prints.map(el=>el.getBoundingClientRect());
 bounds.forEach(({top,bottom,height},i)=>{
  if(bottom< -80||top>innerHeight+80)return;
  const depth=(top+bottom-innerHeight)/(height+innerHeight);
  prints[i].style.setProperty('--depth',depth.toFixed(3));
  prints[i].style.setProperty('--turn',(depth*(i%2?7:-7)).toFixed(2)+'deg');
 });
 stage.style.setProperty('--scale',1+p*.2);
 stage.style.setProperty('--alpha',clamp(1-p*1.6));
 stage.style.setProperty('--rise',-p*15+'vh');
 stage.style.setProperty('--x',p*7+'%');
 stage.style.setProperty('--y',p*5+'%');
 const rect=pan.getBoundingClientRect();
 pan.style.setProperty('--offset',(-20+20*clamp((innerHeight-rect.top)/(innerHeight+rect.height)))+'%');
}
function queue(){if(!queued){queued=true;requestAnimationFrame(scrollScene)}}
addEventListener('scroll',queue,{passive:true});
addEventListener('resize',queue);scrollScene();
if(motion){
 const observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
 if(!isIntersecting)return;
 observer.unobserve(target);
 const photo=target.matches('figure,.portrait');
 target.animate([{opacity:0,transform:'translateY(35px)',clipPath:photo?'inset(9% 4%)':'inset(0 0 100%)'},{opacity:1,transform:'none',clipPath:'inset(-8%)'}],{duration:1150,easing:'cubic-bezier(.2,.75,.2,1)'});
 }),{threshold:.07});
 all('figure,h2,.portrait').forEach(el=>observer.observe(el));
}
