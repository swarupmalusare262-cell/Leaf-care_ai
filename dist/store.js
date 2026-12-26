'use strict';
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const motionOff = matchMedia('(prefers-reduced-motion: reduce)');
const sprites={
  f0:[10,16,485,466], f1:[525,18,480,450], f2:[1030,8,498,460],
  pal0:[26,520,472,498], pal1:[580,510,385,508], pal2:[1068,520,447,492],
  b0:[0,1,384,1247], b1:[384,1,384,1247], b2:[768,1,384,1247]
};
function spriteStyle(name){
  const [x,y,w,h]=sprites[name];
  const [file,width,height]=name[0]==='b'?['packaging',1152,1249]:['fruit',1536,1024];
  return 'aspect-ratio:'+w+'/'+h+';background-image:url('+file+'.webp);background-size:'+100*width/w+'% '+100*height/h+'%;background-position:'+100*x/(width-w)+'% '+100*y/(height-h)+'%';
}
const art=(name,cls='')=>'<i class="'+cls+'" data-art="'+name+'" style="'+spriteStyle(name)+'" aria-hidden="true"></i>';
all('[data-art]').forEach(el=>el.style.cssText=spriteStyle(el.dataset.art));
const marks='<svg viewBox="0 0 170 110" aria-hidden="true"><use href="#star" transform="translate(68 54)"/><use href="#star" transform="translate(112 24) scale(.55)"/><use href="#star" transform="translate(120 85) scale(.32)"/></svg><svg class="marks" viewBox="0 0 160 90" aria-hidden="true"><use href="#zig"/></svg>';
all('.fruit').forEach(el=>el.insertAdjacentHTML('beforeend',marks));
function start(){
  if(!document.documentElement.classList.contains('arriving'))return;
  document.documentElement.classList.remove('arriving');
  $('home').classList.add('play');
  try{sessionStorage.setItem('seenIntro','yes')}catch{}
}
$('skip').onclick=start;
document.addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='Tab')start()});
let kickoff=setTimeout(start,2450);
$('rerun').onclick=()=>{
  clearTimeout(kickoff);
  scrollTo({top:0,behavior:'instant'});
  if(motionOff.matches)return;
  $('home').classList.remove('play');
  document.documentElement.classList.add('arriving');
  kickoff=setTimeout(start,2450);
};
if('IntersectionObserver' in window&&!motionOff.matches){
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add('reveal');observer.unobserve(entry.target);
    }
  },{threshold:.16});
  all('.words,.fruit,#recipes h2').forEach(el=>observer.observe(el));
}
const names=['Whole Strawberry Crush','Rose Sharbat','Whole Strawberry Jam','Alphonso Mango Crush','Mixed Fruit Jam','Strawberry Crush','Kokum Crush','Jeera Masala Cordial','Litchi Crush','Pink Guava Crush','Butterscotch Apple Crush','Khus Sharbat','Sweet Scarlet Gulkand','Mahakool Sharbat','Pineapple Crush','Kala Khatta Squash'];
const prices=[396,297,243,297,396,297,297,297,198,297,198,297,297,171,198,297];
const categories=['All','Crushes','Jams','Sharbats','More'];
const crew=[
  {name:'PINK GUAVA',id:9,color:'#5cc22c',notes:'Pink guava · Tangy · Tropical',sweet:3,pair:['Soda','Lime','Ice pops']},
  {name:'MANGO',id:3,color:'#ff7000',notes:'Alphonso mango · Rich · Sunny',sweet:5,pair:['Lassi','Yogurt','Iced tea']},
  {name:'STRAWBERRY',id:5,color:'#ff3019',notes:'Strawberry · Sweet · Tart',sweet:4,pair:['Milk','Pancakes','Soda']}
];
const symbols={
 'Soda':'M11 10H36L32 43H15ZM14 19L34 17M26 28L32 5L41 3M19 24h1m5 11h1m4 -13h1',
 'Lime':'M3 24A21 21 0 0 0 45 24ZM8 24A16 16 0 0 0 40 24M24 24L12 35M24 24L24 40M24 24L36 35M26 18A9 9 0 0 1 43 13Q35 20 26 18Z',
 'Ice pops':'M12 29V14A12 12 0 0 1 36 14V29Q36 33 32 33H16Q12 33 12 29ZM21 33V42Q24 47 27 42V33M19 12V26M28 12V26',
 'Lassi':'M10 10H38L32 43H16ZM11 15H37M25 8L30 3H40M15 9Q22 1 35 10M17 22H31M19 35H30',
 'Yogurt':'M3 22H45Q42 42 24 42T3 22ZM9 21Q10 13 18 15Q22 6 30 14Q38 12 39 21M29 14L41 2L44 5L35 16M14 44H34M6 28H42',
 'Iced tea':'M8 11H34V35Q34 42 28 42H14Q8 42 8 35ZM34 15Q50 11 45 25Q44 31 34 31M10 19H32M16 28L22 23L27 29L21 34ZM18 9L14 3',
 'Milk':'M12 13L19 4H35L41 13V43H12ZM12 13H41M30 14V43M29 12L35 4M23 22Q13 33 22 35Q31 34 23 22Z',
 'Pancakes':'M4 16C4 6 44 6 44 16S4 26 4 16ZM4 17V34C4 44 44 44 44 34V17M4 23C4 33 44 33 44 23M4 29C4 39 44 39 44 29M16 15L24 12L32 16L24 18Z'
};
function drawPair(label){
  return '<span><svg aria-hidden="true" viewBox="0 0 48 48"><path d="'+symbols[label]+'" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>'+label.toUpperCase()+'</span>';
}
const recipes=[
 ['Guava Mint Cooler','5','Mint, lime and plenty of ice.',['2 tbsp pink guava crush','Half a lime and 6 mint leaves','150 ml cold water and ice'],['Press the mint leaves gently against the inside of a tall glass.','Stir in the guava crush and lime juice. Add ice and top with cold water.']],
 ['Guava Chilli Pops','245','A pinch of chilli on an icy pink pop.',['4 tbsp pink guava crush','200 ml water and 1 tbsp lime juice','Chilli powder and salt'],['Mix the crush with the water and lime juice. Divide between ice pop moulds.','Add sticks and freeze for at least 4 hours until solid. Dust lightly with chilli and salt just before serving.']],
 ['Spiced Guava Fizz','5','A little heat on the rim.',['2 tbsp pink guava crush','1 lime wedge and a pinch of chilli salt','150 ml soda water and ice'],['Rub the lime around the rim of a tumbler, then dip the rim in chilli salt.','Add guava crush and ice. Slowly pour in the soda and stir once.']],
 ['Mango Lassi','5','Cardamom and a sunny swirl.',['3 tbsp Alphonso mango crush','150 g plain yogurt and 50 ml cold milk','Ground cardamom and crushed pistachios'],['Blend the mango crush, yogurt, milk and a pinch of cardamom until smooth.','Pour into a tall glass and sprinkle with pistachios.']],
 ['Mango Yogurt Bowl','5','Crunchy granola, golden mango.',['2 tbsp Alphonso mango crush','150 g yogurt and half a fresh mango','A handful of granola'],['Spoon yogurt into a bowl and swirl the mango crush through it.','Dice the fresh mango and scatter it over the top with granola.']],
 ['Mango Iced Tea','15','Give your tea a tropical twist.',['1 black tea bag','2 tbsp Alphonso mango crush','Lemon slices, mint and ice'],['Steep the tea in 120 ml hot water for 3 minutes. Remove the bag and cool for 10 minutes.','Stir in mango crush. Pour over ice and finish with lemon and fresh mint.']],
 ['Strawberry Shake','5','A cloud of cream on top.',['2 tbsp strawberry crush','180 ml cold milk and 1 scoop vanilla ice cream','Whipped cream and a fresh strawberry'],['Blend milk, ice cream and strawberry crush until frothy.','Pour into a chilled glass. Top with whipped cream and a halved strawberry.']],
 ['Berry Pancakes','10','A stack worth getting up for.',['3 ready-made pancakes','2 tbsp strawberry crush','5 sliced strawberries and a knob of butter'],['Warm the pancakes in a buttered pan over medium heat.','Stack them with sliced berries between the layers and drizzle the crush over the top.']],
 ['Berry Lemonade','5','Pink bubbles and fresh lemon.',['2 tbsp strawberry crush','1 tbsp fresh lemon juice and 2 strawberries','150 ml soda water and ice'],['Slice the berries and add to a glass with lemon juice and strawberry crush.','Fill with ice and top up with soda. Stir gently and serve right away.']]
];
all('.links').forEach(el=>el.innerHTML='<button data-open="catalog">SHOP ALL</button><a href="#ingredients">MEET THE CREW</a><a href="#recipes">GOOD FOOD</a><button data-open="story">OUR STORY</button><button data-open="film">3D POSTER</button><a href="https://www.mapro.com/pages/contact">CONTACT</a>');
$('film').addEventListener('close',()=>$('movie').pause());
function playFilm(){
  const video=$('movie');
  video.currentTime=0;
  video.play().catch(()=>{video.controls=true});
}
all('[data-clip]').forEach(btn=>btn.addEventListener('click',()=>{
  const video=$('movie'), flavor=btn.dataset.clip;
  if(btn.getAttribute('aria-pressed')==='true'){playFilm();return}
  all('[data-clip]').forEach(b=>b.setAttribute('aria-pressed',b===btn));
  video.pause();
  video.poster=flavor==='milkshake'?'milkshake.jpg':'cover.jpg';
  video.setAttribute('aria-label',flavor==='milkshake'?
    'Strawberry crush and milk mix into a pink milkshake with whipped cream.':
    'Mango, strawberry and pink guava crush bottles spin among fresh fruit.');
  video.src=flavor+'.mp4';
  playFilm();
}));
function openPanel(id){
  if(id==='bag'){
    $('thanks').hidden=true;$('bagBody').hidden=false;renderBag();
  }
  const el=$(id);
  if(!el.open){el.showModal();el.scrollTop=0}
  if(id==='film')playFilm();
}
document.addEventListener('click',e=>{
  const target=e.target.closest('button,a');
  if(!target)return;
  if(target.dataset.open)openPanel(target.dataset.open);
  if(target.hasAttribute('data-close'))target.closest('dialog').close();
  if(target.tagName==='A'&&target.hash&&target.origin===location.origin){
    all('dialog[open]').reverse().forEach(dialog=>dialog.close());
  }
});
all('dialog').forEach(d=>d.addEventListener('click',e=>{
  if(e.target!==d)return;
  const box=d.getBoundingClientRect();
  if(e.clientX<box.left||e.clientY<box.top||e.clientX>box.right||e.clientY>box.bottom)d.close();
}));
let basket={};
try{
  const old=JSON.parse(localStorage.getItem('maproBag')||'{}');
  names.forEach((_,id)=>{if(Number.isSafeInteger(old[id])&&old[id]>0)basket[id]=old[id]})
}catch{}
function count(){
  const n=Object.values(basket).reduce((sum,x)=>sum+x,0);
  all('.count').forEach(el=>el.textContent=n);
  try{localStorage.setItem('maproBag',JSON.stringify(basket))}catch{}
  return n;
}
function change(id,n,show=true){
  basket[id]=(basket[id]||0)+n;
  if(basket[id]<=0)delete basket[id];
  count();
  if(show)openPanel('bag');else renderBag();
}
function controls(id){
  const n=basket[id]||0;
  return '<button data-adjust="-1" data-id="'+id+'" aria-label="Remove one '+names[id]+'" '+(n?'':'disabled')+'>−</button><span aria-live="polite">'+n+'×</span><button data-adjust="1" data-id="'+id+'" aria-label="Add one '+names[id]+'">+</button>';
}
function renderBag(){
  $('carton').innerHTML=crew.map((p,i)=>'<div class="cell '+(basket[p.id]?'':'empty')+'" style="left:'+(17.4+21.6*i)+'%">'+(basket[p.id]?art('b'+i):art('pal'+i)+'<small>'+p.name+'</small>')+'<div>'+controls(p.id)+'</div></div>').join('');
  $('others').innerHTML=Object.keys(basket).filter(id=>!crew.some(p=>p.id===+id)).map(id=>'<div class="row"><img src="'+id+'.jpg" alt=""><span>'+names[id]+'<br>₹'+prices[id]*basket[id]+'</span>'+controls(id)+'</div>').join('');
  const total=Object.keys(basket).reduce((sum,id)=>sum+prices[id]*basket[id],0);
  $('total').textContent='₹'+total.toLocaleString('en-IN');
  $('checkout').disabled=total===0;
}
$('bag').addEventListener('click',e=>{
  const btn=e.target.closest('[data-adjust]');if(!btn)return;
  const {id,adjust}=btn.dataset;
  change(+id,+adjust,false);
  const next=$('bag').querySelector('[data-id="'+id+'"][data-adjust="'+adjust+'"]:enabled')||$('bag').querySelector('[data-id="'+id+'"]:enabled')||$('bag').querySelector('.close');
  next.focus({preventScroll:true});
});
$('checkout').onclick=()=>{
  basket={};count();$('bagBody').hidden=true;$('thanks').hidden=false;$('bag').scrollTop=0;
  $('thanks').querySelector('button').focus();
};
function catalog(c=0){
  all('#categories button').forEach((el,i)=>el.setAttribute('aria-pressed',i===c));
  $('grid').innerHTML=[9,3,5,0,1,2,4,6,7,8,10,11,12,13,14,15].filter(i=>!c||c===(names[i].includes('Crush')?1:names[i].includes('Jam')?2:names[i].includes('Sharbat')?3:4)).map(i=>'<article><img loading="lazy" src="'+i+'.jpg" alt="'+names[i]+'"><h3>'+names[i]+'</h3><button data-id="'+i+'">ADD TO BAG · ₹'+prices[i]+'</button></article>').join('');
}
$('categories').innerHTML=categories.map((c,i)=>'<button data-category="'+i+'">'+c+'</button>').join('');
$('categories').onclick=e=>{if(e.target.matches('button'))catalog(+e.target.dataset.category)};
$('grid').onclick=e=>{if(e.target.matches('button'))change(+e.target.dataset.id,1)};
function tabs(){
  return crew.map((p,i)=>'<button class="flavour" style="--tone:'+p.color+'" data-flavour="'+i+'">'+art('pal'+i)+p.name+'</button>').join('');
}
$('flavours').innerHTML=tabs();
let active=-1,qty=1;
function setQty(n){
  qty=Math.max(1,n);$('qty').textContent=qty;$('less').disabled=qty===1;
  $('add').textContent='ADD '+qty+' TO BAG · ₹'+(prices[crew[active].id]*qty).toLocaleString('en-IN');
}
function select(i){
  if(active===i)return;
  active=i;
  const p=crew[active];
  $('food').style.setProperty('--flavor',p.color);
  $('poster').innerHTML=art('f'+i,'fresh')+art('f'+i,'side')+art('b'+i,'bottle')+art('pal'+i,'friend')+marks;
  $('poster').classList.remove('change');
  void $('poster').offsetWidth;
  $('poster').classList.add('change');
  const meter=Array.from({length:5},(_,j)=>'<path d="M15 3Q13 8 7 15C-5 36 34 36 23 15Z" transform="translate('+30*j+' 0)" fill="'+(j<p.sweet?'#fffaf0':'none')+'" stroke="#111" stroke-width="2"/>').join('');
  $('feature').innerHTML='<h2><svg viewBox="0 0 54 67"><use href="#rays"/></svg>'+p.name+'</h2><p>'+p.notes+'</p><div class="meter">SWEETNESS<svg viewBox="0 0 150 33" aria-hidden="true">'+meter+'</svg>'+p.sweet+'/5</div><div class="pairing">GOOD WITH<div>'+p.pair.map(drawPair).join('')+'</div></div>';
  all('#flavours button').forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  setQty(1);
}
$('more').onclick=()=>setQty(qty+1);
$('less').onclick=()=>setQty(qty-1);
$('add').onclick=()=>{change(crew[active].id,qty);setQty(1)};
let startTouch;
$('poster').addEventListener('touchstart',e=>{startTouch=e.touches[0]},{passive:true});
$('poster').addEventListener('touchend',e=>{
  if(!startTouch)return;
  const dx=e.changedTouches[0].clientX-startTouch.clientX;
  const dy=e.changedTouches[0].clientY-startTouch.clientY;
  if(Math.abs(dx)>42&&Math.abs(dx)>1.5*Math.abs(dy))choose((active+(dx<0?1:2))%3);
  startTouch=null;
},{passive:true});
function pinRange(){return $('food').offsetHeight-document.querySelector('.stage').offsetHeight}
function choose(i,go=false){
  select(i);
  const distance=pinRange();
  if(distance>5||go){
    const y=scrollY+$('food').getBoundingClientRect().top+Math.max(0,distance)*[.03,.5,.96][i];
    window.scrollTo({top:y,behavior:'instant'});
  }
}
$('flavours').onclick=e=>{
  const btn=e.target.closest('button');if(btn)choose(+btn.dataset.flavour);
};
function scrollState(){
  $('nav').classList.toggle('pinned',scrollY>70);
  const distance=pinRange();
  if(distance>5){
    const progress=-$('food').getBoundingClientRect().top/distance;
    select(progress<.29?0:progress<.7?1:2);
  }
}
let needFrame=false;
function queueScroll(){
  if(!needFrame)requestAnimationFrame(()=>{scrollState();needFrame=false});
  needFrame=true;
}
addEventListener('scroll',queueScroll,{passive:true});addEventListener('resize',queueScroll);
$('filter').innerHTML='<button data-flavour="-1">ALL NINE</button>'+tabs();
const photo=i=>'<span class="photo" style="background-position:'+([0,50,100][i%3])+'% '+([0,50,100][Math.floor(i/3)])+'%"></span>';
let currentDish;
function preview(i){
  if(currentDish===i)return;
  currentDish=i;const [title,time,tag]=recipes[i];
  $('preview').innerHTML=photo(i)+'<b><strong>'+time+'</strong> MIN</b><em>'+tag+'</em>';
  $('preview').setAttribute('aria-label','Open recipe for '+title);
  all('.dish').forEach(btn=>{
    const id=+btn.dataset.recipe;
    btn.classList.toggle('active',id===i);
    btn.querySelector('small').textContent=id===i?'MAKE IT →':recipes[id][1]+' MIN';
  });
}
function filterRecipes(n=-1){
  all('#filter button').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.flavour===n));
  $('dishes').innerHTML=recipes.map(([name,time],i)=>{
    const k=Math.floor(i/3);
    return n!==-1&&k!==n?'':'<button class="dish" data-recipe="'+i+'" style="--tone:'+crew[k].color+'"><span>'+name.toUpperCase()+'</span><small>'+time+' MIN</small></button>';
  }).join('');
  currentDish=-1;preview(Math.max(n*3,0));
}
function showRecipe(i){
  const [title,time,,ingredients,steps]=recipes[i],k=Math.floor(i/3);
  $('sheet').style.setProperty('--tone',crew[k].color);
  $('sheet').innerHTML=photo(i)+'<p>'+crew[k].name+' · '+time+' MIN</p><h2>'+title.toUpperCase()+'</h2><h3>YOU NEED</h3><ul>'+ingredients.map(x=>'<li>'+x+'</li>').join('')+'</ul><h3>MAKE IT</h3><ol>'+steps.map(x=>'<li>'+x+'</li>').join('')+'</ol><button class="cta">SHOP '+crew[k].name+' CRUSH →</button>';
  $('sheet').querySelector('button').onclick=()=>{$('recipe').close();choose(k,true)};
  openPanel('recipe');
}
$('filter').onclick=e=>{const b=e.target.closest('button');if(b)filterRecipes(+b.dataset.flavour)};
['pointerover','focusin','click'].forEach(event=>$('dishes').addEventListener(event,e=>{
  const b=e.target.closest('button');if(!b)return;
  preview(+b.dataset.recipe);
  if(event==='click')showRecipe(currentDish);
}));
$('preview').onclick=()=>showRecipe(currentDish);
$('signup').onsubmit=e=>{
  e.preventDefault();e.target.reset();$('reply').textContent='Demo only. No email was saved or sent.';
};
catalog();count();select(0);scrollState();filterRecipes();
