const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('static/app.js','utf8').split('const $ = id =>')[0];
const calls=[], timers=[];
const context=vm.createContext({window:{speechSynthesis:{getVoices:()=>[],speak:u=>calls.push(u),cancel:()=>{}}},SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout:()=>{}});
vm.runInContext(source,context);
const segments=context.leafcareSpeechSegments('Soil pH is 6.5. Check the roots.\nIs the soil wet?','en');
assert.equal(segments.length,3);
assert.equal(segments[0].text,'Soil P H is 6.5.');
assert.equal(segments[2].text,'Is the soil wet?');
assert.ok(segments[0].pause>0);
assert.equal(context.leafcareSpeechSegments('माती तपासा. पाणी देऊ नका.','mr').length,2);
assert.equal(context.leafcareSpeechSegments('मिट्टी जाँचें। पानी दें।','hi').length,2);
const voices=[{lang:'en-US',name:'Natural'},{lang:'en-IN',name:'Standard'},{lang:'en-IN',name:'Natural'},{lang:'hi-IN',name:'Hindi'}];
assert.equal(context.leafcareVoices('en-IN',voices)[0],voices[2]);
assert.equal(context.leafcareVoices('mr-IN',voices).length,0);
let ended=0;
const player=context.leafcareSpeechPlayer('First. Second.',{voice:voices[2],locale:'en-IN',onEnd:()=>ended++});
player.start();assert.equal(calls.length,1);calls[0].onend();assert.equal(timers.length,1);assert.ok(timers[0].ms>0);timers[0].fn();assert.equal(calls.length,2);calls[1].onend();assert.equal(ended,1);
const cancelled=context.leafcareSpeechPlayer('First. Second.',{voice:voices[2],locale:'en-IN'});
cancelled.start();calls[2].onend();cancelled.cancel();timers[1].fn();assert.equal(calls.length,3);
const paragraph=context.leafcareSpeechSegments('First thought.\n\nNext thought.','en');
assert.equal(paragraph[0].pause,360);
assert.equal(context.leafcareAutoVoiceMode('allow','groq'),'online');
assert.equal(context.leafcareAutoVoiceMode('allow','azure'),'online');
assert.equal(context.leafcareAutoVoiceMode('unset','groq'),'device');
assert.equal(context.leafcareAutoVoiceMode('device','azure'),'device');
assert.equal(context.leafcareAutoVoiceMode('allow',null),'device');
console.log('Voice segmentation, locale selection, pauses, cancellation and automatic selection passed.');

const longText='One complete sentence. '.repeat(120).trim();
const parts=context.voiceParts(longText);
assert.ok(parts.length>1 && parts.every(p=>p.length<=900));
assert.equal(parts.join(' '),longText);
const js=fs.readFileSync('static/app.js','utf8');
const start=js.indexOf("document.addEventListener('leafcare:languagechange', () => {");
const elements={resultContent:{hidden:false},resultDisease:{},adviceText:{textContent:'original'}};
let refreshed=false;
vm.runInNewContext(js.slice(start,js.indexOf('\n});',start)+4),{
 document:{addEventListener:(name,fn)=>fn(),querySelectorAll:()=>[]},
 window:{leafcareLanguage:()=> 'mr'},pendingIdentification:null,
 spokenScan:{crop:'Tomato',health_status:'Healthy',advice_i18n:{mr:'मराठी सूचना'}},
 $:id=>elements[id],renderDetectedPlant(){},renderVisualSigns(){},updateDashboard(){},renderHistory(){},
 renderFertilizerGuide(){refreshed=true;}
});
assert.equal(elements.adviceText.textContent,'मराठी सूचना');
assert.ok(refreshed);
