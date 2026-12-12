/* LeafCare AI irrigation-water pH monitor.
 * Manual values and explicitly calibrated USB-sensor measurements only.
 * FAO general irrigation-water normal pH interval: 6.5–8.4.
 * pH alone NEVER proves irrigation suitability; EC, SAR and other tests matter.
 * Browser/session only: no water readings are uploaded or persisted.
 */
(() => {
  'use strict';
  const form = document.getElementById('waterPhForm');
  if (!form) return;
  const el = id => document.getElementById(id);
  const serialSupported = !!(navigator.serial && window.isSecureContext);
  const REFERENCE = {low: 6.5, high: 8.4};
  const MAX_SAMPLES = 12;
  const MAX_AGE_MS = 12000;
  const translations = {
    en: {
      soilTab:'Soil pH Checker', waterTab:'Water pH Monitor', home:'Water pH Monitor',
      eyebrow:'IRRIGATION WATER · TESTED READINGS', title:'Water pH Monitor',
      intro:'Measure irrigation water with a calibrated water-rated pH meter, kit or laboratory test. Use a compatible USB sensor for live readings.',
      manualTitle:'Measure irrigation water pH', private:'Readings stay in this browser session and are not sent to the server.',
      waterSource:'Water source', readingMethod:'How was the water tested?', measured:'Measured water pH',
      check:'Check water pH', clear:'Clear',
      usbTitle:'Live USB water pH sensor',
      usbIntro:'For calibrated water-rated pH probes connected through ESP32 / Arduino (115200 baud).',
      liveLabel:'Live calibrated reading', connect:'Connect water sensor', use:'Use reading', disconnect:'Disconnect',
      calibration:'Use a water-compatible electrode. Calibrate with fresh pH 7 and 4 buffers; rinse between samples. Disconnect any soil sensor before connecting the same USB port here.',
      setup:'USB sensor format and setup',
      setupInfo:'In desktop Chrome/Edge over HTTPS, select your ESP32/Arduino USB port. The device must send one JSON line such as {"ph":7.2,"calibrated":true} at 115200 baud. Optional "sample_type":"water" is accepted. Never immerse a non-waterproof soil probe.',
      hardware:'ESP32 example firmware',
      resultTitle:'Water pH interpretation',rangeLabel:'FAO normal irrigation-water pH range',
      interpretationTitle:'Recommended next steps',empty:'Enter a measured water pH or connect your sensor to see a result.',
      caution:'pH alone cannot establish irrigation suitability. Request a water test for electrical conductivity (EC), salinity, sodium/SAR, alkalinity and relevant contaminants. Do not add acids or chemicals based only on pH.',
      trendTitle:'Live session monitor',clearTrend:'Clear readings',
      trendIntro:'Latest 12 calibrated USB readings from this session; not stored after leaving this page.',
      count:'Samples',average:'Average',minimum:'Minimum',maximum:'Maximum',noSamples:'No live sensor readings yet.',
      borewell:'Borewell / Well',canal:'Canal / River',pond:'Pond / Reservoir',tank:'Storage tank',rain:'Rainwater',other:'Other source',
      meter:'Calibrated water pH meter',kit:'Water pH test kit',lab:'Laboratory report',usb:'Calibrated USB water pH probe',
      acid:'Acidic water',neutral:'Neutral water',alkaline:'Alkaline water',normal:'Within the normal reference interval',low:'Below the normal reference interval',high:'Above the normal reference interval',
      normalTip:'The measured water pH is within the FAO normal interval. This does not confirm safe irrigation water; other water-quality tests are still needed.',
      lowTip:'The water pH is below the general irrigation-water reference interval. Repeat the measurement with a calibrated meter and consider a laboratory water-quality test before irrigation decisions.',
      highTip:'The water pH is above the general reference interval. Check alkalinity, bicarbonates, salinity and sodium with a water-quality laboratory. Do not add acid without professional guidance.',
      extremeTip:'This is an unusual irrigation-water pH reading. Check calibration, rinse the probe and retest; obtain a laboratory confirmation before action.',
      inputError:'Enter a valid measured water pH from 0 to 14.',
      idle:'No water sensor connected.',unavailable:'Live USB monitoring requires desktop Chrome/Edge over HTTPS. You can still enter a pH reading manually.',
      connecting:'Select your calibrated water pH sensor in the browser’s USB device dialog…',
      connected:'Sensor connected. Waiting for calibrated water readings…',
      reading:'Calibrated water pH reading received.',stale:'No recent sensor reading. Check power, probe, cable and calibration.',
      invalid:'No valid calibrated water pH reading. Expected JSON such as {"ph":7.2,"calibrated":true}.',
      disconnected:'Water sensor disconnected.',connectionError:'USB connection failed. Check serial permissions, cable and close the soil sensor/Serial Monitor first.',
      sourceLabel:'Source'
    },
    hi: {
      soilTab:'मिट्टी pH जाँच',waterTab:'पानी pH मॉनिटर',home:'पानी pH मॉनिटर',
      eyebrow:'सिंचाई का पानी · मापी गई रीडिंग',title:'पानी pH मॉनिटर',
      intro:'कैलिब्रेटेड वॉटर pH मीटर, टेस्ट किट या प्रयोगशाला से सिंचाई के पानी का pH मापें। USB सेंसर से लाइव रीडिंग भी देखें।',
      manualTitle:'सिंचाई के पानी का pH जाँचें',private:'रीडिंग केवल इस ब्राउज़र सत्र में रहती है, सर्वर पर नहीं भेजी जाती।',
      waterSource:'पानी का स्रोत',readingMethod:'पानी की जाँच कैसे की?',measured:'मापा गया पानी का pH',
      check:'पानी का pH जाँचें',clear:'साफ़ करें',
      usbTitle:'लाइव USB पानी pH सेंसर',usbIntro:'ESP32 / Arduino से जुड़ा कैलिब्रेटेड वॉटर-रेटेड pH प्रोब (115200 बॉड)।',
      liveLabel:'लाइव कैलिब्रेटेड रीडिंग',connect:'वॉटर सेंसर जोड़ें',use:'रीडिंग उपयोग करें',disconnect:'डिस्कनेक्ट',
      calibration:'पानी के अनुकूल प्रोब लें। ताज़ा pH 7 और 4 बफ़र से कैलिब्रेट करें और हर नमूने के बीच धोएँ। उसी USB पोर्ट से जुड़ा मिट्टी सेंसर पहले डिस्कनेक्ट करें।',
      setup:'USB सेंसर सेटअप',setupInfo:'HTTPS पर डेस्कटॉप Chrome/Edge में ESP32/Arduino USB पोर्ट चुनें। डिवाइस 115200 बॉड पर {"ph":7.2,"calibrated":true} जैसी JSON लाइन भेजे। पानी-रोधी न होने वाले मिट्टी सेंसर को पानी में न डालें।',
      hardware:'ESP32 उदाहरण कोड',resultTitle:'पानी के pH का अर्थ',rangeLabel:'FAO के अनुसार सिंचाई जल की सामान्य pH सीमा',
      interpretationTitle:'अगले उचित कदम',empty:'पानी की मापी हुई pH रीडिंग दर्ज करें या सेंसर जोड़ें।',
      caution:'सिर्फ pH से पानी को सिंचाई के लिए सुरक्षित नहीं कहा जा सकता। EC, लवणता, सोडियम/SAR, क्षारीयता और अन्य दूषकों की लैब जाँच करें। केवल pH देखकर एसिड या रसायन न मिलाएँ।',
      trendTitle:'लाइव सत्र मॉनिटर',clearTrend:'रीडिंग साफ़ करें',trendIntro:'इस सत्र की पिछली 12 कैलिब्रेटेड USB रीडिंग; पेज छोड़ने पर सुरक्षित नहीं रहेंगी।',
      count:'नमूने',average:'औसत',minimum:'न्यूनतम',maximum:'अधिकतम',noSamples:'अभी लाइव सेंसर रीडिंग नहीं है।',
      borewell:'बोरवेल / कुआँ',canal:'नहर / नदी',pond:'तालाब / जलाशय',tank:'पानी की टंकी',rain:'बारिश का पानी',other:'अन्य स्रोत',
      meter:'कैलिब्रेटेड पानी pH मीटर',kit:'पानी pH टेस्ट किट',lab:'लैब रिपोर्ट',usb:'कैलिब्रेटेड USB पानी pH प्रोब',
      acid:'अम्लीय पानी',neutral:'उदासीन पानी',alkaline:'क्षारीय पानी',normal:'सामान्य संदर्भ सीमा के भीतर',low:'संदर्भ सीमा से कम',high:'संदर्भ सीमा से अधिक',
      normalTip:'पानी का pH FAO की सामान्य सीमा में है, लेकिन अन्य जल-गुणवत्ता जाँच किए बिना सिंचाई की सुरक्षा तय नहीं की जा सकती।',
      lowTip:'पानी का pH सामान्य सीमा से नीचे है। कैलिब्रेटेड मीटर से दोबारा मापें और जरूरत हो तो लैब जाँच करवाएँ।',
      highTip:'पानी का pH सामान्य सीमा से ऊपर है। लैब से क्षारीयता, बाइकार्बोनेट, लवणता और सोडियम जाँचें। विशेषज्ञ के बिना एसिड न मिलाएँ।',
      extremeTip:'यह सिंचाई के पानी के लिए असामान्य pH है। सेंसर कैलिब्रेशन जाँचें, धोकर दोबारा मापें और लैब से पुष्टि करें।',
      inputError:'0 से 14 के बीच मापा हुआ सही pH दर्ज करें।',
      idle:'पानी का सेंसर कनेक्ट नहीं है।',unavailable:'लाइव USB मॉनिटर के लिए HTTPS पर डेस्कटॉप Chrome/Edge आवश्यक है। मापी गई रीडिंग खुद भर सकते हैं।',
      connecting:'ब्राउज़र में कैलिब्रेटेड वॉटर सेंसर का USB पोर्ट चुनें…',connected:'सेंसर जुड़ा है। कैलिब्रेटेड रीडिंग का इंतज़ार है…',
      reading:'पानी के pH की कैलिब्रेटेड रीडिंग मिल गई।',stale:'नई रीडिंग नहीं मिली। सेंसर और कनेक्शन जाँचें।',
      invalid:'सही कैलिब्रेटेड pH JSON नहीं मिला, जैसे {"ph":7.2,"calibrated":true}।',
      disconnected:'सेंसर डिस्कनेक्ट हो गया।',connectionError:'USB कनेक्शन नहीं हुआ। केबल और अनुमति जाँचें; पहले मिट्टी सेंसर/Serial Monitor बंद करें।',
      sourceLabel:'स्रोत'
    },
    mr: {
      soilTab:'मातीचा pH तपासक',waterTab:'पाण्याचा pH मॉनिटर',home:'पाण्याचा pH मॉनिटर',
      eyebrow:'सिंचनाचे पाणी · मोजलेले मूल्य',title:'पाण्याचा pH मॉनिटर',
      intro:'कॅलिब्रेटेड पाणी pH मीटर, चाचणी किट किंवा प्रयोगशाळेने सिंचनाच्या पाण्याचा pH मोजा. USB सेन्सरने थेट रीडिंग पाहा.',
      manualTitle:'सिंचनाच्या पाण्याचा pH तपासा',private:'रीडिंग फक्त या ब्राउझर सत्रात राहतात; सर्व्हरवर पाठवली जात नाहीत.',
      waterSource:'पाण्याचा स्रोत',readingMethod:'पाण्याची चाचणी कशी केली?',measured:'मोजलेला पाण्याचा pH',
      check:'पाण्याचा pH तपासा',clear:'पुसा',
      usbTitle:'थेट USB पाणी pH सेन्सर',usbIntro:'ESP32 / Arduino शी जोडलेला कॅलिब्रेटेड पाण्यासाठी योग्य pH प्रोब (115200 बॉड).',
      liveLabel:'थेट कॅलिब्रेटेड रीडिंग',connect:'पाणी सेन्सर जोडा',use:'रीडिंग वापरा',disconnect:'डिस्कनेक्ट',
      calibration:'पाण्यासाठी योग्य प्रोब वापरा. ताज्या pH 7 आणि 4 बफरने कॅलिब्रेट करा; नमुन्यांदरम्यान स्वच्छ धुवा. त्याच USB पोर्टवरील माती सेन्सर आधी डिस्कनेक्ट करा.',
      setup:'USB सेन्सर माहिती',setupInfo:'HTTPS वर डेस्कटॉप Chrome/Edge मध्ये ESP32/Arduino USB पोर्ट निवडा. सेन्सर 115200 बॉडवर {"ph":7.2,"calibrated":true} अशी JSON ओळ पाठवतो. पाण्यात बुडवण्यास अयोग्य माती सेन्सर वापरू नका.',
      hardware:'ESP32 उदाहरण कोड',resultTitle:'पाण्याच्या pH चा अर्थ',rangeLabel:'FAO नुसार सिंचनाच्या पाण्याची सामान्य pH मर्यादा',
      interpretationTitle:'पुढील योग्य पाऊल',empty:'पाण्याचे मोजलेले pH भरा किंवा सेन्सर जोडा.',
      caution:'फक्त pH वरून पाणी सिंचनासाठी सुरक्षित आहे असे ठरत नाही. EC, क्षारता, सोडियम/SAR, अल्कधर्मिता आणि इतर घटकांची प्रयोगशाळेत तपासणी करा. फक्त pH पाहून आम्ल किंवा रसायने टाकू नका.',
      trendTitle:'थेट सत्र निरीक्षण',clearTrend:'रीडिंग पुसा',trendIntro:'या सत्रातील शेवटच्या 12 कॅलिब्रेटेड USB रीडिंग; पान सोडल्यानंतर साठवल्या जाणार नाहीत.',
      count:'नमुने',average:'सरासरी',minimum:'किमान',maximum:'कमाल',noSamples:'अद्याप थेट सेन्सर रीडिंग नाहीत.',
      borewell:'विहीर / बोअरवेल',canal:'कालवा / नदी',pond:'तलाव / जलाशय',tank:'पाण्याची टाकी',rain:'पावसाचे पाणी',other:'इतर स्रोत',
      meter:'कॅलिब्रेटेड पाणी pH मीटर',kit:'पाणी pH चाचणी किट',lab:'प्रयोगशाळेचा अहवाल',usb:'कॅलिब्रेटेड USB पाणी pH प्रोब',
      acid:'आम्लधर्मी पाणी',neutral:'उदासीन पाणी',alkaline:'अल्कधर्मी पाणी',normal:'सामान्य संदर्भ मर्यादेत',low:'संदर्भ मर्यादेपेक्षा कमी',high:'संदर्भ मर्यादेपेक्षा जास्त',
      normalTip:'पाण्याचा pH FAO च्या सामान्य मर्यादेत आहे. तरी इतर जलगुणवत्तेच्या चाचण्या केल्याशिवाय सिंचनासाठी सुरक्षित आहे असे सांगता येत नाही.',
      lowTip:'पाण्याचा pH सामान्य मर्यादेपेक्षा कमी आहे. कॅलिब्रेटेड मीटरने पुन्हा मोजा आणि आवश्यक असल्यास प्रयोगशाळेत तपासा.',
      highTip:'पाण्याचा pH सामान्य मर्यादेपेक्षा जास्त आहे. अल्कधर्मिता, बायकार्बोनेट, क्षारता व सोडियम तपासा. तज्ज्ञांशिवाय आम्ल वापरू नका.',
      extremeTip:'सिंचनाच्या पाण्यासाठी हा असामान्य pH आहे. कॅलिब्रेशन तपासा, प्रोब स्वच्छ धुवा, पुन्हा मोजा आणि प्रयोगशाळेत पुष्टी करा.',
      inputError:'0 ते 14 मधील मोजलेले योग्य pH भरा.',
      idle:'पाणी सेन्सर जोडलेला नाही.',unavailable:'थेट USB मॉनिटरला HTTPS वर डेस्कटॉप Chrome/Edge लागतो. मोजलेली रीडिंग स्वतः भरू शकता.',
      connecting:'ब्राउझरमधून कॅलिब्रेटेड पाणी सेन्सरचा USB पोर्ट निवडा…',connected:'सेन्सर जोडला. कॅलिब्रेटेड रीडिंगची प्रतीक्षा…',
      reading:'कॅलिब्रेटेड पाणी pH रीडिंग मिळाली.',stale:'नवीन रीडिंग मिळाली नाही. सेन्सर, केबल आणि कॅलिब्रेशन तपासा.',
      invalid:'योग्य कॅलिब्रेटेड JSON मिळाला नाही, उदा. {"ph":7.2,"calibrated":true}.',
      disconnected:'सेन्सर डिस्कनेक्ट झाला.',connectionError:'USB जोडणी अयशस्वी. केबल, परवानगी आणि माती सेन्सर/Serial Monitor तपासा.',
      sourceLabel:'स्रोत'
    }
  };

  const lang = () => translations[window.leafcareLanguage?.()] || translations.en;
  let lastManual = null;
  let port = null, reader = null, readTask = null, connected = false, closing = false;
  let lastLive = null, lastAt = 0, incomplete = '', monitorInterval = null, invalidLines = 0;
  let sampleHistory = [];

  function renderMode(mode) {
    const water = mode === 'water';
    el('soilPhMode').hidden = water;
    el('waterPhMode').hidden = !water;
    for (const [id, active] of [['soilModeTab', !water], ['waterModeTab', water]]) {
      const tab = el(id);
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
  }
  for (const [id, mode] of [['soilModeTab','soil'], ['waterModeTab','water']]) {
    el(id).addEventListener('click', () => renderMode(mode));
  }
  el('soilModeTab').parentElement.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const toWater = e.key === 'End' || (e.key === 'ArrowRight' && el('soilModeTab').getAttribute('aria-selected') === 'true') ||
      (e.key === 'ArrowLeft' && el('waterModeTab').getAttribute('aria-selected') === 'true' ? false : false);
    // Two tabs: left/home always soil, right/end always water.
    const target = e.key === 'Home' || e.key === 'ArrowLeft' ? 'soil' : 'water';
    renderMode(target);
    el(target === 'water' ? 'waterModeTab' : 'soilModeTab').focus();
    e.preventDefault();
  });
  el('homeWaterShortcut')?.addEventListener('click', () => {
    if (typeof window.showPage === 'function') window.showPage('soil');
    renderMode('water');
    el('waterModeTab').scrollIntoView({block:'nearest',behavior:'auto'});
  });

  function setText(id,value) { el(id).textContent = value; }
  function setStatus(key) {
    const element = el('waterUsbStatus');
    element.dataset.status = key;
    element.textContent = lang()[key] || key;
  }
  function renderResult(value) {
    const t = lang();
    const state = value < REFERENCE.low ? 'low' : value > REFERENCE.high ? 'high' : 'normal';
    const type = value < 7 ? t.acid : value > 7 ? t.alkaline : t.neutral;
    setText('waterResultValue', value.toFixed(2));
    setText('waterResultClass', type);
    setText('waterResultStatus', t[state]);
    let guidance = t[state === 'normal' ? 'normalTip' : state === 'low' ? 'lowTip' : 'highTip'];
    if (value < 4 || value > 10) guidance = t.extremeTip + ' ' + guidance;
    setText('waterPhAdvice', guidance);
    setText('waterResultSource', t.sourceLabel + ': ' + t[el('waterSourceType').value] +
      ' · ' + t[el('waterReadingMethod').value]);
    el('waterPhIndicator').style.left = (Math.max(0, Math.min(100, value/14 * 100))) + '%';
    el('waterPhResult').dataset.status = state;
    el('waterPhResult').hidden = false;
    el('waterResultEmpty').hidden = true;
  }

  form.addEventListener('submit',event => {
    event.preventDefault();
    const raw = el('waterPhValue').value.trim();
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < 0 || value > 14) {
      setText('waterPhError', lang().inputError);
      el('waterPhResult').hidden = true;
      el('waterResultEmpty').hidden = false;
      lastManual = null;
      return;
    }
    setText('waterPhError','');
    lastManual = value;
    renderResult(value);
  });
  el('waterPhClear').addEventListener('click',() => {
    form.reset();
    lastManual = null;
    setText('waterPhError','');
    el('waterPhResult').hidden = true;
    el('waterResultEmpty').hidden = false;
  });
  for (const id of ['waterSourceType','waterReadingMethod']) {
    el(id).addEventListener('change',() => {if (lastManual !== null) renderResult(lastManual);});
  }

  function renderSamples() {
    const samples = sampleHistory;
    setText('waterPhCount',String(samples.length));
    setText('waterPhAverage',samples.length ? (samples.reduce((a,b)=>a+b,0) / samples.length).toFixed(2) : '—');
    setText('waterPhMin',samples.length ? Math.min(...samples).toFixed(2) : '—');
    setText('waterPhMax',samples.length ? Math.max(...samples).toFixed(2) : '—');
    const container = el('waterPhRecent');
    container.replaceChildren();
    if (!samples.length) {
      const placeholder = document.createElement('span');
      placeholder.textContent = lang().noSamples;
      container.append(placeholder);
      return;
    }
    for (const [i,reading] of samples.entries()) {
      const chip = document.createElement('span');
      chip.className = 'water-ph-sample';
      chip.textContent = (i+1) + ': ' + reading.toFixed(2);
      chip.title = 'pH ' + reading.toFixed(2);
      container.append(chip);
    }
  }
  el('waterPhTrendClear').addEventListener('click',() => {
    sampleHistory = [];
    renderSamples();
  });

  function validSample(line) {
    const clean = String(line||'').trim().slice(0,256);
    if (!clean.startsWith('{')) return null;
    try {
      const packet = JSON.parse(clean);
      if (!packet || typeof packet !== 'object' || Array.isArray(packet)) return null;
      if (packet.calibrated !== true || packet.valid === false) return null;
      if (packet.sample_type && packet.sample_type !== 'water') return null;
      if (packet.medium && packet.medium !== 'water') return null;
      const value = packet.ph ?? packet.pH;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 14) return null;
      return value;
    } catch (_error) { return null; }
  }

  function updateUsb() {
    el('waterUsbConnect').disabled = !serialSupported || !!port;
    el('waterUsbDisconnect').disabled = !port;
    el('waterUsbUse').disabled = !connected || lastLive === null || Date.now()-lastAt > MAX_AGE_MS;
    setText('waterUsbLive',lastLive===null?'—':lastLive.toFixed(2));
    if (!serialSupported) setStatus('unavailable');
  }
  function receive(line) {
    const value = validSample(line);
    if (value === null) {
      invalidLines++;
      if (invalidLines === 8 && lastLive === null) setStatus('invalid');
      return;
    }
    invalidLines = 0;
    lastLive = value;
    lastAt = Date.now();
    sampleHistory = [...sampleHistory.slice(-MAX_SAMPLES+1),value];
    setStatus('reading');
    renderSamples();
    updateUsb();
  }
  async function closePort(status='disconnected',fromReader=false) {
    if (closing) return;
    closing = true;
    const old = port;
    port = null;
    connected = false;
    if (monitorInterval) {clearInterval(monitorInterval);monitorInterval=null;}
    try {if (reader) await reader.cancel();} catch (_) {}
    try {if (readTask && !fromReader) await readTask;} catch (_) {}
    try {if (old) await old.close();} catch (_) {}
    reader = null; readTask = null; incomplete = ''; lastLive = null; lastAt = 0;
    invalidLines = 0; closing = false;
    setStatus(status);
    updateUsb();
  }
  async function receiveLoop(openPort) {
    const decoder = new TextDecoder();
    try {
      while (port === openPort && openPort.readable && !closing) {
        const active = openPort.readable.getReader();
        reader = active;
        try {
          while (!closing && port === openPort) {
            const {value,done} = await active.read();
            if (done) break;
            incomplete += decoder.decode(value,{stream:true});
            if (incomplete.length > 4096) incomplete = incomplete.slice(-512);
            let cut;
            while ((cut = incomplete.indexOf('\n')) !== -1) {
              const line = incomplete.slice(0,cut).replace(/\r/g,'');
              incomplete = incomplete.slice(cut+1);
              receive(line);
            }
          }
        } finally {reader = null; active.releaseLock();}
        break;
      }
    } catch (error) {
      if (!closing) console.warn('LeafCare water sensor serial read stopped:',error?.name||'read error');
    } finally {
      if (port === openPort) await closePort('disconnected',true);
    }
  }
  el('waterUsbConnect').addEventListener('click',async () => {
    if (!serialSupported || port) return;
    setStatus('connecting');
    try {
      const chosen = await navigator.serial.requestPort(); // requires direct user interaction
      port = chosen;
      incomplete = ''; lastLive = null; lastAt = 0; closing = false;
      await chosen.open({baudRate:115200});
      connected = true;
      setStatus('connected');
      updateUsb();
      monitorInterval = setInterval(() => {
        if (!connected) return;
        if (lastAt && Date.now() - lastAt > MAX_AGE_MS) setStatus('stale');
        updateUsb();
      },1500);
      readTask = receiveLoop(chosen);
    } catch (error) {
      if (error?.name === 'NotFoundError') {
        await closePort('idle');
      } else {
        console.warn('LeafCare water sensor USB connection:',error?.name||'connection error');
        await closePort('connectionError');
      }
    }
  });
  el('waterUsbDisconnect').addEventListener('click',() => {void closePort();});
  el('waterUsbUse').addEventListener('click',() => {
    if (!connected || lastLive === null || Date.now()-lastAt > MAX_AGE_MS) return;
    el('waterPhValue').value = lastLive.toFixed(2);
    el('waterReadingMethod').value = 'usb';
    form.requestSubmit();
  });
  navigator.serial?.addEventListener?.('disconnect',event => {
    if (port && (event.port === port || event.target === port)) void closePort();
  });
  window.addEventListener('pagehide',() => {if (port) void closePort();});
  document.addEventListener('visibilitychange',() => {if (!document.hidden) updateUsb();});

  function localize() {
    const t = lang();
    document.querySelectorAll('[data-water-text]').forEach(element => {
      const key = element.dataset.waterText;
      if (t[key]) element.textContent = t[key];
    });
    document.querySelectorAll('[data-water-source]').forEach(option => {
      option.textContent = t[option.dataset.waterSource] || option.value;
    });
    document.querySelectorAll('[data-water-method]').forEach(option => {
      option.textContent = t[option.dataset.waterMethod] || option.value;
    });
    el('waterPhValue').placeholder = 'e.g. 7.4';
    if (lastManual !== null) renderResult(lastManual);
    const status = el('waterUsbStatus').dataset.status || (serialSupported ? 'idle' : 'unavailable');
    setStatus(status);
    renderSamples();
    updateUsb();
  }
  document.addEventListener('leafcare:languagechange',localize);
  setStatus(serialSupported?'idle':'unavailable');
  renderSamples();
  updateUsb();
  localize();
  // Do not open any USB port without a real user click.
})();
