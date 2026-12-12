(() => {
  const $ = id => document.getElementById(id);
  if (!$('robot')) return;
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  let state = {}, busy = false, actionBusy = false, photoTime = null, photoUrl = null;
  const text = (id, value) => {$(id).textContent = value;};
  async function api(path, options = {}) {
    const response = await fetch('/api/robot/' + path, {
      ...options, cache:'no-store',
      headers:{'X-CSRFToken':csrf, ...(options.headers||{})}
    });
    if (!response.ok) {
      let msg = 'Request failed ('+response.status+').';
      try {msg = (await response.json()).error || msg;} catch (_) {}
      throw new Error(msg);
    }
    return response.json();
  }
  const number = (value, digits=1) => Number.isFinite(value) ? value.toFixed(digits) : '—';
  const time = value => Number.isFinite(value) ? new Date(value*1000).toLocaleString() : '—';
  const onOff = value => typeof value === 'boolean' ? (value?'ON':'OFF') : '—';
  function clearPhoto(){
    if(photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl=null; photoTime=null;
    $('robotImage').removeAttribute('src'); $('robotImage').hidden=true;
    $('robotCameraEmpty').hidden=false; $('robotAnalyze').disabled=true;
  }
  async function refreshPhoto(at) {
    if (!at) {clearPhoto();return;}
    if (at === photoTime) return;
    const response=await fetch('/api/robot/image?at='+encodeURIComponent(at), {cache:'no-store'});
    if (!response.ok) throw new Error('Could not load camera snapshot.');
    const blob=await response.blob();
    if(photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl=URL.createObjectURL(blob);photoTime=at;
    $('robotImage').src=photoUrl;$('robotImage').hidden=false;
    $('robotCameraEmpty').hidden=true;$('robotAnalyze').disabled=false;
  }
  function render(data){
    state=data;const r=data.reading||{},fresh=data.online===true;
    text('robotStatus',!data.paired?'Not paired':fresh?'Online · receiving telemetry':'Offline / awaiting telemetry');
    $('robotStatus').dataset.online=String(fresh);
    text('robotSeen',data.last_seen?'Last received: '+time(data.last_seen):'');
    $('robotUnpair').disabled=!data.paired||actionBusy;
    text('robotPH',number(r.soil_ph,2));
    text('robotMoisture',Number.isFinite(r.moisture_percent)?number(r.moisture_percent)+'%':'—');
    text('robotPHNote',r.ph_calibrated?(fresh?'Calibrated reading':'Last reported; stale'):'No calibrated pH reading');
    text('robotMoistureNote',r.moisture_calibrated?(fresh?'Relative calibrated index, not VWC':'Last reported; stale'):'No calibrated moisture reading');
    const report = v => fresh?onOff(v):(typeof v==='boolean'?'Last: '+onOff(v):'—');
    text('robotWater',report(r.water_pump));text('robotFeed',report(r.fertilizer_pump));
    text('robotAuto',typeof r.auto_irrigation==='boolean'?(r.auto_irrigation?'Local auto mode enabled':'Local auto mode disabled'):'Local automation only');
    text('robotWaterCount',Number.isInteger(r.water_cycles)?r.water_cycles+' activations since controller boot':'');
    text('robotFeedCount',Number.isInteger(r.feed_cycles)?r.feed_cycles+' activations since controller boot · local plan only':'Approved local plan only');
    text('robotArm',report(r.armed));text('robotTank',typeof r.tank_ok==='boolean'?(fresh?'':'Last: ')+(r.tank_ok?'Ready':'Blocked'):'—');
    text('robotThreshold',Number.isFinite(r.moisture_threshold)?number(r.moisture_threshold)+'% relative':'Not set');
    let advice='No live control recommendation without fresh, calibrated data.';
    if(fresh&&r.moisture_calibrated&&Number.isFinite(r.moisture_percent)&&Number.isFinite(r.moisture_threshold)){
      advice=r.moisture_percent<r.moisture_threshold?'Below your calibrated irrigation trigger. Local interlocks and limits determine whether watering may start.':'At or above your configured trigger. No dry-soil trigger.';
      if(!r.armed||!r.tank_ok) advice+=' Hardware reports an interlock is not ready.';
    }
    text('robotAdvice',advice);
    text('robotCameraTime',data.image_at?'Snapshot received: '+time(data.image_at)+' (not continuous video)':'No camera snapshot received.');
    const rows=$('robotRows');rows.replaceChildren();
    for(const row of [...(data.history||[])].reverse()){
      const tr=document.createElement('tr');
      for(const value of [time(row.at),number(row.soil_ph,2),Number.isFinite(row.moisture_percent)?number(row.moisture_percent)+'%':'—',onOff(row.water_pump),onOff(row.fertilizer_pump)]){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      rows.append(tr);
    }
    if(!rows.children.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=5;td.textContent='No readings yet.';tr.append(td);rows.append(tr);}
  }
  let lastScanAt=0, lastScannedPhoto=null, scanBusy=false, generation=0;
  function resetScreening(){
    generation++;lastScanAt=0;lastScannedPhoto=null;
    $('robotAutoScan').checked=false;$('robotScanResult').hidden=true;
    text('robotScanStatus','Automatic screening is off.');
  }
  async function screenSnapshot(){
    const crop=$('robotCrop').value, at=photoTime;
    if(!crop||!$('robotAutoScan').checked||!state.online||!at||!photoUrl||
       scanBusy||lastScannedPhoto===at||Date.now()-lastScanAt<300000||
       Date.now()/1000-at>180||document.hidden||!$('robot').classList.contains('active-page'))return;
    if(typeof isAnalyzing!=='undefined'&&isAnalyzing)return;
    const gen=generation, url=photoUrl;
    scanBusy=true;lastScanAt=Date.now();lastScannedPhoto=at;
    text('robotScanStatus','Screening snapshot…');
    try{
      const photo=await (await fetch(url)).blob();
      const form=new FormData();
      form.append('image',photo,'robot-plant.jpg');form.append('crop',crop);
      form.append('season','Unspecified');form.append('field_conditions','Unspecified');
      form.append('language',window.leafcareLanguage?.()||'en');
      const response=await fetch('/api/analyze',{method:'POST',headers:{'X-CSRFToken':csrf},body:form});
      const result=await response.json();
      if(!response.ok||!result.scan)throw new Error(result.error||'Screening unavailable.');
      if(typeof scans!=='undefined'&&Array.isArray(scans)){scans.unshift(result.scan);if(typeof updateDashboard==='function')updateDashboard();}
      if(gen!==generation)return;
      text('robotScanDisease',result.disease+' · '+result.health_status);
      text('robotScanAdvice',result.advice||'No guidance returned.');
      text('robotScanTime','Photo received: '+time(at)+' · Crop: '+crop);
      $('robotScanResult').hidden=false;text('robotScanStatus','Screening saved to your scan history.');
    }catch(e){if(gen===generation)text('robotScanStatus',e.message+' Next eligible snapshot can be screened after the cooldown.');}
    finally{scanBusy=false;}
  }
  $('robotAutoScan').addEventListener('change',()=>{
    if($('robotAutoScan').checked&&!$('robotCrop').value){$('robotAutoScan').checked=false;text('robotScanStatus','Select the actual crop first.');return;}
    generation++;
    text('robotScanStatus',$('robotAutoScan').checked?'Automatic screening enabled for this open page.':'Automatic screening is off.');
    if($('robotAutoScan').checked)void screenSnapshot();
  });
  $('robotCrop').addEventListener('change',()=>{resetScreening();});
  async function refresh(){
    if(busy||actionBusy||document.hidden||!$('robot').classList.contains('active-page'))return;
    busy=true;
    try{const data=await api('status');render(data);await refreshPhoto(data.image_at);void screenSnapshot();}
    catch(e){text('robotStatus','Connection unavailable. Displayed readings may be stale.');$('robotStatus').dataset.online='false';text('robotMessage',e.message);}
    finally{busy=false;}
  }
  async function action(kind){
    if(actionBusy||busy)return;
    const prompt=kind==='pair'?'Create or rotate the device key? This disconnects the old key and clears its stored robot readings and photo. Local hardware is NOT stopped by rotating the key.':'Unpair and delete robot data? This does NOT stop the local robot. Use its physical stop first.';
    if(!window.confirm(prompt))return;
    actionBusy=true;$('robotPair').disabled=true;$('robotUnpair').disabled=true;
    try{
      const data=await api(kind,{method:'POST'});resetScreening();clearPhoto();$('robotKey').value=data.token||'';$('robotKeyBox').hidden=!data.token;
      text('robotMessage',data.token?'Copy this one-time device key to the robot securely.':'Robot unpaired; stored data deleted.');
    }catch(e){text('robotMessage',e.message);}
    finally{actionBusy=false;$('robotPair').disabled=false;await refresh();}
  }
  $('robotPair').onclick=()=>action('pair');$('robotUnpair').onclick=()=>action('unpair');
  $('robotCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('robotKey').value);text('robotMessage','Key copied. Keep it private.');}catch(_){$('robotKey').select();text('robotMessage','Copy the selected key manually.');}};
  $('robotAnalyze').onclick=async()=>{
    if(!photoUrl)return;
    try{
      if(scanBusy||(typeof isAnalyzing!=='undefined'&&isAnalyzing))throw new Error('Wait for the current scan to finish.');
      const response=await fetch(photoUrl);const blob=await response.blob();
      if(typeof setFile!=='function'||typeof showPage!=='function')throw new Error('Scanner unavailable.');
      setFile(new File([blob],'robot-plant.jpg',{type:'image/jpeg'}));
      showPage('scanner');if(typeof toast==='function')toast('Robot photo loaded. Select the crop and analyze.');
    }catch(e){text('robotMessage',e.message);}
  };
  new MutationObserver(()=>{if($('robot').classList.contains('active-page'))void refresh();else{generation++;$('robotAutoScan').checked=false;text('robotScanStatus','Automatic screening is off.');$('robotKey').value='';$('robotKeyBox').hidden=true;}}).observe($('robot'),{attributes:true,attributeFilter:['class']});
  setInterval(refresh,10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
  window.addEventListener('pagehide',()=>{clearPhoto();$('robotKey').value='';});
  void refresh();
})();