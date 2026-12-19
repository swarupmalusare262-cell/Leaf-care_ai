const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const photos=['portrait.webp','151128.jpg','151974.jpg'],names=['Bridal portrait','Wedding celebration','Sunlit embrace'];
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
all('h2:not(#studioTitle),details,#gallery,form').forEach(el=>observer.observe(el))
}
const gallery=[['151128.jpg','Weddings'],['pre-wedding.png','Pre-weddings'],['candid.png','Candid moments'],['wedding.png','Rituals'],['151922.jpg','Details'],['151189.jpg','Family']];
let index=0;const dialog=$('dialog');
function show(i){index=(i+gallery.length)%gallery.length;const [src,title]=gallery[index];$('dialog img').src=src;$('dialog img').alt=title;$('dialog span').textContent=title;if(!dialog.open)dialog.showModal()}
gallery.forEach(([src,name],i)=>{const b=document.createElement('button');b.innerHTML='<img loading="lazy" src="'+src+'" alt=""><span>'+name+' ↗</span>';b.onclick=()=>show(i);$('#gallery').append(b)});
const [closeBtn,left,right]=all('dialog button');closeBtn.onclick=()=>dialog.close();left.onclick=()=>show(index-1);right.onclick=()=>show(index+1);
document.onkeydown=e=>{if(!dialog.open&&scrollY>=innerHeight*.7)return;const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;if(d)dialog.open?show(index+d):slide(current+d)};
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
const chapters=['Portrait','Celebration','Embrace'].map((title,i)=>{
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
 $('.storyPortrait span').textContent='0'+(activePrint+1)+' / 03   →';
}
swapPrint(0);
art.onclick=()=>swapPrint(activePrint+1);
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
