const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../static/weather.js'),'utf8');
function fixture(options={}){
 class Element{
  constructor(){this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.value='Pune';this.dataset={};}
  replaceChildren(...children){this.children=children;}
  append(...children){this.children.push(...children);}
 }
 const els=new Map(), by=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};
 let callbacks,requested=0,page,lang='en',languageChange;
 const requests=[];
 const forecast={current:{time:'2026-12-16T12:00',temperature_2m:25,relative_humidity_2m:70,wind_speed_10m:5},daily:{time:['2026-12-16'],rain_sum:[0],precipitation_probability_max:[5],temperature_2m_min:[20],temperature_2m_max:[30],wind_speed_10m_max:[8]},timezone:'Asia/Kolkata'};
 const navigator=options.unsupported?{}:{geolocation:{getCurrentPosition(ok,fail,opts){requested++;callbacks={ok,fail,opts};}}};
 const document={getElementById:by,querySelectorAll:()=>[],createElement:()=>new Element(),addEventListener:(event,cb)=>{languageChange=cb;}};
 const window={isSecureContext:!options.insecure,leafcareLanguage:()=>lang,showPage:p=>page=p};
 const fetch=async(url,opts)=>{requests.push({url,opts});return {ok:!options.weatherError,json:async()=>url.includes('geocoding-api')?{results:[{name:'Pune',latitude:18.52,longitude:73.85}]}:forecast};};
 vm.runInNewContext(source,{document,window,navigator,fetch,AbortController,URLSearchParams,setTimeout,clearTimeout,Number,Math});
 return {by,requests,get callbacks(){return callbacks;},get requested(){return requested;},get page(){return page;},setLanguage:l=>{lang=l;languageChange();}};
}
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 const f=fixture();
 assert.equal(f.requested,0,'no startup location request');
 assert.equal(f.requests.length,0,'no startup transfer');
 f.by('homeGps').onclick();
 assert.equal(f.page,'weather');assert.equal(f.requested,1);
 assert.equal(f.callbacks.opts.enableHighAccuracy,true);
 assert.equal(f.callbacks.opts.maximumAge,0);
 assert.equal(f.by('weatherGps').disabled,true);
 f.callbacks.ok({coords:{latitude:18.523456,longitude:73.856789,accuracy:14.2}});
 await flush();
 assert.equal(f.requests.length,1);
 const u=new URL(f.requests[0].url);
 assert.equal(u.hostname,'api.open-meteo.com');
 assert.equal(u.searchParams.get('latitude'),'18.52');
 assert.equal(u.searchParams.get('longitude'),'73.86');
 assert.equal(f.requests[0].opts.referrerPolicy,'no-referrer');
 assert.match(f.by('weatherGpsDetails').textContent,/18\.52346, 73\.85679.*14 m/);
 assert.equal(f.by('weatherResult').hidden,false);
 assert.equal(f.by('weatherGps').disabled,false);
 f.setLanguage('mr');assert.match(f.by('weatherGpsDetails').textContent,/अंदाजे/);
 f.by('weatherGpsClear').onclick();
 assert.equal(f.by('weatherGpsDetails').hidden,true);
 assert.equal(f.by('weatherGpsDetails').textContent,'');
 assert.equal(f.by('weatherResult').hidden,true);
 for(const [code,word] of [[1,/denied/],[2,/unavailable/],[3,/timed out/]]){
  const g=fixture();g.by('weatherGps').onclick();g.callbacks.fail({code});
  assert.match(g.by('weatherStatus').textContent,word);
  assert.equal(g.requests.length,0);
  assert.equal(g.by('weatherGps').disabled,false);
  await g.by('weatherSearch').onsubmit({preventDefault(){}});
  assert.equal(g.requests.length,1);
  assert.equal(new URL(g.requests[0].url).hostname,'geocoding-api.open-meteo.com');
 }
 const g=fixture();g.by('weatherGps').onclick();g.by('weatherGpsClear').onclick();
 g.callbacks.ok({coords:{latitude:18.5,longitude:73.8,accuracy:12}});await flush();
 assert.equal(g.requests.length,0,'late GPS callback ignored after clear');
 const manual=fixture();manual.by('weatherGps').onclick();await manual.by('weatherSearch').onsubmit({preventDefault(){}});
 manual.callbacks.ok({coords:{latitude:18.5,longitude:73.8,accuracy:12}});await flush();assert.equal(manual.requests.length,1,'manual search supersedes pending GPS');
 for(const opts of [{unsupported:true},{insecure:true}]){
  const h=fixture(opts);h.by('weatherGps').onclick();assert.match(h.by('weatherStatus').textContent,/HTTPS/);assert.equal(h.requests.length,0);
 }
 const invalid=fixture();invalid.by('weatherGps').onclick();invalid.callbacks.ok({coords:{latitude:95,longitude:0,accuracy:8}});assert.match(invalid.by('weatherStatus').textContent,/unavailable/);assert.equal(invalid.requests.length,0);
 const failed=fixture({weatherError:true});failed.by('weatherGps').onclick();failed.callbacks.ok({coords:{latitude:18.5,longitude:73.8,accuracy:12}});await flush();assert.match(failed.by('weatherStatus').textContent,/Weather service unavailable/);assert.equal(failed.by('weatherGpsDetails').hidden,false);
 console.log('GPS regression checks passed: explicit consent trigger, success, rounding, localization, denial, unavailable, timeout, manual search, cancel race, unsupported, invalid coordinates, weather failure.');
})().catch(e=>{console.error(e);process.exitCode=1;});
