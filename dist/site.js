const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const photos=['portrait.webp?v=wedding6','151128.jpg','151974.jpg'],names=['Newlyweds celebrating under a floral pavilion','Wedding celebration','Sunlit embrace'];
let current=0;
function slide(i){
current=(i+3)%3;
updateChapters();
['#scenes img','#thumbs button'].forEach(s=>all(s).forEach((el,j)=>el.classList.toggle('on',j===current)));
$('#numbers b').textContent='0'+(current+1);
$('#numbers i').style.setProperty('--width',(current+1)*100/3+'%')
}
photos.forEach((src,i)=>{
$('#scenes').insertAdjacentHTML('beforeend','<img src="'+src+'" alt="'+names[i]+'">');
const btn=document.createElement('button');btn.innerHTML='<img src="'+src+'" alt="Show '+names[i]+'">';btn.onclick=()=>slide(i);$('#thumbs').append(btn)
});
$('#prev').onclick=()=>slide(current-1);$('#next').onclick=()=>slide(current+1);
$('#menu').onclick=()=>$('#menu').setAttribute('aria-expanded',$('nav').classList.toggle('open'));
$('nav').onclick=()=>{$('nav').classList.remove('open');$('#menu').setAttribute('aria-expanded',false)};
if(motion){
for(let n=0;n<34;n++)$('#dust').insertAdjacentHTML('beforeend','<i style="left:'+Math.random()*95+'%;top:'+Math.random()*115+'%;animation-delay:-'+Math.random()*12+'s"></i>');
$('#home').onpointermove=e=>$('#scenes').style.setProperty('--ry',(e.clientX/innerWidth-.5)*4+'deg');
addEventListener('scroll',()=>$('#scenes').style.setProperty('--zoom',1+Math.min(1,scrollY/innerHeight)*.14),{passive:true});
const observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{if(isIntersecting){target.animate([{opacity:0,transform:'perspective(950px) translateY(35px) rotateX(8deg)'},{opacity:1,transform:'none'}],{duration:750,easing:'ease-out'});observer.unobserve(target)}}));
all('h2:not(#studioTitle,#workTitle),details,form').forEach(el=>observer.observe(el))
}
// Portfolio viewer
const collection=[
 ['151974.jpg','Weddings','A sunlit embrace with a bridal bouquet'],
 ['pre-wedding.png','Pre-weddings','A couple walking beside the lake'],
 ['151128.jpg','Celebrations','Newlyweds surrounded by roses and balloons'],
 ['candid.png','Candid moments','A bride walking with her family'],
 ['wedding.png','Rituals','A couple during the wedding ceremony'],
 ['151922.jpg','Details','Flowers on the reception table'],
 ['151189.jpg','Family','Family silhouettes on the beach at sunset']
];
const work=$('#work'),rail=$('#gallery'),dialog=$('#viewer'),info=$('#studioInfo'),count=collection.length;
const num=n=>String(n).padStart(2,'0');
const wrap=n=>(n+count)%count;
let selected=0,focused=-1;
const titles=[],tiles=[];
function preview(i){
 if(i===focused)return;
 focused=i;
 if(i>=0){const tile=tiles[i];tile.style.setProperty("--xpos",tile.offsetLeft+"px");tile.style.setProperty("--ymid",(rail.offsetHeight/2-tile.offsetTop)+"px")}
 rail.classList.toggle('preview',i>=0);
 tiles.forEach((tile,j)=>{
  tile.classList.toggle('featured',j===i);
  titles[j].classList.toggle('featured',j===i);
 });
 $('#projectCount').textContent=i<0?'01 — '+num(count):num(i+1)+' / '+num(count)
}
collection.forEach(([src,name,alt],i)=>{
 const title=document.createElement('button'),tile=document.createElement('button');
 title.innerHTML='<img loading="lazy" src="'+src+'" alt=""><span>'+name+'</span>';
 tile.innerHTML='<img loading="lazy" src="'+src+'" alt="'+alt+'">';
 tile.tabIndex=-1;
 const open=()=>openStory(i);
 for(const el of [title,tile]){
  el.onclick=open;
  el.onpointerenter=e=>{if(e.pointerType==='mouse')preview(i)};
  el.onpointerleave=()=>preview(-1);
 }
 title.onfocus=()=>{if(title.matches(':focus-visible'))preview(i)};
 title.onblur=()=>preview(-1);
 titles.push(title);tiles.push(tile);
 $('#titles').append(title);$('#scatter').append(tile)
});
if(motion){
 const entry=new IntersectionObserver(entries=>{
  if(!entries[0].isIntersecting)return;
  entry.disconnect();
  if(matchMedia('(min-width:901px)').matches){
   const r=rail.getBoundingClientRect();
   tiles.forEach((tile,i)=>{
    const t=tile.getBoundingClientRect();
    tile.animate([{transform:'translate('+(r.left+r.width/2-t.left-t.width/2)+'px,'+(r.top+r.height/2-t.top-t.height/2)+'px) scale(.55) rotate('+(i-3)*5+'deg)',opacity:0},{transform:'none',opacity:1}],{duration:1100,delay:i*62,easing:'cubic-bezier(.18,.85,.23,1)',fill:'backwards'})
   })
  }
  titles.forEach((t,i)=>t.animate([{opacity:0,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:550,delay:150+i*55,fill:'backwards'}))
 },{threshold:.12});entry.observe(rail)
}
$('#infoOpen').onclick=()=>info.showModal();
info.onclick=e=>{if(e.target.closest('a,button'))info.close()};
const [closeBtn,left,right]=all('#viewer button');
function openStory(i){
 selected=wrap(i);
 const [src,title,alt]=collection[selected],img=$('#viewer img');
 img.src=src;img.alt=alt;
 $('#viewer span').textContent=num(selected+1)+' / '+num(count)+'  ·  '+title;
 if(!dialog.open)dialog.showModal();
 if(motion)img.animate([{opacity:.2,transform:'scale(.96)'},{opacity:1,transform:'none'}],{duration:480})
}
closeBtn.onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
dialog.onclose=()=>preview(-1);
left.onclick=()=>openStory(selected-1);
right.onclick=()=>openStory(selected+1);
document.onkeydown=e=>{
 const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
 if(!d||e.altKey||e.metaKey||e.ctrlKey||e.target.closest('form')||info.open)return;
 if(dialog.open)openStory(selected+d);
 else if(rail.contains(document.activeElement)){
  const n=titles.indexOf(document.activeElement);
  titles[wrap(n+d)].focus()
 }else if(scrollY<innerHeight*.7)slide(current+d);
 else return;
 e.preventDefault()
};
let startTouch;
dialog.addEventListener('touchstart',e=>{startTouch=e.touches.length===1?e.touches[0]:null},{passive:true});
dialog.addEventListener('touchend',e=>{
 if(!startTouch)return;
 const dx=e.changedTouches[0].clientX-startTouch.clientX,dy=e.changedTouches[0].clientY-startTouch.clientY;
 startTouch=null;
 if(Math.abs(dx)>42&&Math.abs(dx)>1.4*Math.abs(dy))openStory(selected+(dx<0?1:-1))
},{passive:true});
const tabs=all('#tabs button');tabs.forEach((t,i)=>t.onclick=()=>{tabs.forEach((b,j)=>{b.classList.toggle('on',i===j);b.setAttribute('aria-pressed',i===j);all('.plans')[j].hidden=i!==j})});tabs[0].click();
all('[data-package]').forEach(a=>a.onclick=()=>{const f=$('form').elements;f.event.value=a.dataset.event;f.message.value='Package: '+a.dataset.package+' ('+a.dataset.event+')\n'+f.message.value.replace(/^Package: .*\n/,'')});
const WHATSAPP_NUMBER='917798754405';
document.getElementById("enquiryForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const details = [
    "Hello SnapMoments Films! I'd like to enquire about a booking.",
    `Name: ${form.get("name")}`,
    `Phone: ${form.get("phone")}`,
    `Occasion: ${form.get("event")}`,
    `Event date: ${form.get("date") || "Not decided"}`,
    `Details: ${form.get("message") || "Not provided"}`
  ].join("\n");

  if (!WHATSAPP_NUMBER) {
    alert("Please add the business WhatsApp number in script.js before using the enquiry form.");
    return;
  }
  window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(details)}`, "_blank", "noopener");
});

// Optional desktop slideshow. Normal visits stay on the bridal portrait.
const home=$('#home'), desktop=matchMedia('(min-width:951px)');
let screening=false,playing=false,elapsed=0,last=0,frame=0,returnSlide=0;
const chapters=['Wedding','Celebration','Embrace'].map((title,i)=>{
 const button=document.createElement('button');
 button.innerHTML='0'+(i+1)+' &nbsp; '+title+'<i></i>';
 button.onclick=()=>slide(i);
 $('#timeline').append(button);
 return button
});
function updateChapters(){
 elapsed=0;last=performance.now();
 chapters.forEach((button,i)=>{
  button.classList.toggle('on',i===current);
  button.setAttribute('aria-pressed',i===current);
  button.style.removeProperty('--progress');
  if(screening)button.style.setProperty('--progress',i<current?'100%':'0%')
 })
}
function tick(now){
 if(!playing)return;
 elapsed+=Math.max(0,now-last);last=now;
 if(elapsed>=6000){
  if(current===2){finish();return}
  slide(current+1)
 }
 chapters[current].style.setProperty('--progress',elapsed/60+'%');
 frame=requestAnimationFrame(tick)
}
function play(value){
 playing=value;cancelAnimationFrame(frame);
 home.classList.toggle('paused',screening&&!value);
 $('#playback').setAttribute('aria-label',value?'Pause slideshow':'Resume slideshow');
 if(value){last=performance.now();frame=requestAnimationFrame(tick)}
}
function mode(active){
 screening=active;
 home.classList.toggle('reel',active);
 $('header').inert=$('.intro').inert=active;
}
function finish(){
 if(!screening)return;
 mode(false);play(false);slide(returnSlide);
 $('#watch').focus({preventScroll:true})
}
$('#watch').onclick=()=>{
 returnSlide=current;
 home.scrollIntoView({behavior:'instant'});
 mode(true);slide(current);play(true);
 $('#playback').focus({preventScroll:true})
};
$('#exitReel').onclick=finish;
$('#playback').onclick=()=>play(!playing);
desktop.addEventListener('change',finish);
document.addEventListener('keydown',e=>{if(e.key==='Escape')finish()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&screening)play(false)});
addEventListener('scroll',()=>{if(screening&&scrollY>100)finish()},{passive:true});
slide(0);

// Reveal the biography as the reader reaches each passage.
const art=$('.storyPortrait'),prints=all('.storyPortrait img');
let activePrint=0;
function swapPrint(n){
 activePrint=n%prints.length;
 prints.forEach((img,i)=>{img.classList.toggle('active',i===activePrint);img.setAttribute('aria-hidden',i!==activePrint)});
 $('.storyPortrait span').textContent=num(activePrint+1)+' / '+num(prints.length)+'   →';
 const inset=$('.printPortrait img'),other=prints[1-activePrint];
 inset.src=other.src;inset.alt=other.alt;
 if(motion&&inset.complete)inset.animate([{opacity:.4},{opacity:1}],{duration:450})
}
swapPrint(0);
art.onclick=$('.printPortrait').onclick=()=>swapPrint(activePrint+1);
if(motion){
 const reveal=new IntersectionObserver(entries=>{
  entries.forEach(({target,isIntersecting})=>{
   if(!isIntersecting)return;
   reveal.unobserve(target);
   const easing='cubic-bezier(.19,1,.22,1)';
   if(target.hasAttribute('data-words')){
    const line=target.textContent.trim();
    target.setAttribute('aria-label',line);
    target.replaceChildren();
    line.split(/\s+/).forEach((word,i)=>{
     const mask=document.createElement('span'),piece=document.createElement('i');
     mask.className='maskWord';mask.setAttribute('aria-hidden','true');
     piece.textContent=word;mask.append(piece);target.append(mask,' ');
     piece.animate([{transform:'translateY(118%)'},{transform:'translateY(0)'}],{duration:800,delay:i*23,fill:'backwards',easing})
    })
   }else{
    target.animate([{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0% 0)'}],{duration:1300,easing})
   }
  })
 },{threshold:.12});
 all('[data-words],.storyPortrait,.storyInset img').forEach(el=>reveal.observe(el))
}

// Keep one service open and match the adjacent photograph to it.
const services=all('#services details');
const serviceImages=[
 ['151128.jpg','Wedding guests celebrating with the couple'],
 ['pre-wedding.png','A couple on a lakeside walk'],
 ['151974.jpg','A sunlit wedding portrait'],
 ['151189.jpg','A family together at sunset']
];
services.forEach((detail,i)=>{
 detail.name='studio-services';
 detail.addEventListener('toggle',()=>{
  if(!detail.open)return;
  const photo=$('.serviceImage img');
  [photo.src,photo.alt]=serviceImages[i];
  if(motion)photo.animate([{opacity:.4,scale:1.06},{opacity:1,scale:1}],{duration:670,easing:'ease-out'})
 });
 detail.querySelector('a').onclick=()=>{
  const fields=$('#enquiryForm').elements;
  fields.event.value=['Wedding','Pre-wedding shoot','Cinematic film',''][i];
  fields.message.value=fields.message.value.replace(/^Package: .*\n/,'')
 }
});
services[0].open=true;
all('.plans article').forEach(card=>{
 const link=card.querySelector('a');
 link.setAttribute('aria-label','Enquire about '+link.dataset.event+' '+link.dataset.package);
});
const navMenu=$('nav');
function closeNavigation(){
 navMenu.classList.remove('open');
 $('#menu').setAttribute('aria-expanded','false')
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&navMenu.classList.contains('open'))closeNavigation()});
document.addEventListener('click',e=>{if(!e.target.closest('nav,#menu'))closeNavigation()});
