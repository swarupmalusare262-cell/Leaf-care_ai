/* Soil pH interpretation from an actual measured reading.
 * Not a camera-based detector and not a laboratory soil recommendation.
 * Reference crop bands are approximate educational ranges from extension guidance.
 */
(() => {
  const form=document.getElementById('soilPhForm');
  if(!form)return;
  const $=id=>document.getElementById(id);
  const ranges={Tomato:[6.0,6.8],Potato:[5.0,5.5],Chilli:[6.0,7.0],Rice:[5.5,6.5]};
  const crops={
    en:{Tomato:'Tomato',Potato:'Potato',Chilli:'Chilli',Rice:'Rice',Other:'Other / general'},
    hi:{Tomato:'टमाटर',Potato:'आलू',Chilli:'मिर्च',Rice:'धान',Other:'अन्य / सामान्य'},
    mr:{Tomato:'टोमॅटो',Potato:'बटाटा',Chilli:'मिरची',Rice:'भात',Other:'इतर / सामान्य'}
  };
  const messages={
    en:{
      title:'Soil pH checker',intro:'Enter a reading from a soil pH meter, test kit, or laboratory. LeafCare compares it with a general crop range.',
      source:'Where did the reading come from?',device:'Digital soil pH meter',kit:'Soil pH test kit',lab:'Laboratory test',
      enter:'Measured soil pH',crop:'Select crop',check:'Check soil pH',guide:'Typical reference range',acid:'Acidic soil',
      alkaline:'Alkaline soil',neutral:'Neutral soil',suitable:'Within the reference range',low:'Below the reference range',
      high:'Above the reference range',result:'Soil pH interpretation',meaning:'What it means',tip:'Recommended next step',
      ok:'This measured pH falls within the general reference range for the selected crop. Other soil nutrients and conditions still matter.',
      lowtip:'The reading is below this crop reference range. Get a laboratory soil test and ask a local agricultural specialist whether a pH amendment is needed.',
      hightip:'The reading is above this crop reference range. Get a laboratory soil test to assess pH and nutrient availability; do not add soil amendments without guidance.',
      extreme:'This is an unusually extreme reading for agricultural soil. Repeat the test with a calibrated meter or obtain a laboratory test before making decisions.',
      disclaimer:'A soil photograph alone cannot measure pH reliably. This tool interprets a reading you supply; it does not measure soil, diagnose nutrient deficiency, or prescribe amendment quantities.',
      error:'Enter a valid pH reading between 0 and 14.',reset:'Clear',range:'pH',saved:'No reading is uploaded or saved to your account.',unknown:'Crop-specific pH reference not yet reviewed',unknownTip:'Your pH measurement can be classified as acidic, neutral or alkaline, but we do not yet have a checked crop-specific pH target for this Indian crop. Confirm a suitable range through a local KVK or soil-testing laboratory.'
    },
    hi:{
      title:'मिट्टी pH जाँच',intro:'मिट्टी pH मीटर, टेस्ट किट या लैब से मिली रीडिंग दर्ज करें। LeafCare उसे फसल की सामान्य सीमा से मिलाएगा।',
      source:'रीडिंग कहाँ से मिली?',device:'डिजिटल मिट्टी pH मीटर',kit:'मिट्टी pH टेस्ट किट',lab:'प्रयोगशाला की जाँच',
      enter:'मापा गया मिट्टी pH',crop:'फसल चुनें',check:'मिट्टी pH जाँचें',guide:'सामान्य संदर्भ सीमा',acid:'अम्लीय मिट्टी',
      alkaline:'क्षारीय मिट्टी',neutral:'उदासीन मिट्टी',suitable:'संदर्भ सीमा के भीतर',low:'संदर्भ सीमा से कम',
      high:'संदर्भ सीमा से अधिक',result:'मिट्टी pH का अर्थ',meaning:'इसका मतलब',tip:'अगला उचित कदम',
      ok:'मापा गया pH इस फसल की सामान्य संदर्भ सीमा में है। मिट्टी के अन्य पोषक तत्व और परिस्थितियाँ भी महत्त्वपूर्ण हैं।',
      lowtip:'रीडिंग संदर्भ सीमा से कम है। लैब से मिट्टी की जाँच करवाएँ और स्थानीय कृषि विशेषज्ञ से pH सुधार की ज़रूरत पूछें।',
      hightip:'रीडिंग संदर्भ सीमा से अधिक है। pH और पोषक उपलब्धता की लैब जाँच करवाएँ। विशेषज्ञ की सलाह बिना मिट्टी में सुधारक न डालें।',
      extreme:'खेती की मिट्टी के लिए यह बहुत असामान्य रीडिंग है। मीटर जाँचकर दोबारा मापें या लैब जाँच करवाएँ।',
      disclaimer:'सिर्फ मिट्टी की फोटो से सही pH नहीं मापा जा सकता। यह टूल आपकी दी हुई रीडिंग का अर्थ बताता है; pH मापता या सुधारक की मात्रा तय नहीं करता।',
      error:'0 से 14 के बीच सही pH दर्ज करें।',reset:'साफ करें',range:'pH',saved:'यह रीडिंग आपके खाते में सेव या अपलोड नहीं होती।',unknown:'इस फसल के लिए pH की जाँची हुई सीमा उपलब्ध नहीं है',unknownTip:'मिट्टी अम्लीय, उदासीन या क्षारीय है, लेकिन इस फसल के लिए भरोसेमंद pH लक्ष्य अभी उपलब्ध नहीं है। स्थानीय कृषि विज्ञान केंद्र या मिट्टी प्रयोगशाला से सलाह लें।'
    },
    mr:{
      title:'मातीचा pH तपासक',intro:'मातीचा pH मीटर, चाचणी किट किंवा प्रयोगशाळेतील रीडिंग भरा. LeafCare त्याची पिकासाठीच्या सामान्य मर्यादेशी तुलना करेल.',
      source:'रीडिंग कुठून मिळाली?',device:'डिजिटल माती pH मीटर',kit:'माती pH चाचणी किट',lab:'प्रयोगशाळा चाचणी',
      enter:'मोजलेला मातीचा pH',crop:'पीक निवडा',check:'मातीचा pH तपासा',guide:'सामान्य संदर्भ मर्यादा',acid:'आम्लधर्मी माती',
      alkaline:'अल्कधर्मी माती',neutral:'उदासीन माती',suitable:'संदर्भ मर्यादेत',low:'संदर्भ मर्यादेपेक्षा कमी',
      high:'संदर्भ मर्यादेपेक्षा जास्त',result:'मातीच्या pH चा अर्थ',meaning:'याचा अर्थ',tip:'पुढील योग्य पाऊल',
      ok:'मोजलेला pH या पिकाच्या सामान्य संदर्भ मर्यादेत आहे. इतर पोषकद्रव्ये आणि जमिनीची स्थितीही महत्त्वाची आहे.',
      lowtip:'रीडिंग संदर्भ मर्यादेपेक्षा कमी आहे. प्रयोगशाळेत माती तपासा आणि pH सुधारण्याची गरज आहे का ते स्थानिक कृषी तज्ज्ञांना विचारा.',
      hightip:'रीडिंग संदर्भ मर्यादेपेक्षा जास्त आहे. pH आणि पोषकद्रव्यांची उपलब्धता प्रयोगशाळेत तपासा. तज्ज्ञांच्या सल्ल्याशिवाय माती सुधारक वापरू नका.',
      extreme:'शेतीच्या मातीसाठी हे रीडिंग खूप असामान्य आहे. योग्यरीत्या कॅलिब्रेट केलेल्या मीटरने पुन्हा मोजा किंवा प्रयोगशाळेत चाचणी करा.',
      disclaimer:'केवळ मातीच्या फोटोवरून अचूक pH मोजता येत नाही. हे साधन तुम्ही भरलेल्या रीडिंगचा अर्थ सांगते; प्रत्यक्ष pH मोजत नाही किंवा सुधारकांचे प्रमाण सुचवत नाही.',
      error:'0 ते 14 मधील योग्य pH मूल्य भरा.',reset:'पुसा',range:'pH',saved:'ही रीडिंग तुमच्या खात्यात सेव किंवा अपलोड होत नाही.',unknown:'या पिकासाठी पडताळलेली pH मर्यादा उपलब्ध नाही',unknownTip:'माती आम्लधर्मी, उदासीन किंवा अल्कधर्मी आहे हे सांगता येते; मात्र या पिकासाठी पडताळलेली pH मर्यादा अद्याप नाही. स्थानिक कृषी विज्ञान केंद्र किंवा माती परीक्षण प्रयोगशाळेचा सल्ला घ्या.'
    }
  };
  let last=null;
  const language=()=>window.leafcareLanguage?.()||'en';
  const t=()=>messages[language()]||messages.en;
  function setText(id,text){const el=$(id);if(el)el.textContent=text;}
  function localize(){
    const m=t();
    document.querySelectorAll('[data-soil-text]').forEach(el=>el.textContent=m[el.dataset.soilText]||'');
    document.querySelectorAll('#soilCrop option').forEach(el=>el.textContent=el.dataset[language()] || (crops[language()]||crops.en)[el.value] || el.value);
    document.querySelectorAll('#soilSource option').forEach(el=>el.textContent=m[el.value]||el.value);
    if(last!==null)render(last); // update result on language switch
  }
  function render(value){
    const m=t(),crop=$('soilCrop').value,band=ranges[crop],classify=value<7?m.acid:value>7?m.alkaline:m.neutral;
    const [min,max] = band || [0,14];
    const status=!band?'unknown':value<min?'low':value>max?'high':'suitable';
    const description=(status==='unknown'?m.unknownTip:status==='low'?m.lowtip:status==='high'?m.hightip:m.ok);
    const tooExtreme=value<3.5||value>10;
    setText('soilResultValue',value.toFixed(1));
    setText('soilResultClass',classify);
    setText('soilResultStatus',m[status]);
    setText('soilTarget',band?(min.toFixed(1)+' – '+max.toFixed(1)):m.unknown);
    setText('soilAdvice',tooExtreme?m.extreme+' '+description:description);
    const indicator=$('soilPhIndicator');
    indicator.style.left=(Math.max(0,Math.min(100,value/14*100)))+'%';
    $('soilResult').hidden=false;
    $('soilResult').dataset.status=status;
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const raw=$('soilPhValue').value.trim(),value=Number(raw);
    if(!raw||!Number.isFinite(value)||value<0||value>14){
      $('soilPhError').textContent=t().error;
      $('soilResult').hidden=true;last=null;return;
    }
    $('soilPhError').textContent='';last=value;render(last);
  });
  $('soilCrop').addEventListener('change',()=>{if(last!==null)render(last);});
  $('soilClear').addEventListener('click',()=>{
    form.reset();last=null;$('soilResult').hidden=true;$('soilPhError').textContent='';
  });
  document.addEventListener('leafcare:languagechange',localize);
  localize();
})();
