/**
 * Preserve punctuation for natural speech and protect decimal readings.
 * The visible answer is never modified.
 */
function leafcareSpeechText(value, lang='en') {
  const terms=({en:['N P K','P H','E C'],hi:['एन पी के','पी एच','ई सी'],mr:['एन पी के','पी एच','ई सी']})[lang]||['N P K','P H','E C'];
  return String(value ?? '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g,'$1')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:)[^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+/g,' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm,'')
    .replace(/^\s{0,3}(?:[-*•▪●]|\d+[.)])\s+/gm,'')
    .replace(/[*#\x60_~]/g,'')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,' ')
    .replace(/\bNPK\b/gi,terms[0]).replace(/\bpH\b/gi,terms[1]).replace(/\bEC\b/gi,terms[2])
    .replace(/[—–]/g,', ')
    .replace(/([.!?।॥])(?:\s*[.!?।॥])+/g,'$1')
    .replace(/[ \t]+/g,' ').trim();
}

function leafcareSpeechSegments(value, lang='en'){
  const text=leafcareSpeechText(value,lang);
  const segments=[];
  let start=0;
  function add(end, pause){
    const part=text.slice(start,end).trim();
    if(part)segments.push({text:part,pause});
    start=end;
  }
  for(let i=0;i<text.length;i++){
    const c=text[i], next=text[i+1]||'', prev=text[i-1]||'';
    if(c==='\n'){add(i, text[i+1]==='\n'?370:240);start=i+1;}
    else if(/[!?।॥]/.test(c)||(c==='.'&&!(/\d/.test(prev)&&/\d/.test(next))&&(!next||/\s/.test(next)))){
      const paragraph=/^\s*\n\s*\n/.test(text.slice(i+1));
      add(i+1,paragraph?360:c==='?'?240:160);
    }else if(i-start>180 && /[,;:]/.test(c) && /\s/.test(next)){
      add(i+1,110);
    }else if(i-start>235 && c===' '){add(i,85);start=i+1;}
  }
  add(text.length,0);
  return segments;
}

function leafcareVoices(locale, voices=window.speechSynthesis?.getVoices()||[]){
  const target=locale.toLowerCase().replace(/_/g,'-');
  const base=target.split('-')[0];
  const normalized=v=>String(v.lang||'').toLowerCase().replace(/_/g,'-');
  const score=v=>(normalized(v)===target?100:0)+(/natural|neural|premium|enhanced/i.test(v.name)?30:0)+(/google|online/i.test(v.name)?10:0)+(v.default?1:0);
  return voices.filter(v=>normalized(v).split('-')[0]===base).sort((a,b)=>score(b)-score(a));
}
function indianSpeechVoice(locale){return leafcareVoices(locale)[0]||null;}

/** Queue small, punctuated utterances with real sentence pauses. */
function leafcareSpeechPlayer(message, {lang='en',locale,voice,rate=.92,onEnd=()=>{},onError=()=>{}}){
  const segments=leafcareSpeechSegments(message,lang);
  let index=0, timer=null, utterance=null, cancelled=false;
  const engine=window.speechSynthesis;
  function fail(){
    if(cancelled)return;
    cancelled=true;clearTimeout(timer);utterance=null;onError();
  }
  function next(){
    if(cancelled)return;
    if(index>=segments.length){cancelled=true;onEnd();return;}
    const segment=segments[index++];
    try{
      const u=new SpeechSynthesisUtterance(segment.text);
      utterance=u;u.lang=voice.lang||locale;u.voice=voice;
      // Gentle variation, not exaggerated emotion. Punctuation still drives the voice engine.
      const question=/[?？]$/.test(segment.text);
      const short=segment.text.length<45;
      u.rate=Math.min(1.2,Math.max(.65,rate*(question?.97:short?.99:1)));
      u.pitch=question?1.035:1;u.volume=1;
      u.onend=()=>{if(cancelled||utterance!==u)return;utterance=null;
        if(index>=segments.length){cancelled=true;onEnd();}
        else timer=setTimeout(next,segment.pause);
      };
      u.onerror=()=>{if(!cancelled&&utterance===u)fail();};
      engine.speak(u);
    }catch(e){fail();}
  }
  return {start:next,cancel(){cancelled=true;clearTimeout(timer);utterance=null;engine.cancel();}};
}
function voiceParts(text){
  const parts=[];
  while(text.length>900){
    const windowText=text.slice(0,900);
    const boundary=Math.max(...['. ','! ','? ','। '].map(mark=>windowText.lastIndexOf(mark)));
    const space=windowText.lastIndexOf(' ');
    const end=boundary>480?boundary+1:space>480?space:900;
    parts.push(text.slice(0,end).trim());text=text.slice(end).trimStart();
  }
  if(text)parts.push(text);
  return parts;
}
function leafcareAutoVoiceMode(permission,engine){
  return permission==='allow' && (engine==='azure'||engine==='groq')?'online':'device';
}
const $ = id => document.getElementById(id);
let selectedFile = null;
let stream = null;
let previewUrl = null;
let isAnalyzing = false;
let limitedOnce = false;
let cameraRequest = 0;
let scanSequence = 0;
let scans = JSON.parse($('initialScans').textContent || '[]');
const summary = JSON.parse($('scanSummary').textContent);
let historyGeneration=0, nextBatch=null;
async function loadOlder(all=false){
  const generation=historyGeneration;
  try {
    while(scans.length<summary.total){
      if(!nextBatch){
        const offset=scans.length;
        nextBatch=fetch('/api/history?offset='+offset,{cache:'no-store'}).then(async response=>{
          if(!response.ok)throw Error();
          const data=await response.json();
          if(generation!==historyGeneration)return;
          const ids=new Set(scans.map(row=>row.id));
          const added=data.scans.filter(row=>!ids.has(row.id));
          scans.push(...added);
          if(!data.more||!added.length)summary.total=scans.length;
        }).finally(()=>{if(generation===historyGeneration)nextBatch=null;});
      }
      await nextBatch;
      if(generation!==historyGeneration)return false;
      if(!all)break;
    }
    renderHistory();
    return true;
  } catch(e){toast('Could not load older scans. Please retry.');return false;}
}
$('moreScans').onclick=()=>loadOlder();
const csrfToken = document.querySelector('meta[name="csrf-token"]').content;
const allowedExtensions = new Set(['jpg', 'jpeg', 'png', 'webp']);
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function showPage(id) {
  const destination = $(id);
  if (!destination || !destination.classList.contains('page')) return;
  if(id!=='scanner') closeCamera();
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active-page'));
  destination.classList.add('active-page');
  document.querySelectorAll('.nav[data-target]').forEach(nav => {
    nav.classList.toggle('active', nav.dataset.target === id);
  });
  document.querySelectorAll('.mobile-app-nav [data-mobile-target]').forEach(nav => {
    const current = nav.dataset.mobileTarget === id;
    nav.classList.toggle('active', current);
    if (current) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  });
  $('crumbName').textContent = id === 'dashboard' ? 'Overview' : id === 'scanner' ? 'Plant Scan' : id === 'weather' ? ({en:'Farm weather',hi:'खेती का मौसम',mr:'शेतीचे हवामान'}[window.leafcareLanguage?.()||'en']) : id === 'soil' ? ({en:'Soil pH checker',hi:'मिट्टी pH जाँच',mr:'मातीचा pH तपासक'}[window.leafcareLanguage?.()||'en']) : id === 'robot' ? 'Robot Control Centre' : id === 'feedback' ? ({en:'Feedback',hi:'प्रतिक्रिया',mr:'अभिप्राय'}[window.leafcareLanguage?.()||'en']) : 'Scan history';
  window.scrollTo(0, 0);
  if (id === 'history') renderHistory();
}

document.querySelectorAll('.nav[data-target]').forEach(nav => {
  nav.addEventListener('click', () => showPage(nav.dataset.target));
});

/* Form submissions return to /dashboard#feedback. Restore the embedded
   feedback tab so the user sees their updated message after a redirect. */
function restoreDashboardTabFromHash() {
  let tab;
  try{tab=decodeURIComponent(window.location.hash.slice(1));}catch(_error){return;}
  if (tab === 'feedback' && $('feedback')) showPage('feedback');
}
window.addEventListener('hashchange', restoreDashboardTabFromHash);
restoreDashboardTabFromHash();

$('dropzone').addEventListener('click', event => {
  if (!isAnalyzing && event.target.id !== 'browseBtn') $('fileInput').click();
});
$('browseBtn').addEventListener('click', event => {
  event.stopPropagation();
  if (!isAnalyzing) $('fileInput').click();
});
$('fileInput').addEventListener('change', event => {
  setFile(event.target.files[0]);
  event.target.value=''; // Allow choosing the same file again.
});

function resetScanResult(){
  stopScanReading();
  spokenScan=null;
  pendingIdentification=null;
  $('identificationReview').hidden=true;
  $('resultContent').hidden=true;
  $('analysisError').hidden=true;
  $('resultEmpty').hidden=false;
  $('analysisLoading').hidden=true;
  limitedOnce=false;
}
function prepareNewScan(){
  resetScanResult();
  // Keep the explicitly chosen crop when attaching or replacing an image.
  $('crop').dispatchEvent(new Event('change',{bubbles:true}));
  $('cropSearch').value='';
  $('cropSearch').dispatchEvent(new Event('input',{bubbles:true}));
  // Preserve the user’s cross-check preference between photos.
}

function setFile(file) {
  if (!file || isAnalyzing) return;
  const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  if (!allowedExtensions.has(extension) || (file.type && !allowedMimeTypes.has(file.type))) {
    clearSelectedFile();
    toast('Please choose a valid JPG, JPEG, PNG or WEBP image.');
    return;
  }
  if (file.size === 0) {
    clearSelectedFile();
    toast('This image is empty. Choose another file.');
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    clearSelectedFile();
    toast('Image must be smaller than 8 MB.');
    return;
  }

  prepareNewScan();
  selectedFile = file;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  $('preview').src = previewUrl;
  $('preview').hidden = false;
  $('uploadPrompt').hidden = true;
  $('fileName').textContent = file.name;
  $('analyzeBtn').disabled = false;
  $('analysisError').hidden = true;
}

function clearSelectedFile() {
  prepareNewScan();
  selectedFile = null;
  $('fileInput').value = '';
  $('preview').hidden = true;
  $('preview').removeAttribute('src');
  $('uploadPrompt').hidden = false;
  $('fileName').textContent = '';
  $('analyzeBtn').disabled = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
}

$('dropzone').addEventListener('dragover', event => {
  event.preventDefault();
  if (!isAnalyzing) $('dropzone').style.borderColor = '#39805b';
});
$('dropzone').addEventListener('dragleave', () => {
  $('dropzone').style.borderColor = '';
});
$('dropzone').addEventListener('drop', event => {
  event.preventDefault();
  $('dropzone').style.borderColor = '';
  if (!isAnalyzing) setFile(event.dataTransfer.files[0]);
});

$('cameraBtn').onclick = async () => {
  if(isAnalyzing||$('cameraBtn').disabled)return;
  closeCamera();
  const requestId=++cameraRequest;
  $('cameraBtn').disabled=true;
  try {
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera unsupported');
    const incoming=await navigator.mediaDevices.getUserMedia({ video: { facingMode: {ideal:'environment'} },audio:false });
    if(requestId!==cameraRequest||!$('scanner').classList.contains('active-page')||document.hidden){
      incoming.getTracks().forEach(track=>track.stop());
      return;
    }
    stream=incoming;
    $('video').srcObject=stream;
    $('cameraBox').hidden=false;
  } catch (_error) {
    if(requestId===cameraRequest)toast('Camera unavailable. Allow camera permission or upload a photo.');
  }finally{
    if(requestId===cameraRequest)$('cameraBtn').disabled=isAnalyzing;
  }
};
$('closeCamera').onclick = closeCamera;

function closeCamera() {
  ++cameraRequest;
  if(stream)stream.getTracks().forEach(track=>track.stop());
  stream=null;
  $('video').srcObject=null;
  $('cameraBox').hidden=true;
  $('cameraBtn').disabled=isAnalyzing;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeCamera();});
window.addEventListener('pagehide',closeCamera);

$('captureBtn').onclick = () => {
  if(isAnalyzing)return;
  const video = $('video');
  if (!video.videoWidth || !video.videoHeight) {
    toast('The camera is not ready yet. Please wait and try again.');
    return;
  }
  const canvas = document.createElement('canvas');
  const ratio=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.max(1,Math.round(video.videoWidth*ratio));
  canvas.height=Math.max(1,Math.round(video.videoHeight*ratio));
  canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  canvas.toBlob(blob => {
    if (!blob) {
      toast('Could not capture the photo. Please try again.');
      return;
    }
    setFile(new File([blob], 'camera-plant.jpg', { type: 'image/jpeg' }));
    closeCamera();
  }, 'image/jpeg', 0.92);
};

const visualReviewCopy={"en":{"clear":"Photo is suitable for visual screening.","unclear":"The photo lacks clear plant detail.","nonplant":"No plant was detected in this image.","multiple":"More than one plant type may be visible.","model_disagreement":"The models disagree on the plant identity.","symptom_disagreement":"The models disagree about visible symptoms.","disease_uncertain":"The plant may be identified, but the disease is uncertain.","broader_crop":"This crop is outside the specialist classifier's verified class coverage, or several crops look similar.","classifier_unavailable":"The specialist classifier did not return a usable result.","unknown_species":"The plant could not be matched to the crop library.","uncertain":"The evidence is insufficient for a disease diagnosis.","symptoms":"Visible signs (AI observations, not a diagnosis)","possible":"What to check next","match":"Most likely plant (unconfirmed)","yellowing":["Yellowing","Check watering, drainage and nutrient status; several causes are possible."],"spots":["Leaf spots","Check whether spots spread, and inspect both leaf surfaces for pests or infection."],"white_coating":["White coating","Inspect whether the coating is fungal growth, residue or insects."],"wilting":["Wilting","Check soil moisture, root condition and recent heat stress."],"dry_edges":["Dry edges","Check heat, water stress and salt buildup."],"holes":["Holes in leaves","Inspect the undersides of leaves for chewing pests."],"visible_pests":["Possible visible pests","Inspect insects closely and confirm their identity."],"distortion":["Distorted growth","Check new growth for pests and environmental stress."],"rot":["Possible rotting tissue","Check drainage and the affected tissue; seek expert advice."],"no_obvious_symptoms":["No obvious symptoms in the image","Inspect the whole plant; this does not establish that it is healthy."]},"hi":{"clear":"फोटो दृश्य जाँच के लिए उपयुक्त है।","unclear":"फोटो में पौधा स्पष्ट नहीं दिख रहा।","nonplant":"इस फोटो में पौधा नहीं दिखा।","multiple":"फोटो में कई प्रकार के पौधे हो सकते हैं।","model_disagreement":"दोनों मॉडल पौधे की पहचान पर सहमत नहीं हैं।","symptom_disagreement":"दिखने वाले लक्षणों पर मॉडल सहमत नहीं हैं।","disease_uncertain":"पौधे का अनुमान मिला है, लेकिन रोग अनिश्चित है।","broader_crop":"इस फसल या मिलते-जुलते पौधों के लिए रोग मॉडल की क्षमता सीमित है।","classifier_unavailable":"रोग मॉडल से उपयोगी नतीजा नहीं मिला।","unknown_species":"फसल सूची में भरोसेमंद मिलान नहीं मिला।","uncertain":"रोग की पुष्टि के लिए पर्याप्त प्रमाण नहीं हैं।","symptoms":"दिखने वाले लक्षण (AI अनुमान)","possible":"आगे क्या जाँचें","match":"संभावित पौधा (अपुष्ट)","yellowing":["पीलापन","पानी, जल निकासी और पोषण जाँचें।"],"spots":["पत्तियों पर धब्बे","धब्बों का फैलाव और पत्ती के दोनों ओर कीट या संक्रमण जाँचें।"],"white_coating":["सफेद परत","फफूंद, अवशेष या कीट की जाँच करें।"],"wilting":["मुरझाना","मिट्टी की नमी, जड़ें और गर्मी जाँचें।"],"dry_edges":["सूखे किनारे","गर्मी, पानी और लवणता जाँचें।"],"holes":["पत्तियों में छेद","पत्तियों के नीचे कीट देखें।"],"visible_pests":["संभावित कीट","कीट की पहचान की पुष्टि करें।"],"distortion":["विकृत वृद्धि","नई पत्तियों पर कीट और तनाव देखें।"],"rot":["संभावित सड़न","जल निकासी जाँचें और विशेषज्ञ से सलाह लें।"],"no_obvious_symptoms":["स्पष्ट लक्षण नहीं दिखे","पूरे पौधे की जाँच करें; इसे स्वस्थ होने की पुष्टि न मानें।"]},"mr":{"clear":"फोटो दृश्य तपासणीसाठी योग्य आहे.","unclear":"फोटोमध्ये पीक स्पष्ट दिसत नाही.","nonplant":"या फोटोमध्ये वनस्पती दिसली नाही.","multiple":"फोटोमध्ये अनेक प्रकारची पिके असू शकतात.","model_disagreement":"दोन्ही मॉडेल पिकाच्या ओळखीबाबत सहमत नाहीत.","symptom_disagreement":"दिसणाऱ्या लक्षणांबाबत मॉडेल सहमत नाहीत.","disease_uncertain":"पिकाचा अंदाज मिळाला, पण रोग अनिश्चित आहे.","broader_crop":"या पिकासाठी रोग मॉडेलची क्षमता मर्यादित आहे किंवा अनेक पिके सारखी दिसतात.","classifier_unavailable":"रोग मॉडेलकडून उपयुक्त निष्कर्ष मिळाला नाही.","unknown_species":"पीक सूचीमध्ये विश्वासार्ह जुळणी मिळाली नाही.","uncertain":"रोग निश्चित करण्यासाठी पुरेसा पुरावा नाही.","symptoms":"दिसणारी लक्षणे (AI अंदाज)","possible":"पुढे काय तपासावे","match":"संभाव्य पीक (अपुष्ट)","yellowing":["पिवळेपणा","पाणी, निचरा आणि पोषण तपासा."],"spots":["पानांवर ठिपके","ठिपक्यांचा प्रसार व पानाच्या दोन्ही बाजू तपासा."],"white_coating":["पांढरा थर","बुरशी, अवशेष किंवा कीड तपासा."],"wilting":["कोमेजणे","मातीतील ओलावा, मुळे आणि उष्णता तपासा."],"dry_edges":["कोरड्या कडा","उष्णता, पाणी आणि क्षार तपासा."],"holes":["पानांना छिद्रे","पानांच्या खालच्या बाजूला कीड शोधा."],"visible_pests":["संभाव्य कीड","किडीची ओळख निश्चित करा."],"distortion":["विकृत वाढ","नवीन वाढीवरील कीड व ताण तपासा."],"rot":["संभाव्य कुज","निचरा तपासा आणि तज्ज्ञांचा सल्ला घ्या."],"no_obvious_symptoms":["स्पष्ट लक्षणे दिसली नाहीत","संपूर्ण पीक तपासा; ही निरोगी असल्याची खात्री नाही."]}};
const visionServiceCopy={"en":{"vision_org_blocked":"The vision model is blocked by the service owner's organization settings.","vision_project_blocked":"The vision model is blocked by the service owner's project settings.","vision_terms_required":"The service owner must accept the vision model's terms.","vision_permission_denied":"The vision service refused access. The site owner needs to check model permissions.","vision_auth_failed":"The vision service credentials need attention.","vision_rate_limited":"The vision service has reached its usage limit. Try again later.","vision_not_configured":"The site owner has not configured the vision service.","vision_unavailable":"The independent vision check is unavailable. This is a service issue, not a problem with your photo.","help":"No independently checked diagnosis was saved. You can retry or turn off the cross-check to request a limited single-model screening."},"hi":{"vision_org_blocked":"मालिक के संगठन की सेटिंग में विज़न मॉडल बंद है।","vision_project_blocked":"मालिक के प्रोजेक्ट की सेटिंग में विज़न मॉडल बंद है।","vision_terms_required":"मालिक को मॉडल की शर्तें स्वीकार करनी होंगी।","vision_permission_denied":"विज़न सेवा ने अनुमति नहीं दी। मालिक को मॉडल की अनुमति जाँचनी होगी।","vision_auth_failed":"विज़न सेवा की कुंजी जाँचने की जरूरत है।","vision_rate_limited":"विज़न सेवा की उपयोग सीमा पूरी हुई। बाद में कोशिश करें।","vision_not_configured":"मालिक ने विज़न सेवा सेट नहीं की है।","vision_unavailable":"स्वतंत्र दृश्य जाँच उपलब्ध नहीं है। यह सेवा की समस्या है, फोटो की नहीं।","help":"स्वतंत्र जाँच वाला निदान सहेजा नहीं गया। फिर कोशिश करें या सीमित एक-मॉडल जाँच के लिए दोबारा जाँच विकल्प बंद करें।"},"mr":{"vision_org_blocked":"मालकाच्या संस्थेच्या सेटिंगमध्ये व्हिजन मॉडेल बंद आहे.","vision_project_blocked":"मालकाच्या प्रकल्पाच्या सेटिंगमध्ये व्हिजन मॉडेल बंद आहे.","vision_terms_required":"मालकाने मॉडेलच्या अटी स्वीकारणे आवश्यक आहे.","vision_permission_denied":"व्हिजन सेवेने प्रवेश नाकारला. मालकाने मॉडेलच्या परवानग्या तपासाव्यात.","vision_auth_failed":"व्हिजन सेवेची API की तपासणे आवश्यक आहे.","vision_rate_limited":"व्हिजन सेवेची वापर मर्यादा पूर्ण झाली आहे. नंतर प्रयत्न करा.","vision_not_configured":"मालकाने व्हिजन सेवा सेट केलेली नाही.","vision_unavailable":"स्वतंत्र दृश्य पडताळणी उपलब्ध नाही. ही सेवेची समस्या आहे, फोटोची नाही.","help":"स्वतंत्र पडताळणीचा निदान निकाल जतन केलेला नाही. पुन्हा प्रयत्न करा किंवा मर्यादित एक-मॉडेल तपासणीसाठी पडताळणीचा पर्याय बंद करा."}};
let pendingIdentification=null;
function renderVisualSigns(data, containerId) {
  const language=window.leafcareLanguage?.()||'en';
  const copy=visualReviewCopy[language]||visualReviewCopy.en;
  const box=$(containerId);box.replaceChildren();
  const rows=(Array.isArray(data.visual_symptoms)?data.visual_symptoms:[]).filter(key=>Array.isArray(copy[key]));
  box.hidden=!rows.length;
  if(!rows.length)return;
  const heading=document.createElement('b');heading.textContent=copy.symptoms;box.append(heading);
  for(const key of rows){const p=document.createElement('p');const strong=document.createElement('strong');strong.textContent=copy[key][0]+': ';p.append(strong,document.createTextNode(copy[key][1]));box.append(p);}
}
function renderIdentificationReview(data) {
  const language=window.leafcareLanguage?.()||'en';
  const copy=({
    en:{title:'Plant identification · review',suggest:'Possible matches — choose the plant that looks right.',none:'No reliable plant match yet.',vision:'Second AI model suggestions, not confirmed identification.',legacy:'Possible matches from the original model, not confirmed identification.',advice:'Try a clear photo of the whole plant or a leaf close-up in natural light. No diagnosis has been saved. Do not apply pesticide or fertilizer based on these suggestions.',manual:'Choose crop manually'},
    hi:{title:'पौधे की पहचान · समीक्षा',suggest:'संभावित मिलान — सही पौधा चुनें।',none:'अभी भरोसेमंद पहचान नहीं मिली।',vision:'दूसरे AI मॉडल के सुझाव, पक्की पहचान नहीं।',legacy:'मूल मॉडल के संभावित सुझाव, पक्की पहचान नहीं।',advice:'प्राकृतिक रोशनी में पूरे पौधे या पत्ती की साफ़ फोटो लें। कोई निदान सहेजा नहीं गया है। इन सुझावों के आधार पर दवा या खाद न डालें।',manual:'फसल स्वयं चुनें'},
    mr:{title:'पीक ओळख · पडताळणी',suggest:'शक्य जुळणारी पिके — योग्य पीक निवडा.',none:'अजून विश्वासार्ह पीक ओळख मिळाली नाही.',vision:'दुसऱ्या AI मॉडेलचे अंदाज, निश्चित ओळख नाही.',legacy:'मूळ मॉडेलचे अंदाज, निश्चित ओळख नाही.',advice:'नैसर्गिक प्रकाशात संपूर्ण पिकाचा किंवा पानाचा स्पष्ट फोटो घ्या. निदान जतन केलेले नाही. या अंदाजावरून औषध किंवा खत देऊ नका.',manual:'पीक स्वतः निवडा'}
  })[language];
  pendingIdentification=data;
  $('identificationTitle').textContent=copy.title;
  const candidates=Array.isArray(data.crop_candidates)?data.crop_candidates:[];
  $('identificationSummary').textContent=candidates.length?copy.suggest+' '+(data.candidate_source==='vision'?copy.vision:copy.legacy):copy.none;
  const visual=visualReviewCopy[language]||visualReviewCopy.en;
  const service=visionServiceCopy[language]||visionServiceCopy.en;
  const serviceIssue=Object.prototype.hasOwnProperty.call(service,data.review_reason)&&data.review_reason!=='help';
  const notes=[visual[data.photo_state],serviceIssue?service[data.review_reason]:visual[data.review_reason]].filter(Boolean);
  $('identificationAdvice').textContent=[...notes,serviceIssue?service.help:copy.advice].join(' ');
  $('identificationBest').textContent=candidates.length?visual.match+': '+(window.leafcareCropName?.(candidates[0],language)||candidates[0]):'';
  renderVisualSigns(data,'identificationSigns');
  $('identificationManual').textContent=copy.manual;
  const limited=$('limitedScan');
  limited.hidden=!serviceIssue;
  limited.textContent=({en:'Use limited single-model screening',hi:'सीमित एक-मॉडल जाँच करें',mr:'मर्यादित एक-मॉडेल तपासणी करा'})[language];
  const list=$('identificationCandidates');list.replaceChildren();
  for(const code of candidates){
    if(!Array.from($('crop').options).some(o=>o.value===code))continue;
    const button=document.createElement('button');button.type='button';button.className='crop-match';
    button.textContent=window.leafcareCropName?.(code,language)||code;
    button.onclick=()=>{if(isAnalyzing||!selectedFile)return;$('crop').value=code;$('crop').dispatchEvent(new Event('change',{bubbles:true}));$('crop').scrollIntoView({block:'center'});$('crop').focus();};
    list.append(button);
  }
  $('identificationReview').hidden=false;
}
$('identificationManual').onclick=()=>{$('crop').scrollIntoView({block:'center'});$('crop').focus();};
$('limitedScan').onclick=()=>{
  if(isAnalyzing||!selectedFile)return;
  limitedOnce=true;
  $('analyzeBtn').click();
};

$('analyzeBtn').onclick = async () => {
  if (!selectedFile || isAnalyzing) return;
  stopScanReading();
  spokenScan = null;
  pendingIdentification=null;
  $('identificationReview').hidden=true;
  isAnalyzing = true;
  closeCamera();
  const requestId=++scanSequence;
  const button = $('analyzeBtn');
  button.disabled = true;
  button.innerHTML = '<span class="button-spinner"></span> Analyzing plant…';
  $('resultEmpty').hidden = true;
  $('resultContent').hidden = true;
  $('analysisError').hidden = true;
  $('analysisLoading').hidden = false;

  const formData = new FormData();
  formData.append('image', selectedFile);
  formData.append('crop', $('crop').value);
  formData.append('vision_fallback', String($('visionFallback').checked&&!limitedOnce));
  limitedOnce=false;
  formData.append('season', $('fieldSeason').value);
  formData.append('field_conditions', $('fieldConditions').value);
  formData.append('language', window.leafcareLanguage ? window.leafcareLanguage() : 'en');

  const fields=['crop','cropSearch','fieldSeason','fieldConditions','visionFallback','cameraBtn','browseBtn','fileInput'];
  fields.forEach(id=>$(id).disabled=true);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),90000);
  const slowTimer=setTimeout(()=>{
    $('analysisProgressNote').textContent=({en:'Still analyzing. The specialist model may be starting up.',hi:'जाँच जारी है। विशेषज्ञ मॉडल शुरू हो रहा हो सकता है।',mr:'तपासणी सुरू आहे. तज्ज्ञ मॉडेल सुरू होत असू शकते.'})[window.leafcareLanguage?.()||'en'];
  },12000);
  $('analysisProgressNote').textContent=({en:'Checking plant identity and visible symptoms…',hi:'पौधे की पहचान और लक्षणों की जाँच…',mr:'पिकाची ओळख आणि लक्षणे तपासत आहे…'})[window.leafcareLanguage?.()||'en'];
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'X-CSRFToken': csrfToken },
      body: formData,
      signal:controller.signal
    });
    if(requestId!==scanSequence)return;
    let data;
    try {
      data = await response.json();
    } catch (_error) {
      throw new Error(response.ok
        ? 'The server returned an unreadable response. Please try again.'
        : `The request failed (HTTP ${response.status}). Please try again.`);
    }
    if (!response.ok) {
      if(data.code==='crop_identification_uncertain') {
        $('crop').focus();
      }
      if(data.code==='scan_timeout')throw new Error(({en:'Scanner timed out. Retry shortly.',hi:'जाँच में देर हो गई। थोड़ी देर बाद दोबारा कोशिश करें।',mr:'तपासणीसाठी वेळ संपला. थोड्या वेळाने पुन्हा प्रयत्न करा.'})[window.leafcareLanguage?.()||'en']);
      throw new Error(data.error || `Analysis failed (HTTP ${response.status}). Please try again.`);
    }
    if(data?.identification_pending===true){renderIdentificationReview(data);return;}
    if (!data || !data.disease || !data.scan) {
      throw new Error('The model returned an incomplete result. Please try again.');
    }
    displayResult(data);
    recordScan(data.scan);
    toast(data.model_coverage === 'unverified' ? 'Crop reference note saved. Photo diagnosis is not verified for this crop.' : 'AI screening complete. Your result has been saved.');
  } catch (error) {
    $('analysisError').textContent = error.name==='AbortError'
      ? ({en:'The scan took too long to return. Check scan history before retrying; the server may still finish.',hi:'जाँच में अधिक समय लगा। फिर कोशिश करने से पहले जाँच इतिहास देखें; सर्वर अभी पूरा कर सकता है।',mr:'तपासणीला जास्त वेळ लागला. पुन्हा प्रयत्न करण्यापूर्वी इतिहास तपासा; सर्व्हर अजून निकाल पूर्ण करू शकतो.'})[window.leafcareLanguage?.()||'en']
      : (error.message || 'The hosted AI model could not complete the analysis. Please try again.');
    $('analysisError').hidden = false;
    toast($('analysisError').textContent);
  } finally {
    clearTimeout(timeout);clearTimeout(slowTimer);
    fields.forEach(id=>$(id).disabled=false);
    isAnalyzing = false;
    $('analysisLoading').hidden = true;
    button.disabled = !selectedFile;
    button.innerHTML = 'Analyze plant <span>→</span>';
  }
};


function renderFertilizerGuide(crop, status) {
  const language = window.leafcareLanguage ? window.leafcareLanguage() : 'en';
  const copy = {
    en: {
      title:'Fertilizer & nutrient guide', subtitle:'General crop guidance — not a confirmed deficiency diagnosis',
      n:'Supports leafy and stem growth.', p:'Supports root development and flowering.', k:'Supports water balance, plant strength and fruit/tuber quality.',
      caution:'Important: A leaf photo cannot confirm which nutrient is deficient. Fertilizer type and amount depend on soil test, crop stage, variety and local recommendations. Do not apply extra fertilizer to treat a disease.',
      advice:{
        Tomato:'Use well-decomposed compost and a soil-test-based balanced NPK fertilizer. Avoid excess nitrogen once flowering and fruiting begin; adequate potassium is important for fruit development.',
        Potato:'Use compost and an NPK plan based on soil testing. Potassium is important for tuber development; avoid excess nitrogen late in the crop cycle.',
        Chilli:'Use compost and a balanced, soil-test-based NPK plan. Maintain adequate potassium during flowering and fruit development; avoid excess nitrogen that encourages leafy growth.',
        Rice:'Use a soil-test-based rice fertilizer plan, generally with nitrogen, phosphorus and potassium applied at the locally recommended crop stages. Check local guidance before adding zinc or other micronutrients.',
        Other:'Select fertilizer only after identifying the crop and checking soil fertility. Start with a soil test and well-decomposed organic matter where suitable; avoid guessing an NPK grade.'
      }
    },
    hi: {
      title:'खाद और पोषक तत्व सलाह', subtitle:'सामान्य फसल मार्गदर्शन — कमी की पक्की जाँच नहीं',
      n:'पत्तियों और तने की वृद्धि में मदद करता है।', p:'जड़ों के विकास और फूल आने में मदद करता है।', k:'पानी का संतुलन, पौधे की मजबूती और फल/कंद की गुणवत्ता में मदद करता है।',
      caution:'ज़रूरी: केवल पत्ती की फोटो से पोषक तत्वों की कमी की पुष्टि नहीं होती। खाद का प्रकार और मात्रा मिट्टी की जाँच, फसल की अवस्था, किस्म और स्थानीय सलाह पर निर्भर करते हैं। बीमारी के इलाज के लिए अतिरिक्त खाद न डालें।',
      advice:{
        Tomato:'अच्छी तरह सड़ी हुई कम्पोस्ट और मिट्टी की जाँच के आधार पर संतुलित NPK खाद चुनें। फूल और फल आने पर नाइट्रोजन अधिक न दें; फल विकास के लिए पर्याप्त पोटैशियम ज़रूरी है।',
        Potato:'कम्पोस्ट और मिट्टी की जाँच के अनुसार NPK योजना अपनाएँ। कंद विकास के लिए पोटैशियम महत्वपूर्ण है; फसल के अंतिम चरण में अधिक नाइट्रोजन से बचें।',
        Chilli:'कम्पोस्ट और मिट्टी की जाँच पर आधारित संतुलित NPK दें। फूल और फल बनने के दौरान पर्याप्त पोटैशियम रखें; अधिक नाइट्रोजन से पत्तियाँ ज़्यादा बढ़ सकती हैं।',
        Rice:'मिट्टी की जाँच और स्थानीय कृषि सलाह के अनुसार धान के लिए NPK योजना अपनाएँ। जिंक या अन्य सूक्ष्म पोषक तत्व केवल सलाह/कमी की पुष्टि के बाद दें।',
        Other:'फसल की पहचान और मिट्टी की जाँच के बाद ही खाद चुनें। उपयुक्त होने पर अच्छी तरह सड़ी जैविक खाद का उपयोग करें; बिना जाँच NPK ग्रेड का अनुमान न लगाएँ।'
      }
    },
    mr: {
      title:'खत आणि अन्नद्रव्य मार्गदर्शक', subtitle:'पिकासाठी सामान्य मार्गदर्शन — कमतरतेचे निश्चित निदान नाही',
      n:'पाने आणि खोडाच्या वाढीस मदत करते.', p:'मुळांची वाढ आणि फुलधारणेस मदत करते.', k:'पाण्याचा समतोल, रोपाची ताकद आणि फळ/कंद गुणवत्ता सुधारण्यास मदत करते.',
      caution:'महत्त्वाचे: केवळ पानाच्या फोटोवरून अन्नद्रव्यांची कमतरता निश्चित करता येत नाही. खताचा प्रकार व मात्रा माती परीक्षण, पिकाची अवस्था, जात आणि स्थानिक शिफारशींवर अवलंबून असतात. रोग बरा करण्यासाठी जास्त खत देऊ नका.',
      advice:{
        Tomato:'चांगले कुजलेले कंपोस्ट आणि माती परीक्षणानुसार संतुलित NPK खत वापरा. फुलोरा व फळधारणेदरम्यान नत्राचा अतिरेक टाळा; फळांच्या वाढीसाठी पुरेसे पालाश महत्त्वाचे आहे.',
        Potato:'कंपोस्ट आणि माती परीक्षणावर आधारित NPK नियोजन करा. कंद वाढीसाठी पालाश महत्त्वाचे आहे; पीक शेवटच्या टप्प्यात जास्त नत्र देऊ नका.',
        Chilli:'कंपोस्ट आणि माती परीक्षणानुसार संतुलित NPK वापरा. फुलोरा व फळधारणेदरम्यान पुरेसे पालाश द्या; जास्त नत्रामुळे पानांची अनावश्यक वाढ होऊ शकते.',
        Rice:'माती परीक्षण व स्थानिक कृषी सल्ल्यानुसार भातासाठी NPK नियोजन करा. झिंक किंवा इतर सूक्ष्म अन्नद्रव्ये कमतरता/तज्ज्ञ सल्ल्यानंतरच द्या.',
        Other:'पीक ओळखून आणि माती परीक्षण केल्यानंतरच खत निवडा. योग्य असल्यास चांगले कुजलेले सेंद्रिय खत वापरा; तपासणीशिवाय NPK ग्रेड ठरवू नका.'
      }
    }
  };
  const t = copy[language] || copy.en;
  $('fertilizerTitle').textContent=t.title;
  $('fertilizerSubtitle').textContent=t.subtitle;
  $('fertilizerRecommendation').textContent=t.advice[crop] || t.advice.Other;
  $('nutrientN').textContent=t.n;
  $('nutrientP').textContent=t.p;
  $('nutrientK').textContent=t.k;
  $('fertilizerCaution').textContent=t.caution;
}

function renderDetectedPlant(data) {
  const language=window.leafcareLanguage?.()||'en';
  const labels={
    en:['Identified plant','AI estimate — verify the plant before treatment.','Manually selected plant','Selected by you.'],
    hi:['पहचाना गया पौधा','AI का अनुमान — उपचार से पहले पौधे की पुष्टि करें।','स्वयं चुना गया पौधा','आपने चुना है।'],
    mr:['ओळखलेले पीक','AI चा अंदाज — उपचारापूर्वी पिकाची खात्री करा.','स्वतः निवडलेले पीक','तुम्ही निवडले आहे.']
  }[language];
  const automatic=data.crop_identification==='automatic';
  $('detectedPlantLabel').textContent=labels[automatic?0:2];
  $('detectedPlantName').textContent=window.leafcareCropName?.(data.crop,language)||data.crop;
  const verification={
    en:data.cross_checked?'Two models agreed on plant identity; disease remains a screening estimate.':'Single-model estimate only. The model can misidentify unrelated plants or photos.',
    hi:data.cross_checked?'दो मॉडल पौधे की पहचान पर सहमत हैं; रोग का परिणाम अभी अनुमान है।':'स्वतंत्र दृश्य जाँच पूरी नहीं हुई।',
    mr:data.cross_checked?'दोन मॉडेल पिकाच्या ओळखीबाबत सहमत आहेत; रोगाचा निकाल अजून अंदाज आहे.':'स्वतंत्र दृश्य पडताळणी पूर्ण झाली नाही.'
  }[language];
  $('detectedPlantNote').textContent=labels[automatic?1:3]+' '+verification;
}
function displayResult(data) {
  stopScanReading();
  spokenScan = data;
  renderDetectedPlant(data);
  renderVisualSigns(data,'resultVisualSigns');
  $('resultDisease').textContent = window.leafcareDiseaseName?.(data.disease) || data.disease;
  const status = data.health_status || 'Uncertain';
  const statusBadge = $('healthStatus');
  statusBadge.textContent = status;
  statusBadge.className = `health-status ${status === 'Healthy' ? 'healthy' : status === 'Needs attention' ? 'attention' : 'uncertain'}`;
  $('adviceText').textContent = data.advice_i18n?.[window.leafcareLanguage?.()||'en'] || data.advice || 'Follow up with a local agricultural expert to confirm the result.';
  renderFertilizerGuide(data.crop || $('crop').value, status);

  const topPredictions = $('topPredictions');
  topPredictions.replaceChildren();
  if (Array.isArray(data.top_predictions) && data.top_predictions.length) {
    data.top_predictions.slice(0, 3).forEach(item => {
      const row = document.createElement('div');
      row.className = 'top-prediction-row';
      const label = document.createElement('span');
      label.textContent = window.leafcareDiseaseName?.(item.label) || item.label;
      row.append(label);
      topPredictions.appendChild(row);
    });
  } else {
    const unavailable = document.createElement('span');
    unavailable.textContent = 'No alternative predictions were provided.';
    topPredictions.appendChild(unavailable);
  }
  $('resultContent').hidden = false;
}

function isAttentionScan(scan) {
  return scan.health_status !== 'Healthy';
}

function recordScan(scan){
    historyGeneration++;nextBatch=null;
    scans.unshift(scan);
    summary.total++;
    if(scan.health_status==='Healthy')summary.healthy++;
    if(!summary.crops.includes(scan.crop))summary.crops.push(scan.crop);
    if($('history').classList.contains('active-page'))renderHistory();
    updateDashboard();
}
function updateDashboard() {
  $('totalScans').textContent = summary.total;
  $('healthyCount').textContent = summary.healthy;
  $('attentionCount').textContent = summary.total-summary.healthy;
  $('cropCount').textContent = summary.crops.length;
  const recentList = $('recentList');
  if (!scans.length) {
    recentList.className = 'empty-state';
    recentList.innerHTML = '<div class="empty-icon">▧</div><b>No scans yet</b><p>Your recent scan activity will show up here.</p>';
    return;
  }
  recentList.className = 'recent-list';
  recentList.innerHTML = scans.slice(0, 5).map(scan =>
    `<div class="recent-scan-row"><div><b>${escapeHtml(window.leafcareCropName?.(scan.crop) || scan.crop)}</b><small>${escapeHtml(scan.time)}</small></div><div>${escapeHtml(window.leafcareDiseaseName?.(scan.disease) || scan.disease)}</div><div class="history-status">${escapeHtml(scan.health_status)}</div></div>`
  ).join('');
}

function renderHistory() {
  const query = ($('historySearch')?.value || '').trim().toLowerCase();
  const status = $('historyStatus')?.value || 'all';
  const filtered = scans.filter(scan => {
    const matchesQuery = [scan.crop, scan.disease, window.leafcareDiseaseName?.(scan.disease), window.leafcareCropName?.(scan.crop), scan.advice, scan.time].some(value => String(value || '').toLowerCase().includes(query));
    return matchesQuery && (status === 'all' || scan.health_status === status);
  });
  $('moreScans').hidden=scans.length>=summary.total;
  $('moreScans').textContent=({en:'Load older scans',hi:'पुरानी जाँचें देखें',mr:'जुन्या तपासण्या पहा'})[window.leafcareLanguage?.()||'en'];
  $('historyCount').textContent = `${filtered.length} / ${summary.total}`;
  const historyTable = $('historyTable');
  if (!scans.length || !filtered.length) {
    historyTable.className = 'empty-state';
    historyTable.innerHTML = scans.length
      ? '<div class="empty-icon">⌕</div><b>No matching scans</b><p>Try another search or status filter.</p>'
      : '<div class="empty-icon">▤</div><b>No scan records</b><p>Complete your first scan to build your history.</p>';
    return;
  }
  historyTable.className = 'scan-history';
  historyTable.innerHTML = `
    <div class="scan-history-row scan-history-head"><div>PLANT</div><div>DISEASE</div><div>HEALTH</div><div>DATE &amp; TIME</div><div>TREATMENT SUGGESTIONS</div></div>
    ${filtered.map(scan => `
      <article class="scan-history-row">
        <div><small class="history-label">Plant</small><b>${escapeHtml(window.leafcareCropName?.(scan.crop) || scan.crop)}</b></div>
        <div><small class="history-label">Disease</small><span>${escapeHtml(window.leafcareDiseaseName?.(scan.disease) || scan.disease)}</span></div>
        <div><small class="history-label">Health</small><span class="history-status">${escapeHtml(scan.health_status)}</span></div>
        <div><small class="history-label">Scanned</small><span>${escapeHtml(scan.time)}</span></div>
        <div class="history-advice"><small class="history-label">Suggested next steps</small><span>${escapeHtml(scan.advice)}</span></div>
      </article>
    `).join('')}`;
}


$('historySearch').addEventListener('input', ()=>loadOlder(true));
$('historyStatus').addEventListener('change', ()=>loadOlder(true));

$('exportHistory').onclick = async () => {
  if(!await loadOlder(true))return;
  if (!scans.length) { toast('There are no scans to export yet.'); return; }
  const columns = ['Date & time', 'Crop', 'Disease', 'Health status', 'Suggested next steps'];
  const rows = scans.map(scan => [scan.time, window.leafcareCropName?.(scan.crop) || scan.crop, window.leafcareDiseaseName?.(scan.disease) || scan.disease, scan.health_status, scan.advice]);
  const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'leafcare-scan-history.csv';
  document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
  toast('Scan history exported as CSV.');
};

$('printResult').onclick = () => {
  const content = $('resultContent');
  if (content.hidden) return;
  const popup = window.open('', '_blank', 'width=800,height=700');
  if (!popup) { toast('Please allow pop-ups to print your result.'); return; }
  const disease = $('resultDisease').textContent;
  const status = $('healthStatus').textContent;
  const advice = $('adviceText').textContent;
  const predictions = Array.from($('topPredictions').querySelectorAll('span')).map(node => node.textContent);
  const fertilizer = $('fertilizerRecommendation').textContent;
  const nutrientCaution = $('fertilizerCaution').textContent;
  popup.document.write('<!doctype html><html><head><title>LeafCare AI report</title><meta charset="utf-8"><style>body{font:16px Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 24px;color:#24382b}h1{color:#1d714e}.status{font-weight:bold;padding:8px 12px;background:#edf6ef;border-radius:8px;display:inline-block}.box{border:1px solid #dce7df;border-radius:10px;padding:16px;margin:18px 0;line-height:1.6}small{color:#64756b}</style></head><body><h1>LeafCare AI</h1><small>Plant health screening report</small><h2>' + escapeHtml(disease) + '</h2><p class="status">' + escapeHtml(status) + '</p><div class="box"><b>Suggested next steps</b><p>' + escapeHtml(advice) + '</p></div><div class="box"><b>Fertilizer &amp; nutrient guide</b><p>' + escapeHtml(fertilizer) + '</p><small>' + escapeHtml(nutrientCaution) + '</small></div><div class="box"><b>Other likely predictions</b><p>' + predictions.map(escapeHtml).join('<br>') + '</p></div><small>AI screening is not a confirmed diagnosis. Consult a qualified agricultural expert.</small><script>window.onload=()=>window.print()<\/script></body></html>');
  popup.document.close();
};

$('clearHistory').onclick = async () => {
  if (!confirm('Delete all scan history saved to your account?')) return;
  const button = $('clearHistory');
  button.disabled = true;
  try {
    const response = await fetch('/api/history', {
      method: 'DELETE',
      headers: { 'X-CSRFToken': csrfToken }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Scan history could not be deleted.');
    historyGeneration++;nextBatch=null;summary.total=summary.healthy=0;summary.crops=[];
    scans = [];
    updateDashboard();
    renderHistory();
    toast('Your scan history has been deleted.');
  } catch (error) {
    toast(error.message || 'Scan history could not be deleted.');
  } finally {
    button.disabled = false;
  }
};


$('voiceNav').onclick = () => {
  const lang = window.leafcareLanguage?.() || 'en';
  const locale = {en:'en-IN',hi:'hi-IN',mr:'mr-IN'}[lang] || 'en-IN';
  const t = ({
    en:['Farm voice assistant','Ask anything about plants, crops, gardening or farming. Microphone audio may be processed by your browser provider. Questions and conversation may be sent to the AI provider. Include your latest scan only if you choose.','Listen','Ask','Stop','Close','Latest scan','Treatment','Fertilizer','No scan yet. Run a plant scan first.','Ask me any plant or farming question by voice or text.','Microphone unavailable. Type your question instead.','Listening…','Type your question','Ready','Saved treatment advice may be in the language used during the scan.'],
    hi:['कृषि आवाज़ सहायक','पौधों, फसलों, बागवानी या खेती के बारे में कोई भी सवाल पूछें। माइक्रोफोन की आवाज़ ब्राउज़र सेवा द्वारा संसाधित हो सकती है। सवाल और बातचीत AI सेवा को भेजे जा सकते हैं। पिछली जाँच केवल आपकी अनुमति से भेजी जाएगी।','सुनें','पूछें','रोकें','बंद करें','पिछली जाँच','उपचार','खाद','पहले पौधे की जाँच करें।','पौधों या खेती के बारे में अपना सवाल बोलें या लिखें।','माइक्रोफोन उपलब्ध नहीं है। सवाल लिखें।','सुन रहा हूँ…','सवाल लिखें','तैयार','सहेजी गई उपचार सलाह जाँच के समय की भाषा में हो सकती है।'],
    mr:['शेती आवाज सहाय्यक','वनस्पती, पिके, बागकाम किंवा शेतीबद्दल कोणताही प्रश्न विचारा. मायक्रोफोनचा आवाज ब्राउझर सेवेद्वारे प्रक्रिया केला जाऊ शकतो. प्रश्न आणि संवाद AI सेवेला पाठवला जाऊ शकतो. तुमच्या परवानगीनेच शेवटची तपासणी पाठवली जाईल.','ऐका','विचारा','थांबवा','बंद करा','शेवटची तपासणी','उपचार','खत','आधी पिकाची तपासणी करा.','वनस्पती किंवा शेतीबद्दल तुमचा प्रश्न बोला किंवा लिहा.','मायक्रोफोन उपलब्ध नाही. प्रश्न लिहा.','ऐकत आहे…','प्रश्न लिहा','तयार','जतन केलेला उपचार सल्ला तपासणीच्या वेळच्या भाषेत असू शकतो.']
  })[lang] || [];
  if(document.getElementById('farmVoiceDialog')) return;
  const d=document.createElement('dialog'); d.id='farmVoiceDialog';
  d.style.cssText='width:min(94vw,590px);max-height:85vh;overflow:auto;border:1px solid #dcebdc;border-radius:18px;padding:24px;background:white;color:#234332;box-shadow:0 20px 80px #0003';
  d.innerHTML='<h2 style="margin:0 0 12px">🎙 '+t[0]+'</h2><p>'+t[1]+'</p><form style="display:flex;gap:8px"><input style="min-width:0;flex:1;padding:10px;border:1px solid #cbdacf;border-radius:8px" maxlength="1000" aria-label="'+t[13]+'" placeholder="'+t[13]+'"><button class="primary">'+t[3]+'</button></form><p role="status" style="margin:12px 0"></p><div aria-live="polite" style="padding:14px;background:#f0f7ef;border-radius:10px;line-height:1.6"></div><div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap"><button type="button" class="primary" data-action="mic">🎙 '+t[2]+'</button><button type="button" class="secondary" data-action="stop">'+t[4]+'</button><button type="button" class="secondary" data-action="close">'+t[5]+'</button></div>';
  document.body.append(d);
  const input=d.querySelector('input'), state=d.querySelector('[role=status]'), answer=d.querySelector('[aria-live]');
  const mic=d.querySelector('[data-action=mic]'); let recognition=null; let pending=null; const history=[]; let lastReply='',lastQuestion='';
  const copy=({en:['Hands-free conversation','Listening','Thinking','Speaking','Conversation','Clear conversation','Say stop to end listening'],hi:['बिना हाथ लगाए बातचीत','सुन रहा हूँ','सोच रहा हूँ','बोल रहा हूँ','बातचीत','बातचीत मिटाएँ','सुनना बंद करने के लिए रुको कहें'],mr:['हात न लावता संवाद','ऐकत आहे','विचार करत आहे','बोलत आहे','संवाद','संवाद मिटवा','ऐकणे थांबवण्यासाठी थांब म्हणा']})[lang];
  let handsFree=false, activeSpeech=null, restartTimer=null;
  const toolbar=document.createElement('div');toolbar.className='assistant-toolbar';
  const orb=document.createElement('div');orb.className='assistant-orb';orb.setAttribute('aria-hidden','true');orb.innerHTML='<i></i><i></i><i></i><i></i>';
  const toggle=document.createElement('label');const check=document.createElement('input');check.type='checkbox';toggle.append(check,document.createTextNode(' '+copy[0]));toolbar.append(orb,toggle);
  const transcript=document.createElement('div');transcript.className='assistant-transcript';transcript.setAttribute('aria-label',copy[4]);
  const clear=document.createElement('button');clear.type='button';clear.className='secondary';clear.textContent=copy[5];toolbar.append(clear);
  d.insertBefore(toolbar,d.querySelector('form'));d.insertBefore(transcript,d.querySelector('form'));
  const extra=({
    en:{quick:'Common farming questions',prompts:['How do I know when to water my plants?','Why are my leaves turning yellow?','What is soil pH?','How do I choose fertilizer for my crop?','What is soil moisture?','What is water pH?','How do I choose a crop?'],replay:'Read again',retry:'Retry question',detail:'More detail',scan:'Use my latest scan in the answer',latest:'Explain my latest scan',built:'Quick farming guide',ai:'AI answer',failed:'Could not get an answer. Please try again or choose a common question.',noSpeech:'No speech heard. Tap the microphone and try again.',denied:'Microphone access denied. Allow access in browser settings or type your question.',network:'Voice recognition is unavailable. Type your question.',simpler:'Explain more simply',simplify:'Please explain your previous answer using even simpler words.'},
    hi:{quick:'खेती के आम सवाल',prompts:['पौधों को पानी कब देना चाहिए?','पत्ते पीले क्यों हो रहे हैं?','मिट्टी का pH क्या है?','फसल के लिए खाद कैसे चुनें?','मिट्टी की नमी क्या है?','पानी का pH क्या है?','कौन सी फसल उगाऊँ?'],replay:'फिर सुनें',retry:'फिर पूछें',detail:'थोड़ा विस्तार से',scan:'मेरी पिछली जाँच का उपयोग करें',latest:'मेरी पिछली जाँच समझाएँ',built:'खेती की सरल जानकारी',ai:'AI का उत्तर',failed:'उत्तर नहीं मिला। फिर कोशिश करें या आम सवाल चुनें।',noSpeech:'आवाज़ नहीं सुनाई दी। माइक्रोफोन दबाकर फिर बोलें।',denied:'माइक्रोफोन की अनुमति नहीं है। अनुमति दें या सवाल लिखें।',network:'आवाज़ पहचान उपलब्ध नहीं है। सवाल लिखें।',simpler:'और सरल समझाएँ',simplify:'पिछला उत्तर और आसान शब्दों में समझाइए।'},
    mr:{quick:'शेतीचे सामान्य प्रश्न',prompts:['पिकांना पाणी कधी द्यावे?','पाने पिवळी का पडत आहेत?','मातीचा pH म्हणजे काय?','पिकासाठी खत कसे निवडावे?','मातीतील ओलावा म्हणजे काय?','पाण्याचा pH म्हणजे काय?','कोणते पीक घ्यावे?'],replay:'पुन्हा ऐका',retry:'पुन्हा विचारा',detail:'थोडे सविस्तर',scan:'माझ्या शेवटच्या तपासणीचा वापर करा',latest:'माझी शेवटची तपासणी समजावून सांगा',built:'शेतीची सोपी माहिती',ai:'AI चे उत्तर',failed:'उत्तर मिळाले नाही. पुन्हा प्रयत्न करा किंवा सामान्य प्रश्न निवडा.',noSpeech:'आवाज ऐकू आला नाही. मायक्रोफोन दाबून पुन्हा बोला.',denied:'मायक्रोफोनची परवानगी नाही. परवानगी द्या किंवा प्रश्न लिहा.',network:'आवाज ओळख उपलब्ध नाही. प्रश्न लिहा.',simpler:'अजून सोप्या शब्दांत',simplify:'मागील उत्तर अजून सोप्या शब्दांत समजावून सांगा.'}
  })[lang];
  const form=d.querySelector('form');
  const voiceLabels=({
    en:{voice:'Voice / accent',auto:'Automatic (best matching voice)',speed:'Speaking speed',slow:'Slow',normal:'Natural',fast:'Fast',read:'Read answers aloud',confirm:'Check the words and press Ask.',privacy:'Voice playback may use your device or browser voice provider.'},
    hi:{voice:'आवाज़ / उच्चारण',auto:'अपने आप सही आवाज़ चुनें',speed:'बोलने की गति',slow:'धीमी',normal:'सामान्य',fast:'तेज',read:'उत्तर बोलकर सुनाएँ',confirm:'शब्द जाँचें और पूछें दबाएँ।',privacy:'उत्तर सुनाने के लिए आपके उपकरण या ब्राउज़र की आवाज़ सेवा का उपयोग हो सकता है।'},
    mr:{voice:'आवाज / उच्चार',auto:'योग्य आवाज आपोआप निवडा',speed:'बोलण्याचा वेग',slow:'हळू',normal:'नैसर्गिक',fast:'जलद',read:'उत्तर मोठ्याने वाचा',confirm:'शब्द तपासा आणि विचारा दाबा.',privacy:'उत्तर वाचण्यासाठी उपकरण किंवा ब्राउझरची आवाज सेवा वापरली जाऊ शकते.'}
  })[lang];
  const quick=document.createElement('div');quick.className='assistant-quick';
  const heading=document.createElement('strong');heading.textContent=extra.quick;quick.append(heading);
  for(const prompt of extra.prompts){const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=prompt;button.onclick=()=>{if(pending)return;history.length=0;scanCheck.checked=false;input.value=prompt;ask();};quick.append(button);}
  const scanOpt=document.createElement('label');scanOpt.className='assistant-setting';
  const scanCheck=document.createElement('input');scanCheck.type='checkbox';scanOpt.append(scanCheck,document.createTextNode(' '+extra.scan));
  const detailOpt=document.createElement('label');detailOpt.className='assistant-setting';
  const detailCheck=document.createElement('input');detailCheck.type='checkbox';detailOpt.append(detailCheck,document.createTextNode(' '+extra.detail));
  const settings=document.createElement('div');settings.className='assistant-settings';settings.append(scanOpt,detailOpt);
  const audioOpt=document.createElement('label');audioOpt.className='assistant-setting';
  const audioCheck=document.createElement('input');audioCheck.type='checkbox';audioCheck.checked=true;
  audioOpt.append(audioCheck,document.createTextNode(' '+voiceLabels.read));
  // Choose a matching voice and natural speed automatically. The only choice
  // left is permission to send answer text to the online speech provider.
  const naturalRate=.92;
  const neuralLabels=({
    en:{allow:'Allow automatic AI voice',deviceOnly:'Use device voice only',note:'For a more natural voice, allow answer text to be sent to the online speech provider. Usage may be charged. Your choice is remembered on this browser.',loading:'Preparing natural AI voice…',playing:'Natural AI voice · automatic',fallback:'Online voice unavailable. Using the best device voice instead.',device:'Automatic device voice · natural speed',ready:'Natural AI voice · ready',unconfigured:'Automatic device voice · online voice is not configured for this language.',groq:'English AI accent may differ from Indian English.',checking:'Choosing the best available voice…'},
    hi:{allow:'अपने आप AI आवाज़ की अनुमति दें',deviceOnly:'केवल उपकरण की आवाज़',note:'अधिक स्वाभाविक आवाज़ के लिए उत्तर ऑनलाइन आवाज़ सेवा को भेजने की अनुमति दें। शुल्क लग सकता है। आपकी पसंद इस ब्राउज़र में याद रखी जाएगी।',loading:'स्वाभाविक AI आवाज़ तैयार हो रही है…',playing:'स्वाभाविक AI आवाज़ · अपने आप',fallback:'ऑनलाइन आवाज़ उपलब्ध नहीं है। उपकरण की सबसे अच्छी आवाज़ चल रही है।',device:'उपकरण की आवाज़ · सामान्य गति',ready:'स्वाभाविक AI आवाज़ · तैयार',unconfigured:'उपकरण की आवाज़ · इस भाषा की ऑनलाइन आवाज़ सेट नहीं है।',groq:'अंग्रेज़ी का उच्चारण भारतीय अंग्रेज़ी से अलग हो सकता है।',checking:'उपलब्ध आवाज़ चुन रहे हैं…'},
    mr:{allow:'आपोआप AI आवाज वापरण्यास परवानगी द्या',deviceOnly:'फक्त उपकरणाचा आवाज',note:'अधिक नैसर्गिक आवाजासाठी उत्तर ऑनलाइन आवाज सेवेला पाठवण्याची परवानगी द्या. शुल्क लागू शकते. तुमची निवड या ब्राउझरमध्ये लक्षात ठेवली जाईल.',loading:'नैसर्गिक AI आवाज तयार होत आहे…',playing:'नैसर्गिक AI आवाज · आपोआप',fallback:'ऑनलाइन आवाज उपलब्ध नाही. उपकरणातील योग्य आवाज वापरत आहे.',device:'उपकरणाचा आवाज · नैसर्गिक वेग',ready:'नैसर्गिक AI आवाज · तयार',unconfigured:'उपकरणाचा आवाज · या भाषेसाठी ऑनलाइन आवाज सेट केलेला नाही.',groq:'इंग्रजीचा उच्चार भारतीय इंग्रजीपेक्षा वेगळा असू शकतो.',checking:'योग्य उपलब्ध आवाज निवडत आहे…'}
  })[lang];
  const preferenceKey='leafcare-online-voice-v1:'+document.body.dataset.voiceAccount;
  let voicePermission='unset',voiceEngine=null;
  try{const saved=localStorage.getItem(preferenceKey);if(saved==='allow'||saved==='device')voicePermission=saved;}catch(_){}
  const voiceMode=document.createElement('small');voiceMode.className='assistant-voice-note';voiceMode.setAttribute('role','status');voiceMode.textContent=neuralLabels.checking;
  const neuralNote=document.createElement('small');neuralNote.className='assistant-voice-note';neuralNote.textContent=neuralLabels.note;
  const permissionButton=document.createElement('button');permissionButton.type='button';permissionButton.className='secondary assistant-permission';permissionButton.hidden=true;
  function updateVoiceMode(){
    permissionButton.hidden=!voiceEngine;
    neuralNote.hidden=!voiceEngine;
    permissionButton.textContent=voicePermission==='allow'?neuralLabels.deviceOnly:neuralLabels.allow;
    voiceMode.textContent=!voiceEngine?neuralLabels.unconfigured:leafcareAutoVoiceMode(voicePermission,voiceEngine)==='online'?neuralLabels.ready:neuralLabels.device;
    neuralNote.textContent=neuralLabels.note+(voiceEngine==='groq'?' '+neuralLabels.groq:'');
  }
  permissionButton.onclick=()=>{
    if(!voiceEngine)return;
    // Stop any current online playback before revoking permission.
    stop();handsFree=false;check.checked=false;
    voicePermission=voicePermission==='allow'?'device':'allow';
    try{localStorage.setItem(preferenceKey,voicePermission);}catch(_){}
    updateVoiceMode();
  };
  settings.append(audioOpt,voiceMode,neuralNote,permissionButton);
  const voiceReady=fetch('/api/assistant/voice-options',{cache:'no-store'}).then(r=>{
    if(!r.ok)throw Error('voice options unavailable');
    return r.json();
  }).then(data=>{
    voiceEngine=['azure','groq'].includes(data.engines?.[lang])?data.engines[lang]:null;
    if(d.open)updateVoiceMode();
    return voiceEngine;
  }).catch(()=>{if(d.open)updateVoiceMode();return null;});
  const latest=document.createElement('button');latest.type='button';latest.className='secondary';latest.textContent=extra.latest;latest.onclick=()=>{if(pending)return;scanCheck.checked=true;input.value=extra.latest;ask();};quick.append(latest);
  d.insertBefore(quick,form);d.insertBefore(settings,form);
  const tools=document.createElement('div');tools.className='assistant-reply-tools';
  const source=document.createElement('small');source.className='assistant-source';
  const buttonFor=(label,action)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.disabled=true;b.onclick=action;tools.append(b);return b;};
  const replay=buttonFor(extra.replay,()=>{if(lastReply&&!pending){stop();speak(lastReply);}});
  const retry=buttonFor(extra.retry,()=>{if(lastQuestion&&!pending){input.value=lastQuestion;ask();}});
  const simpler=buttonFor(extra.simpler,()=>{if(pending)return;input.value=extra.simplify;detailCheck.checked=false;ask();});
  answer.before(source);answer.after(tools);
  function bubble(role,text){const p=document.createElement('p');p.className='assistant-'+role;p.textContent=text;transcript.append(p);while(transcript.children.length>20)transcript.firstChild.remove();transcript.scrollTop=transcript.scrollHeight;}
  function phase(name){d.dataset.phase=name;}
  function resume(){if(handsFree&&d.open&&!document.hidden){clearTimeout(restartTimer);restartTimer=setTimeout(()=>{if(handsFree&&d.open&&!document.hidden&&!pending&&!recognition&&!activeSpeech)mic.click();},450);}}
  check.onchange=()=>{handsFree=check.checked;if(handsFree){mic.click();}else{stop();}};
  clear.onclick=()=>{handsFree=false;check.checked=false;stop();history.length=0;transcript.replaceChildren();answer.textContent=t[10];lastReply='';lastQuestion='';source.textContent='';replay.disabled=retry.disabled=simpler.disabled=true;};
  state.textContent=t[14]; answer.textContent=t[10];
  function stop(){clearTimeout(restartTimer);const oldSpeech=activeSpeech;activeSpeech=null;oldSpeech?.cancel();phase('idle');if(pending){pending.abort();pending=null;}if(recognition){const old=recognition;recognition=null;try{old.abort();}catch(_){}} if('speechSynthesis' in window) speechSynthesis.cancel(); state.textContent=t[14];}
  const voiceNotice={en:'Matching voice unavailable. You can still read the answer.',hi:'हिंदी आवाज़ उपलब्ध नहीं है। उत्तर पढ़ सकते हैं।',mr:'मराठी आवाज उपलब्ध नाही. उत्तर वाचू शकता.'}[lang];
  function speak(message){
    if(voicePermission!=='allow'){speakDevice(message);return;}
    const gate={cancel(){}};activeSpeech=gate;phase('thinking');state.textContent=neuralLabels.checking;
    voiceReady.then(engine=>{
      if(activeSpeech!==gate||!d.open)return;
      activeSpeech=null;
      if(leafcareAutoVoiceMode(voicePermission,engine)==='online')speakOnline(message);
      else {voiceMode.textContent=neuralLabels.unconfigured;speakDevice(message,true);}
    });
  }
  function speakOnline(message){
    const parts=voiceParts(leafcareSpeechText(message,lang));
    function playPart(index){
    const started=Date.now();
    const controller=new AbortController();let audio=null,url=null,done=false;
    const timeout=setTimeout(()=>controller.abort(),38000);
    const player={cancel(){done=true;clearTimeout(timeout);controller.abort();if(audio){audio.pause();audio.removeAttribute('src');audio.load();}if(url)URL.revokeObjectURL(url);}};
    activeSpeech=player;phase('thinking');state.textContent=neuralLabels.loading;voiceMode.textContent=neuralLabels.loading;
    function fallback(){if(done||activeSpeech!==player)return;player.cancel();activeSpeech=null;voiceMode.textContent=neuralLabels.fallback;speakDevice(parts.slice(index).join(" "),true);}
    (async()=>{
      try{
        const clean=parts[index];
        const response=await fetch('/api/assistant/speech',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrfToken},body:JSON.stringify({text:clean,language:lang,consent:true}),signal:controller.signal});
        if(!response.ok||!response.headers.get('Content-Type')?.startsWith('audio/'))throw Error('voice unavailable');
        const blob=await response.blob();if(done||activeSpeech!==player)return;
        clearTimeout(timeout);url=URL.createObjectURL(blob);audio=new Audio(url);
        audio.playbackRate=1;
        audio.onended=()=>{if(done||activeSpeech!==player)return;player.cancel();activeSpeech=null;
          if(index+1<parts.length){
            const timer=setTimeout(()=>{if(activeSpeech===pause&&d.open)playPart(index+1);},Math.max(0,8300-(Date.now()-started)));
            const pause={cancel(){clearTimeout(timer);}};activeSpeech=pause;return;
          }
          phase('idle');state.textContent=t[14];resume();};
        audio.onerror=fallback;
        await audio.play();if(done||activeSpeech!==player)return;
        phase('speaking');state.textContent=copy[3];voiceMode.textContent=neuralLabels.playing;
      }catch(e){fallback();}
    })();
    }
    if(parts.length)playPart(0);else speakDevice(message,true);
  }
  function speakDevice(message, isFallback=false, waited=false){
    if(!isFallback)voiceMode.textContent=neuralLabels.device;
    function voiceFailed(){activeSpeech=null;handsFree=false;check.checked=false;phase('idle');if(d.open)state.textContent=voiceNotice;}
    if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){voiceFailed();return;}
    const voices=leafcareVoices(locale);
    const voice=voices[0];
    if(!voice && !window.speechSynthesis.getVoices().length && !waited){
      const wait={cancel(){clearTimeout(timer);speechSynthesis.removeEventListener?.('voiceschanged',retryVoice);}};
      function retryVoice(){if(activeSpeech!==wait)return;wait.cancel();activeSpeech=null;speakDevice(message,isFallback,true);}
      activeSpeech=wait;
      const timer=setTimeout(retryVoice,1500);
      speechSynthesis.addEventListener?.('voiceschanged',retryVoice);
      return;
    }
    if(!voice){voiceFailed();return;}
    activeSpeech?.cancel();
    const player=leafcareSpeechPlayer(message,{lang,locale,voice,rate:naturalRate,
      onEnd:()=>{if(activeSpeech!==player)return;activeSpeech=null;phase('idle');state.textContent=t[14];resume();},
      onError:()=>{if(activeSpeech===player)voiceFailed();}
    });
    activeSpeech=player;phase('speaking');state.textContent=copy[3];player.start();
  }
  function reply(intent){
    stop(); const scan=scans[0]; let message=t[10];
    if(intent && !scan) message=t[9];
    else if(intent==='scan') message=(window.leafcareCropName?.(scan.crop,lang) || scan.crop)+' — '+(window.leafcareDiseaseName?.(scan.disease,lang) || scan.disease)+'. '+(({hi:{Healthy:'स्वस्थ','Needs attention':'ध्यान देने की जरूरत',Uncertain:'अनिश्चित'},mr:{Healthy:'निरोगी','Needs attention':'लक्ष देणे आवश्यक',Uncertain:'अनिश्चित'}})[lang]?.[scan.health_status]||scan.health_status);
    else if(intent==='treatment') message=lang==='en'?t[15]+' '+scan.advice:({hi:'सहेजी गई सलाह का अनुवाद अभी उपलब्ध नहीं है। रोग की पुष्टि के लिए कृषि विशेषज्ञ से संपर्क करें।',mr:'जतन केलेल्या सल्ल्याचे भाषांतर सध्या उपलब्ध नाही. रोगाची खात्री करण्यासाठी कृषी तज्ज्ञांचा सल्ला घ्या.'})[lang];
    else if(intent==='fertilizer'){
      const saved=Array.from(document.querySelectorAll('#fertilizerCard [id]')).map(el=>[el,el.textContent]);
      renderFertilizerGuide(scan.crop,scan.health_status);
      message=$('fertilizerRecommendation').textContent+' '+$('fertilizerCaution').textContent;
      saved.forEach(([el,value])=>el.textContent=value);
    }
    answer.textContent=message;bubble('assistant',message);
    speak(message);
  }
  async function ask(intent=null){
    const question=input.value.trim(); if(!question||pending)return; if(question.length>1000){state.textContent=extra.failed;return;} lastQuestion=question;retry.disabled=true; if(/^(stop|cancel|रुको|रुकिए|थांब|थांबा)[.!। ]*$/i.test(question)){handsFree=false;check.checked=false;stop();input.value='';return;} bubble('user',question);
    stop();
    const controller=new AbortController(); pending=controller;phase('thinking'); const timeout=setTimeout(()=>controller.abort(),30000); source.textContent='';
    state.textContent=({en:'Thinking…',hi:'सोच रहा हूँ…',mr:'विचार करत आहे…'})[lang];
    try{
      const response=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrfToken},body:JSON.stringify({question,language:lang,history,include_scan:scanCheck.checked,detailed:detailCheck.checked}),signal:controller.signal});
      const data=await response.json();
      if(!response.ok||!data.reply)throw Error(data.error||'unavailable');
      if(pending!==controller)return;
      pending=null;state.textContent=t[14];
      history.push({role:'user',content:question},{role:'assistant',content:data.reply});if(history.length>8)history.splice(0,history.length-8);
      lastReply=data.reply;source.textContent=data.source==='built_in'?extra.built:extra.ai;replay.disabled=false;retry.disabled=false;simpler.disabled=data.source==='built_in';answer.textContent=data.reply;input.value='';bubble('assistant',data.reply);
      phase('idle');if(audioCheck.checked){speak(data.reply);}else{handsFree=false;check.checked=false;}
    }catch(e){
      if(pending!==controller)return;
      pending=null;const q=question.toLowerCase();
      let unavailable={en:'I cannot reach the AI service right now. Please try again shortly.',hi:'अभी AI सेवा से संपर्क नहीं हो पा रहा है। कृपया थोड़ी देर बाद फिर कोशिश करें।',mr:'सध्या AI सेवेशी संपर्क होत नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.'}[lang];const errors={assistant_edge_blocked:['Groq blocked the server connection at its security gateway. The administrator should check hosting network access.','Groq ने सर्वर कनेक्शन को सुरक्षा स्तर पर रोक दिया है। व्यवस्थापक को सर्वर नेटवर्क जाँचना चाहिए।','Groq ने सर्व्हर कनेक्शन सुरक्षा स्तरावर अडवले आहे. प्रशासकाने सर्व्हर नेटवर्क तपासावे.'],assistant_model_blocked_project:['This AI model is blocked in Groq project settings. Ask the project administrator to allow it.','Groq प्रोजेक्ट सेटिंग में यह AI मॉडल ब्लॉक है। प्रोजेक्ट व्यवस्थापक से अनुमति लें।','Groq प्रकल्प सेटिंगमध्ये हे AI मॉडेल ब्लॉक आहे. प्रकल्प प्रशासकाशी संपर्क साधा.'],assistant_model_blocked_org:['This AI model is blocked by Groq organization permissions.','Groq संगठन की अनुमति सेटिंग इस AI मॉडल को रोक रही है।','Groq संस्थेच्या परवानगी सेटिंगमध्ये हे AI मॉडेल ब्लॉक आहे.'],assistant_model_terms:['Groq requires the model terms to be accepted in its console.','Groq कंसोल में मॉडल की शर्तें स्वीकार करनी होंगी।','Groq कन्सोलमध्ये मॉडेलच्या अटी स्वीकाराव्या लागतील.'],assistant_provider_forbidden:['Groq refused access (HTTP 403). Check the Groq project and API key restrictions.','Groq ने प्रवेश नाकारला (HTTP 403). प्रोजेक्ट आणि API कीची परवानगी तपासा.','Groq ने प्रवेश नाकारला (HTTP 403). प्रकल्प आणि API कीवरील निर्बंध तपासा.'],assistant_not_configured:['AI setup is incomplete. The administrator must configure the API key.','AI सेटअप अधूरा है। व्यवस्थापक को API कुंजी सेट करनी होगी।','AI सेटअप अपूर्ण आहे. व्यवस्थापकाने API की सेट करावी.'],assistant_invalid_key:['The AI API key is invalid. Contact the administrator.','AI की अमान्य है। व्यवस्थापक से संपर्क करें।','AI की अवैध आहे. व्यवस्थापकाशी संपर्क साधा.'],assistant_rate_limited:['The AI service is busy or its usage limit is reached. Try again later.','AI सेवा व्यस्त है या उपयोग सीमा पूरी हो गई है। बाद में कोशिश करें।','AI सेवा व्यस्त आहे किंवा वापर मर्यादा संपली आहे. नंतर प्रयत्न करा.'],assistant_language_unavailable:['The AI could not answer in the selected language. Please try again.','AI चुनी हुई भाषा में जवाब नहीं दे पाया। फिर कोशिश करें।','AI निवडलेल्या भाषेत उत्तर देऊ शकला नाही. पुन्हा प्रयत्न करा.']};if(Object.hasOwn(errors,e.message))unavailable=errors[e.message][({en:0,hi:1,mr:2})[lang]];handsFree=false;check.checked=false;answer.textContent=unavailable;bubble('assistant',unavailable);phase('idle');
      state.textContent=extra.failed;retry.disabled=false;
    }finally{clearTimeout(timeout);if(pending===controller){pending=null;phase('idle');retry.disabled=false;}}
  }
  d.querySelector('form').onsubmit=e=>{e.preventDefault();ask();};
  d.querySelectorAll('[data-intent]').forEach(b=>b.onclick=()=>{if(pending)return;const intent=b.dataset.intent;scanCheck.checked=true;input.value=({en:{scan:'Explain my latest scan',treatment:'What treatment should I consider for my latest scan?',fertilizer:'What fertilizer guidance applies to my latest scan?'},hi:{scan:'मेरी पिछली जाँच का परिणाम समझाइए।',treatment:'पिछली जाँच के अनुसार क्या उपचार करना चाहिए?',fertilizer:'मेरी फसल के लिए खाद की क्या सलाह है?'},mr:{scan:'माझ्या शेवटच्या तपासणीचा निकाल समजावून सांगा.',treatment:'शेवटच्या तपासणीनुसार कोणते उपचार करावेत?',fertilizer:'माझ्या पिकासाठी खताचा काय सल्ला आहे?'}})[lang][intent];ask(intent);});
  mic.onclick=()=>{stop();const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){handsFree=false;check.checked=false;state.textContent=t[11];return;} const rec=new R();recognition=rec;rec.lang=locale;rec.interimResults=true;rec.onresult=e=>{if(recognition!==rec)return;const result=e.results[e.results.length-1];input.value=result[0].transcript;if(!result.isFinal)return;recognition=null;try{rec.stop();}catch(e){}if(handsFree||/^(stop|cancel|रुको|रुकिए|थांब|थांबा)[.!। ]*$/i.test(input.value.trim()))ask();else{phase('idle');state.textContent=voiceLabels.confirm;input.focus();}};rec.onerror=e=>{if(recognition===rec){recognition=null;handsFree=false;check.checked=false;phase('idle');state.textContent=e.error==='not-allowed'||e.error==='service-not-allowed'?extra.denied:e.error==='no-speech'?extra.noSpeech:extra.network;}};rec.onend=()=>{if(recognition===rec){recognition=null;handsFree=false;check.checked=false;phase('idle');state.textContent=extra.noSpeech;}};try{rec.start();phase('listening');state.textContent=t[12];}catch(e){recognition=null;handsFree=false;check.checked=false;phase('idle');state.textContent=t[11];}};
  d.querySelector('[data-action=stop]').onclick=()=>{handsFree=false;check.checked=false;stop();};
  d.querySelector('[data-action=close]').onclick=()=>d.close();
  const visibility=()=>{if(document.hidden){handsFree=false;check.checked=false;stop();}};document.addEventListener('visibilitychange',visibility);d.addEventListener('close',()=>{handsFree=false;stop();document.removeEventListener('visibilitychange',visibility);d.remove();});
  d.showModal();
};

function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => element.classList.remove('show'), 3500);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

updateDashboard();

$('homeMic').addEventListener('click',()=> $('voiceNav').click());

let spokenScan = null;
let scanUtterance = null;
const scanVoiceCopy = {
 en:{intro:'Plant screening result.',crop:'Crop:',disease:'Possible disease:',status:'Health status:',advice:'Suggested next steps:',fert:'Fertilizer guidance:',reading:'Reading your result…',unavailable:'Voice playback is unavailable in this browser.',error:'Could not play the result. Check your browser voice settings.',healthy:'Healthy',attention:'Needs attention',uncertain:'Uncertain'},
 hi:{intro:'पौधे की जाँच का परिणाम।',crop:'फसल:',disease:'संभावित रोग:',status:'स्वास्थ्य स्थिति:',advice:'अगले कदम:',fert:'खाद की सलाह:',reading:'परिणाम पढ़ रहा हूँ…',unavailable:'इस ब्राउज़र में आवाज़ उपलब्ध नहीं है।',error:'आवाज़ नहीं चल सकी। ब्राउज़र की सेटिंग जाँचें।',healthy:'स्वस्थ',attention:'ध्यान देने की ज़रूरत',uncertain:'अनिश्चित'},
 mr:{intro:'पिकाच्या तपासणीचा निकाल.',crop:'पीक:',disease:'संभाव्य रोग:',status:'आरोग्य स्थिती:',advice:'पुढील उपाय:',fert:'खताचा सल्ला:',reading:'निकाल वाचत आहे…',unavailable:'या ब्राउझरमध्ये आवाज उपलब्ध नाही.',error:'आवाज सुरू झाला नाही. ब्राउझर सेटिंग तपासा.',healthy:'निरोगी',attention:'लक्ष देणे आवश्यक',uncertain:'अनिश्चित'}
};
function stopScanReading(){
  if(scanUtterance){const old=scanUtterance;scanUtterance=null;old.cancel();}
  $('readScan').disabled=false;
  $('stopScanVoice').disabled=true;
  $('scanVoiceStatus').textContent='';
}
$('stopScanVoice').onclick=stopScanReading;
$('readScan').onclick=()=>{
  if(!spokenScan || $('resultContent').hidden)return;
  const lang=window.leafcareLanguage?.()||'en';
  const t=scanVoiceCopy[lang]||scanVoiceCopy.en;
  if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){$('scanVoiceStatus').textContent=t.unavailable;return;}
  stopScanReading();
  speechSynthesis.cancel();
  renderFertilizerGuide(spokenScan.crop,spokenScan.health_status);
  const status=spokenScan.health_status==='Healthy'?t.healthy:spokenScan.health_status==='Needs attention'?t.attention:t.uncertain;
  const message=[t.intro,t.crop+' '+(window.leafcareCropName?.(spokenScan.crop,lang) || spokenScan.crop),t.disease+' '+(window.leafcareDiseaseName?.(spokenScan.disease,lang) || spokenScan.disease),t.status+' '+status,t.advice+' '+$('adviceText').textContent,t.fert+' '+$('fertilizerRecommendation').textContent,$('fertilizerCaution').textContent].join('. ');
  const locale={en:'en-IN',hi:'hi-IN',mr:'mr-IN'}[lang]||'en-IN';
  const voice=indianSpeechVoice(locale);
  if(!voice){$('scanVoiceStatus').textContent=t.unavailable;return;}
  const player=leafcareSpeechPlayer(message,{lang,locale,voice,rate:.92,
    onEnd:()=>{if(scanUtterance===player)stopScanReading();},
    onError:()=>{if(scanUtterance===player){stopScanReading();$('scanVoiceStatus').textContent=t.error;}}
  });
  scanUtterance=player;
  $('readScan').disabled=true;$('stopScanVoice').disabled=false;$('scanVoiceStatus').textContent=t.reading;
  player.start();
};
document.addEventListener('leafcare:languagechange',stopScanReading);
$('voiceNav').addEventListener('click',stopScanReading,true);

const themeToggle=$('themeToggle');
function syncTheme(){
 const dark=document.documentElement.dataset.theme==='dark';
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#071923':'#f1f7f5');
 themeToggle.setAttribute('aria-pressed',String(dark));
 themeToggle.setAttribute('aria-label',dark?'Light mode':'Dark mode');
 themeToggle.firstElementChild.textContent=dark?'☀':'☾';
 themeToggle.lastElementChild.textContent=dark?'Light mode':'Dark mode';
 window.leafcareTranslate?.();
}
themeToggle.onclick=()=>{
 const dark=document.documentElement.dataset.theme!=='dark';
 document.documentElement.dataset.theme=dark?'dark':'light';
 try{localStorage.setItem('leafcare-theme',dark?'dark':'light');}catch(e){}
 syncTheme();
};
syncTheme();

/* Falling leaves on scan actions, without delaying navigation or analysis. */
document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(!button || button.disabled || !button.matches('.home-actions .primary,.hero-button,#analyzeBtn,[data-target="scanner"]'))return;
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 document.querySelector('.leaf-fall-layer')?.remove();
 const layer=document.createElement('div');layer.className='leaf-fall-layer';layer.setAttribute('aria-hidden','true');
 const rect=button.getBoundingClientRect();
 for(let i=0;i<22;i++){
  const leaf=document.createElement('span');leaf.className='falling-farm-leaf';
  leaf.style.setProperty('--x',Math.max(0,Math.min(window.innerWidth-25,rect.left+rect.width/2+(Math.random()-.5)*Math.min(window.innerWidth,560)))+'px');
  leaf.style.setProperty('--drift',((Math.random()-.5)*240)+'px');
  leaf.style.setProperty('--spin',((Math.random()-.5)*1000)+'deg');
  leaf.style.setProperty('--duration',(1.6+Math.random()*1.1)+'s');
  leaf.style.setProperty('--delay',(Math.random()*.4)+'s');
  leaf.style.setProperty('--size',(15+Math.random()*18)+'px');
  leaf.innerHTML='<svg viewBox="0 0 40 52" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="leafTone'+i+'" x2="1" y2="1"><stop stop-color="#a4bc62"/><stop offset=".48" stop-color="#527d37"/><stop offset="1" stop-color="#294c2a"/></linearGradient></defs><path d="M20 46C-5 33 1 13 35 2c9 28-1 43-15 44Z" fill="url(#leafTone'+i+')"/><path d="M12 51 30 10M19 36 7 23M23 27 34 19M26 19 17 12" stroke="#d0dba0" stroke-width=".8" fill="none"/></svg>';
  layer.appendChild(leaf);
 }
 document.body.appendChild(layer);setTimeout(()=>layer.remove(),3300);
},true);

/* Contextual motion for non-scan controls. Delegation also covers dynamic dialogs. */
document.addEventListener('click',event=>{
 const b=event.target.closest('button,summary');
 if(!b||b.disabled||b.matches('.home-actions .primary,.hero-button,#analyzeBtn,[data-target="scanner"]')||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const id=b.id, r=b.getBoundingClientRect();
 let kind='seed';
 if(b.matches('#homeMic,#voiceNav,#readScan')||b.closest('#farmVoiceDialog'))kind='voice';
 else if(b.matches('#cameraBtn,#captureBtn,#browseBtn'))kind='camera';
 else if(b.matches('#themeToggle'))kind='sun';
 else if(b.matches('#exportHistory,#printResult,[data-target="history"]'))kind='paper';
 else if(b.matches('.account-trigger,[data-target="dashboard"]'))kind='growth';
 else if(b.matches('#stopScanVoice,#closeCamera,.quiet'))kind='settle';
 const fx=document.createElement('div');fx.className='farm-action-fx fx-'+kind;fx.setAttribute('aria-hidden','true');
 fx.style.left=(r.left+r.width/2)+'px';fx.style.top=(r.top+r.height/2)+'px';
 for(let i=0;i<(kind==='camera'?1:kind==='voice'?3:8);i++){
  const p=document.createElement('i');p.style.setProperty('--angle',(i*360/8)+'deg');p.style.setProperty('--n',i);fx.appendChild(p);
 }
 document.body.appendChild(fx);setTimeout(()=>fx.remove(),1100);
},true);


/* Gentle ambient leaf drift. Separate from click-triggered leaf rain. */
(function setupFarmAtmosphere(){
 const layer=document.getElementById('farmAtmosphere');
 if(!layer || !window.matchMedia)return;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const picture='<svg viewBox="0 0 40 52" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M19 47C-4 32 0 13 35 3c9 27-1 41-16 44Z" fill="#4cc79c" stroke="#aeedc3" stroke-width="1"/><path d="M11 50 30 10M19 35 8 23M24 25 34 18" stroke="#c6f2d8" stroke-width="1.2" fill="none"/></svg>';
 function draw(){
  layer.replaceChildren();
  if(reduced.matches)return;
  const count=window.innerWidth<760?5:11;
  const nodes=document.createDocumentFragment();
  for(let i=0;i<count;i++){
   const leaf=document.createElement('span');
   leaf.className='ambient-leaf';
   leaf.setAttribute('aria-hidden','true');
   leaf.style.setProperty('--leaf-x',(4+Math.random()*92).toFixed(2)+'%');
   leaf.style.setProperty('--leaf-size',(13+Math.random()*15).toFixed(0)+'px');
   leaf.style.setProperty('--leaf-drift',((Math.random()-.5)*185).toFixed(0)+'px');
   leaf.style.setProperty('--leaf-duration',(11+Math.random()*12).toFixed(1)+'s');
   leaf.style.setProperty('--leaf-delay',(-Math.random()*20).toFixed(1)+'s');
   leaf.innerHTML=picture;
   nodes.appendChild(leaf);
  }
  layer.appendChild(nodes);
 }
 const toggle=()=>{layer.style.display=document.hidden?'none':'';};
 if(reduced.addEventListener)reduced.addEventListener('change',draw);
 else if(reduced.addListener)reduced.addListener(draw);
 document.addEventListener('visibilitychange',toggle);
 draw();toggle();
})();


/* Re-render saved model labels when language changes, without modifying
   canonical English scan history or running a new AI classification. */
document.addEventListener('leafcare:languagechange', () => {
  if(pendingIdentification&&!$('identificationReview').hidden)renderIdentificationReview(pendingIdentification);
  if (typeof spokenScan !== 'undefined' && spokenScan && !$('resultContent').hidden) {
    const language = window.leafcareLanguage?.() || 'en';
    $('adviceText').textContent=spokenScan.advice_i18n?.[language]||spokenScan.advice;
    renderFertilizerGuide(spokenScan.crop,spokenScan.health_status);
    renderDetectedPlant(spokenScan);
    renderVisualSigns(spokenScan,'resultVisualSigns');
    $('resultDisease').textContent = window.leafcareDiseaseName?.(spokenScan.disease,language) || spokenScan.disease;
    document.querySelectorAll('#topPredictions .top-prediction-row span').forEach((node,i)=>{
      const prediction=spokenScan.top_predictions?.[i];
      if(prediction)node.textContent=window.leafcareDiseaseName?.(prediction.label,language) || prediction.label;
    });
  }
  updateDashboard();
  renderHistory();
});

/* Dashboard shortcut to the real USB soil pH sensor controls. */
const homeSensorShortcut = document.getElementById('homeSensorShortcut');
if (homeSensorShortcut) {
  const sensorButtonLabels = {
    en: 'Connect pH sensor',
    hi: 'pH सेंसर जोड़ें',
    mr: 'pH सेन्सर जोडा'
  };
  homeSensorShortcut.addEventListener('click', () => {
    showPage('soil');
    const target = document.getElementById('soilSensorConnect');
    target?.scrollIntoView({behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',block:'center'});
    target?.focus({preventScroll:true});
  });
  function updateHomeSensorLabel() {
    const language = window.leafcareLanguage?.() || 'en';
    const label = sensorButtonLabels[language] || sensorButtonLabels.en;
    document.getElementById('homeSensorShortcutText').textContent = label;
    homeSensorShortcut.setAttribute('aria-label', label);
  }
  document.addEventListener('leafcare:languagechange',updateHomeSensorLabel);
  updateHomeSensorLabel();
}

