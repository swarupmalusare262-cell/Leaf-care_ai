const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('static/landing.js','utf8');
class El{
 constructor({id='',text='',key='',controls='',top=0}={}){this.id=id;this.textContent=text;this.dataset={lp:key};this.hidden=false;this.value='en';this.controls=controls;this.attributes={};this.listeners={};this.top=top;const classes=new Set();this.classList={toggle:(s,v)=>v?classes.add(s):classes.delete(s),add:s=>classes.add(s),remove:s=>classes.delete(s),contains:s=>classes.has(s)};}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
 emit(name,event={}){for(const fn of this.listeners[name]||[])fn(event);}
 setAttribute(k,v){this.attributes[k]=v;}
 getAttribute(k){return k==='aria-controls'?this.controls:this.attributes[k];}
 getBoundingClientRect(){return {top:this.top};}
}
const picker=new El({id:'languagePicker'}),hero=new El({key:'heroOne',text:'See your crops'}),cta=new El({key:'getStarted',text:'Get started'});
const scan=new El({controls:'scan'}),soil=new El({controls:'soil'}),scanPanel=new El({id:'scan'}),soilPanel=new El({id:'soil'});soilPanel.hidden=true;
const reveal=new El({top:1400}),media=new El();media.matches=false;
const listeners={}, events=[];let saved='en';let intersectionHandler;let observed=[];
const document={documentElement:{lang:'en'},getElementById:(id)=>id==='languagePicker'?picker:null,
 querySelectorAll:(selector)=>({'[data-lp]':[hero,cta],'[data-tool]':[scan,soil],'.lp-tool-panel':[scanPanel,soilPanel],'.lp-reveal':[reveal]})[selector]||[],
 dispatchEvent:e=>events.push(e),addEventListener:(k,f)=>listeners[k]=f};
const window={};
class IO{constructor(fn){intersectionHandler=fn;}observe(el){observed.push(el);}unobserve(el){observed=observed.filter(x=>x!==el);}disconnect(){observed=[];}}
vm.runInNewContext(source,{window,document,localStorage:{getItem:()=>saved,setItem:(k,v)=>saved=v},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},matchMedia:()=>media,innerHeight:800,IntersectionObserver:IO});
assert.equal(hero.textContent,'See your crops');
soil.emit('click');assert.equal(scanPanel.hidden,true);assert.equal(soilPanel.hidden,false);assert.equal(soil.attributes['aria-pressed'],'true');assert.equal(scan.attributes['aria-pressed'],'false');
scan.emit('click');assert.equal(scanPanel.hidden,false);assert.equal(soilPanel.hidden,true);
picker.value='mr';picker.emit('change');assert.equal(document.documentElement.lang,'mr');assert.equal(saved,'mr');assert.notEqual(hero.textContent,'See your crops');assert.equal(window.leafcareLanguage(),'mr');
assert.equal(events.at(-1).type,'leafcare:languagechange');
picker.value='en';picker.emit('change');assert.equal(hero.textContent,'See your crops');
assert.equal(reveal.classList.contains('lp-pending'),true);intersectionHandler([{target:reveal,isIntersecting:true}]);assert.equal(reveal.classList.contains('lp-pending'),false);
media.matches=true;media.emit('change');assert.equal(reveal.classList.contains('lp-pending'),false);assert.equal(observed.length,0);
console.log('Landing tool panels, accessible states, multilingual labels, persisted locale and scroll reveal passed.');


// Cinematic scroll rendering is progressive and respects motion preferences.
{
  const raw=fs.readFileSync('static/cinema.js','utf8');
  const scene=new El(), vars={};
  scene.style={setProperty:(k,v)=>vars[k]=v};
  scene.getBoundingClientRect=()=>({top:scene.top,left:0,width:1440,height:800});
  const motion=new El(),pointer=new El();motion.matches=false;pointer.matches=true;
  let queued=null;
  const viewport={innerHeight:900,innerWidth:1440,listeners:{},addEventListener(k,fn){this.listeners[k]=fn;}};
  vm.runInNewContext(raw,{document:{querySelectorAll:()=>[scene]},window:viewport,
    matchMedia:q=>q.includes('prefers-reduced-motion')?motion:pointer,
    requestAnimationFrame:fn=>{queued=fn;return 1;}});
  const frame=()=>{const fn=queued;queued=null;fn();};
  frame();const initial=Number(vars['--cinema-scroll']);
  scene.top=-400;viewport.listeners.scroll();frame();
  assert.ok(Number(vars['--cinema-scroll'])>initial);
  scene.emit('pointermove',{pointerType:'mouse',clientX:1100,clientY:200});frame();
  assert.ok(parseFloat(vars['--cinema-pointer-x'])>0);
  motion.matches=true;motion.emit('change');frame();
  assert.equal(vars['--cinema-scroll'],'0');
  assert.equal(vars['--cinema-drift'],'0.00px');
  assert.equal(vars['--cinema-pointer-x'],'0.00px');
  console.log('Cinematic scroll, pointer depth, and reduced-motion fallback passed.');
}
