/* Optional, explicit USB-serial soil pH probe connection.
 * Browser-only. No sensor readings or raw device data are uploaded.
 * Accepts calibrated pH messages such as {"ph":6.7} or "pH: 6.7".
 */
(() => {
  const connect=document.getElementById('soilSensorConnect');
  if(!connect)return;
  const byId=id=>document.getElementById(id);
  const disconnect=byId('soilSensorDisconnect');
  const use=byId('soilSensorUse');
  const supported=!!(navigator.serial&&window.isSecureContext);
  const messages={
    en:{unavailable:'Direct USB sensors need desktop Chrome/Edge over HTTPS. On unsupported devices, enter a tested pH reading manually.',idle:'No sensor connected.',connecting:'Choose your USB sensor in the browser dialog…',connected:'Sensor connected. Waiting for a calibrated pH reading…',reading:'Live sensor reading',stale:'No recent sensor reading. Check the probe and connection.',invalid:'The sensor is sending data, but no valid pH reading was found. Expected {"ph":6.7} or pH: 6.7.',error:'Sensor connection failed. Check the USB cable, port permissions, and other serial-monitor apps.',disconnected:'Sensor disconnected.',connect:'Connect USB sensor',disconnect:'Disconnect',use:'Use reading',prompt:'To measure pH, use a calibrated soil pH sensor with an ESP32/Arduino. Connect by USB, then choose its serial port.',calibration:'Calibrate your pH sensor with pH 7 and 4 buffer solutions before taking readings. Use a soil-water slurry if required by your probe.'},
    hi:{unavailable:'USB सेंसर के लिए HTTPS पर डेस्कटॉप Chrome/Edge चाहिए। दूसरे उपकरणों पर जाँची हुई pH रीडिंग खुद भरें।',idle:'कोई सेंसर जुड़ा नहीं है।',connecting:'ब्राउज़र की सूची में अपना USB सेंसर चुनें…',connected:'सेंसर जुड़ गया। कैलिब्रेट की गई pH रीडिंग का इंतजार है…',reading:'सेंसर की लाइव रीडिंग',stale:'हाल की सेंसर रीडिंग नहीं मिली। सेंसर और कनेक्शन जाँचें।',invalid:'सेंसर से सही pH डेटा नहीं मिला। {"ph":6.7} या pH: 6.7 भेजें।',error:'सेंसर कनेक्शन असफल। USB केबल, अनुमति और Serial Monitor की जाँच करें।',disconnected:'सेंसर डिस्कनेक्ट हो गया।',connect:'USB सेंसर जोड़ें',disconnect:'डिस्कनेक्ट',use:'रीडिंग उपयोग करें',prompt:'कैलिब्रेटेड मिट्टी pH सेंसर ESP32/Arduino से जोड़ें। USB पोर्ट चुनें।',calibration:'रीडिंग से पहले pH 7 और pH 4 बफर से सेंसर कैलिब्रेट करें। आपके प्रोब को मिट्टी-पानी के घोल की जरूरत हो सकती है।'},
    mr:{unavailable:'USB सेन्सरसाठी HTTPS वर डेस्कटॉप Chrome/Edge आवश्यक आहे. इतर उपकरणांवर तपासलेली pH रीडिंग स्वतः भरा.',idle:'सेन्सर जोडलेला नाही.',connecting:'ब्राउझरमधून तुमचा USB सेन्सर निवडा…',connected:'सेन्सर जोडला. कॅलिब्रेट केलेल्या pH रीडिंगची प्रतीक्षा…',reading:'सेन्सरची थेट रीडिंग',stale:'अलीकडची रीडिंग मिळाली नाही. सेन्सर आणि जोडणी तपासा.',invalid:'सेन्सरकडून योग्य pH डेटा मिळाला नाही. {"ph":6.7} किंवा pH: 6.7 पाठवा.',error:'सेन्सर जोडता आला नाही. USB केबल, परवानगी आणि Serial Monitor तपासा.',disconnected:'सेन्सर डिस्कनेक्ट झाला.',connect:'USB सेन्सर जोडा',disconnect:'डिस्कनेक्ट',use:'रीडिंग वापरा',prompt:'कॅलिब्रेट केलेला मातीचा pH सेन्सर ESP32/Arduino शी जोडून USB पोर्ट निवडा.',calibration:'मोजण्याआधी pH 7 आणि pH 4 बफर द्रावणांनी सेन्सर कॅलिब्रेट करा. काही प्रोबसाठी माती-पाण्याचे मिश्रण आवश्यक असते.'}
  };
  const lang=()=>messages[window.leafcareLanguage?.()]||messages.en;
  let port=null,reader=null,reading=null,lastAt=0,closing=false,connected=false;
  let buffer='',readTask=null,timeoutCheck=null,lineCount=0;
  function setStatus(key){const el=byId('soilSensorStatus');el.dataset.status=key;el.textContent=lang()[key]||key;}
  function updateUI(){
    connect.disabled=!supported||!!port;
    disconnect.disabled=!port;
    use.disabled=!connected||reading===null||Date.now()-lastAt>12000;
    byId('soilSensorLive').textContent=reading===null?'—':reading.toFixed(2);
    connect.textContent=lang().connect;
    disconnect.textContent=lang().disconnect;
    use.textContent=lang().use;
    byId('soilSensorHelp').textContent=supported?lang().prompt:lang().unavailable;
    byId('soilSensorCalibration').textContent=lang().calibration;
  }
  function parse(line){
    const clean=line.trim().slice(0,256);
    if(!clean)return null;
    let value;
    if(clean[0]==='{'){
      try{const obj=JSON.parse(clean);if(!obj||Array.isArray(obj)||typeof obj!=='object')return null;
        value=obj.ph??obj.pH??obj.PH;
        // A flag from device marks uncalibrated measurements as not ready.
        if(obj.calibrated===false||obj.valid===false)return null;
      }catch(_){return null;}
    }else{
      const match=/^\s*pH\s*[:=]\s*([+]?(?:\d+(?:\.\d*)?|\.\d+))\s*$/i.exec(clean);
      if(!match)return null;
      value=Number(match[1]);
    }
    if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>14)return null;
    return value;
  }
  function receive(line){
    const value=parse(line);
    if(value===null){
      lineCount++;
      if(lineCount===8&&!reading)setStatus('invalid');
      return;
    }
    lineCount=0;reading=value;lastAt=Date.now();
    byId('soilSensorLive').textContent=value.toFixed(2);
    setStatus('reading');updateUI();
  }
  async function readLoop(openPort){
    const textDecoder=new TextDecoder();
    try{
      while(port===openPort&&openPort.readable&&!closing){
        const active=openPort.readable.getReader();
        reader=active;
        try{
          while(!closing&&port===openPort){
            const {value,done}=await active.read();
            if(done)break;
            buffer+=textDecoder.decode(value,{stream:true});
            if(buffer.length>4096){buffer=buffer.slice(-512);}
            let cut;while((cut=buffer.indexOf('\n'))!==-1){
              const line=buffer.slice(0,cut).replace(/\r/g,'');
              buffer=buffer.slice(cut+1);
              receive(line);
            }
          }
        }finally{
          reader=null;active.releaseLock();
        }
        if(!openPort.readable)break;
        // A transient read error should not create a busy loop.
        break;
      }
    }catch(e){if(!closing)console.warn('LeafCare sensor serial read stopped:',e?.name||'read error');}
    finally{if(port===openPort)await closePort('disconnected',true);}
  }
  async function closePort(status='disconnected',fromReader=false){
    if(closing)return;
    closing=true;
    if(timeoutCheck){clearInterval(timeoutCheck);timeoutCheck=null;}
    const currentPort=port;port=null;connected=false;
    try{if(reader)await reader.cancel();}catch(_){}
    try{if(readTask&&!fromReader)await readTask;}catch(_){} // avoid awaiting the current read task
    try{if(currentPort)await currentPort.close();}catch(_){}
    reader=null;readTask=null;buffer='';reading=null;lastAt=0;lineCount=0;
    closing=false;setStatus(status);updateUI();
  }
  connect.addEventListener('click',async()=>{
    if(!supported||port)return;
    setStatus('connecting');
    try{
      const chosen=await navigator.serial.requestPort();
      port=chosen;closing=false;buffer='';reading=null;lastAt=0;
      await port.open({baudRate:115200});
      connected=true;setStatus('connected');updateUI();
      timeoutCheck=setInterval(()=>{
        if(connected&&(!lastAt||Date.now()-lastAt>12000)){
          if(lastAt)setStatus('stale');
          updateUI();
        }
      },1500);
      readTask=readLoop(chosen);
    }catch(e){
      if(e?.name==='NotFoundError'){setStatus('idle');updateUI();return;}
      console.warn('LeafCare sensor USB connection:',e?.name||'connection error');
      await closePort('error');
    }
  });
  disconnect.addEventListener('click',()=>{void closePort();});
  use.addEventListener('click',()=>{
    if(!connected||reading===null||Date.now()-lastAt>12000)return;
    byId('soilPhValue').value=reading.toFixed(2);
    byId('soilSource').value='device';
    byId('soilPhForm').requestSubmit();
  });
  navigator.serial?.addEventListener?.('disconnect',event=>{
    if(port&&(event.port===port||event.target===port))void closePort();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateUI();});
  window.addEventListener('pagehide',()=>{if(port)void closePort();});
  document.addEventListener('leafcare:languagechange',()=>{
    const key=byId('soilSensorStatus').dataset.status||'idle';
    setStatus(key);updateUI();
  });
  setStatus(supported?'idle':'unavailable');updateUI();
})();
