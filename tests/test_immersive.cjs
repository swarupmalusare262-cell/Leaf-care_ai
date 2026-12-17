const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('static/immersive.js','utf8');
class Element {
  constructor(){this.listeners={};this.dataset={};this.style={setProperty(){}};this.attributes={};this.open=false;this.value='en';}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  emit(name,event={}){for(const f of this.listeners[name]||[])f(event);}
  setAttribute(name,v){this.attributes[name]=v;}
  getBoundingClientRect(){return {width:720,height:400,left:0,top:0,right:720,bottom:400};}
  focus(){focused=this;}
  showModal(){this.open=true;}
  close(){this.open=false;this.emit('close');}
  setPointerCapture(){}
  querySelector(){return new Element();}
}
let focused;
for(const reduced of [false,true]){
 const ids=['lcLeafDialog','lcOpenLeaf','lcLeafCanvas','lcCloseLeaf','lcAutoLeaf','lcResetLeaf','languagePicker','lcLeafFallback','lcDashboardLeaf'];
 const els=Object.fromEntries(ids.map(id=>[id,new Element()]));
 const canvas=els.lcLeafCanvas,dialog=els.lcLeafDialog,rotate=new Element(),moves=[];
 const ctx={setTransform(){},clearRect(){moves.length=0;},save(){},restore(){},translate(){},scale(){},createRadialGradient(){return {addColorStop(){}};},beginPath(){},arc(){},fill(){},stroke(){},closePath(){},moveTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y));moves.push([x,y]);},lineTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y));}};
 canvas.getContext=()=>ctx;
 els.lcDashboardLeaf.getContext=()=>ctx;
 rotate.dataset.lcRotate='.35,0';dialog.querySelectorAll=()=>[rotate];
 els.lcOpenLeaf.dataset.lcWord='0';
 const doc=new Element();doc.hidden=false;doc.querySelectorAll=s=>s==='[data-lc-word]'?[els.lcOpenLeaf]:[];doc.getElementById=id=>els[id];
 const media=new Element();media.matches=reduced;
 const win=new Element();let serial=0,frames=new Map();
 vm.runInNewContext(source,{document:doc,window:win,matchMedia:()=>media,devicePixelRatio:1,performance:{now:()=>0},requestAnimationFrame:f=>{frames.set(++serial,f);return serial;},cancelAnimationFrame:id=>frames.delete(id)});
 assert.equal(els.lcOpenLeaf.textContent,'Explore 3D leaf');
 const [previewKey,previewDraw]=frames.entries().next().value;frames.delete(previewKey);previewDraw(0);
 assert.ok(moves.length>1000,'dashboard renders its own 3D preview before opening the dialog');
 els.lcOpenLeaf.emit('click');assert.equal(dialog.open,true);assert.ok(moves.length>1000);
 const initial=JSON.stringify(moves);
 rotate.emit('click');assert.notEqual(JSON.stringify(moves),initial);
 els.lcResetLeaf.emit('click');assert.equal(JSON.stringify(moves),initial);
 canvas.emit('keydown',{key:'ArrowLeft',preventDefault(){}});assert.notEqual(JSON.stringify(moves),initial);
 els.languagePicker.value='mr';els.languagePicker.emit('change');assert.equal(els.lcOpenLeaf.textContent,'3D पान पहा');
 els.lcAutoLeaf.emit('click');assert.equal(els.lcAutoLeaf.attributes['aria-pressed'],String(!reduced));
 if(!reduced){assert.ok(frames.size);const [key,fn]=frames.entries().next().value;frames.delete(key);fn(40);assert.ok(frames.size);}
 doc.hidden=true;doc.emit('visibilitychange');assert.equal(frames.size,0);
 els.lcCloseLeaf.emit('click');assert.equal(dialog.open,false);assert.equal(frames.size,0);assert.equal(focused,els.lcOpenLeaf);
}
console.log('3D mesh rendering, rotation, keyboard controls, reset, language changes, motion preference, visibility and close passed.');
