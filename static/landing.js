/* Public showcase: accessible tool selection, localized copy and scroll reveals.
   Never calls an inference API, asks for permissions or presents demo data as live. */
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const picker=$('languagePicker');
  const pairs={
    skip:['सामग्री पर जाएँ','मजकुराकडे जा'],
    navTools:['कृषि उपकरण','शेतीची साधने'],navHow:['कैसे काम करता है','कसे काम करते'],navExplore:['देखें','पाहणी करा'],
    language:['भाषा चुनें','भाषा निवडा'],signIn:['लॉग इन','लॉग इन'],workspace:['मेरा कार्यक्षेत्र','माझे कार्यक्षेत्र'],getStarted:['शुरू करें','सुरू करा'],
    heroKicker:['पौधों की जानकारी, आसान तरीके से','वनस्पतींची माहिती, सोप्या पद्धतीने'],
    heroOne:['अपनी फसल को देखें','तुमची पिके पहा'],heroTwo:['एक नई नज़र से।','नव्या दृष्टिकोनातून.'],
    heroDescription:['पौधों का स्वास्थ्य समझें, संभावित समस्याएँ पहचानें और खेत के लिए बेहतर फैसले लें — एक ही स्मार्ट कृषि कार्यक्षेत्र में।','वनस्पतींचे आरोग्य समजून घ्या, संभाव्य समस्या ओळखा आणि शेतासाठी अधिक माहितीपूर्ण निर्णय घ्या — एकाच स्मार्ट शेती कार्यक्षेत्रात.'],
    seeTools:['कृषि उपकरण देखें','शेतीची साधने पहा'],sceneLabel:['पत्ती के नीचे के जीवन की एक झलक','पानाखालील जीवनाची जवळून पाहणी'],
    cap1:['पौधों का स्वास्थ्य','वनस्पतींचे आरोग्य'],cap1sub:['AI फोटो जाँच','AI छायाचित्र तपासणी'],cap2:['मिट्टी और पानी','माती आणि पाणी'],cap2sub:['pH निगरानी','pH निरीक्षण'],
    cap3:['3 भाषाएँ','३ भाषा'],cap3sub:['अंग्रेज़ी, हिन्दी, मराठी','इंग्रजी, हिंदी, मराठी'],cap4:['खेत की स्थिति','शेतातील परिस्थिती'],cap4sub:['मौसम और फसल के मौसम','हवामान आणि पिकांचा हंगाम'],
    toolKicker:['आपका खेत, एक साथ','तुमचे शेत, एकत्र'],toolHeadingOne:['पत्ती से पूरे खेत तक।','पानापासून शेतापर्यंत.'],toolHeadingTwo:['हर चीज़ पर नज़र।','सर्व गोष्टींवर लक्ष.'],
    toolDescription:['देखें कि LeafCare निरीक्षण करने, समझने और कार्रवाई करने में कैसे मदद करता है। अपने खेत के लिए उपयोग करने हेतु लॉग इन करें।','LeafCare निरीक्षण, माहिती आणि कृती करण्यात कशी मदत करते ते पहा. स्वतःच्या शेतासाठी वापरण्यास लॉग इन करा.'],
    toolDescriptionAuth:['देखें कि LeafCare निरीक्षण करने, समझने और कार्रवाई करने में कैसे मदद करता है। अपने खेत में उपयोग करने के लिए अपना कार्यक्षेत्र खोलें।','LeafCare निरीक्षण, माहिती आणि कृती करण्यात कशी मदत करते ते पहा. स्वतःच्या शेतासाठी तुमचे कार्यक्षेत्र उघडा.'],
    toolScan:['पौधे की जाँच','वनस्पती तपासणी'],toolScanSub:['फोटो से लक्षणों की जाँच','छायाचित्रावरून लक्षणे तपासा'],
    toolSoil:['मिट्टी और पानी','माती आणि पाणी'],toolSoilSub:['pH रीडिंग देखें','pH मूल्ये पहा'],
    toolVoice:['आवाज़ सहायक','आवाज सहाय्यक'],toolVoiceSub:['अपनी भाषा में पूछें','तुमच्या भाषेत विचारा'],
    toolWeather:['मौसम और खेत','हवामान आणि शेत'],toolWeatherSub:['स्थानीय स्थिति के अनुसार योजना','स्थानिक परिस्थितीनुसार नियोजन'],
    toolRobot:['रोबोट नियंत्रण केंद्र','रोबोट नियंत्रण केंद्र'],toolRobotSub:['कनेक्टेड उपकरण','जोडलेल्या उपकरणांची साधने'],
    scanHeading:['पत्ती को ध्यान से देखें।','पान जवळून पहा.'],scanDescription:['एक साफ़ फोटो अपलोड करें या कैमरा खोलें। AI दिखने वाले लक्षणों की जाँच करता है और अगले कदम सुझाता है। अधूरी जानकारी होने पर अनिश्चितता बताता है।','स्पष्ट छायाचित्र अपलोड करा किंवा कॅमेरा उघडा. AI दिसणारी लक्षणे तपासते आणि पुढील उपाय सुचवते. माहिती अपुरी असल्यास अनिश्चितता दर्शवते.'],
    soilHeading:['उगाने की स्थिति से शुरू करें।','वाढीच्या परिस्थितीपासून सुरुवात करा.'],soilDescription:['मिट्टी और पानी के pH की मैनुअल रीडिंग दर्ज करें या संगत सेंसर जोड़ें। सही कैलिब्रेशन और फसल के अनुसार सलाह के साथ उपयोग करें।','माती व पाण्याची pH मूल्ये नोंदवा किंवा सुसंगत संवेदक जोडा. अचूक कॅलिब्रेशन आणि पिकानुसार सल्ल्यासह वापरा.'],
    voiceHeading:['खेती के सवाल, सरल जवाब।','शेतीचे प्रश्न, सोपी उत्तरे.'],voiceDescription:['अंग्रेज़ी, हिन्दी या मराठी में पौधों की देखभाल के बारे में पूछें। आवाज़ की सुविधा आपके डिवाइस और उपलब्ध सेवा पर निर्भर है।','इंग्रजी, हिंदी किंवा मराठीत वनस्पतींच्या देखभालीबद्दल विचारा. आवाजाची सुविधा उपकरण आणि उपलब्ध सेवेवर अवलंबून आहे.'],
    weatherHeading:['खेत में जाने से पहले मौसम देखें।','शेतात जाण्यापूर्वी हवामान पहा.'],weatherDescription:['अपने गाँव या शहर का स्थानीय पूर्वानुमान और सामान्य खेत सलाह देखें। वर्तमान स्थिति और आधिकारिक चेतावनी हमेशा जाँचें।','तुमच्या गावाचे किंवा शहराचे स्थानिक हवामान अंदाज आणि सामान्य शेतीविषयक मार्गदर्शन पहा. प्रत्यक्ष परिस्थिती आणि अधिकृत सूचना नेहमी तपासा.'],
    robotHeading:['संगत उपकरणों की जानकारी देखें।','सुसंगत उपकरणांची माहिती पहा.'],robotDescription:['रोबोट केंद्र जुड़े उपकरणों की रीडिंग और पौधों के फोटो देखने के लिए बनाया गया है। लाइव सेंसर और नियंत्रण के लिए संगत हार्डवेयर व सुरक्षित सेटअप आवश्यक है।','रोबोट केंद्र जोडलेल्या उपकरणांची मूल्ये व वनस्पतींची छायाचित्रे पाहण्यासाठी आहे. थेट संवेदन व नियंत्रणासाठी सुसंगत हार्डवेअर आणि सुरक्षित सेटअप आवश्यक आहे.'],
    openWorkspace:['कार्य क्षेत्र खोलें','कार्यक्षेत्र उघडा'],
    flowKicker:['कैसे काम करता है','कसे काम करते'],flowHeading:['अगला कदम और स्पष्ट।','पुढचे पाऊल अधिक स्पष्ट.'],
    step1:['निरीक्षण','निरीक्षण'],step1desc:['पौधे का साफ़ फोटो लें और उपलब्ध खेत जानकारी जोड़ें।','वनस्पतीचे स्पष्ट छायाचित्र घ्या आणि उपलब्ध शेताची माहिती जोडा.'],
    step2:['समझें','समजून घ्या'],step2desc:['AI जाँच के नतीजे, संभावित समस्याएँ और अनिश्चितताएँ देखें।','AI तपासणीचे निष्कर्ष, संभाव्य समस्या आणि अनिश्चितता पहा.'],
    step3:['सावधानी से कदम लें','काळजीपूर्वक कृती करा'],step3desc:['सलाह पढ़ें, जाँच इतिहास रखें और ज़रूरत पर स्थानीय विशेषज्ञ से पूछें।','मार्गदर्शन वाचा, तपासणी इतिहास ठेवा आणि गरज असल्यास स्थानिक तज्ज्ञांचा सल्ला घ्या.'],
    exploreKicker:['एक नया दृष्टिकोण','नवा दृष्टिकोन'],exploreHeading:['प्रकृति और बुद्धिमत्ता का संगम।','निसर्ग आणि बुद्धिमत्तेचा संगम.'],exploreDescription:['घुमाने योग्य पत्ती का मॉडल देखें, फिर अपने खाते में LeafCare के उपकरण इस्तेमाल करें।','फिरवता येणारे पानाचे मॉडेल पहा, नंतर तुमच्या खात्यात LeafCare ची साधने वापरा.'],
    exploreModel:['3D मॉडल खोलें','3D मॉडेल उघडा'],
    finalHeading:['बेहतर समझ एक पत्ती से शुरू होती है।','अधिक चांगली समज एका पानापासून सुरू होते.'],
    footerText:['पौधों की स्वास्थ्य जाँच · किसानों के लिए','वनस्पतींची आरोग्य तपासणी · शेतकऱ्यांसाठी'],privacy:['गोपनीयता सूचना','गोपनीयता सूचना']
  };
  const localeItems=[...document.querySelectorAll('[data-lp]')].map(el=>({el,key:el.dataset.lp,original:el.textContent}));
  let language='en';
  try{const saved=localStorage.getItem('leafcare-language');if(['en','hi','mr'].includes(saved))language=saved;}catch{}
  window.leafcareLanguage=()=>language;
  function applyLocale(next){
    language=['en','hi','mr'].includes(next)?next:'en';
    document.documentElement.lang=language;
    picker.value=language;
    for(const {el,key,original} of localeItems)el.textContent=language==='en'?original:(pairs[key]?.[language==='hi'?0:1]||original);
    picker.setAttribute('aria-label',language==='en'?'Choose language':pairs.language[language==='hi'?0:1]);
    try{localStorage.setItem('leafcare-language',language);}catch{}
    document.dispatchEvent(new CustomEvent('leafcare:languagechange',{detail:{language}}));
  }
  picker?.addEventListener('change',()=>applyLocale(picker.value));
  if(picker)applyLocale(language);
  const tools=[...document.querySelectorAll('[data-tool]')], panels=[...document.querySelectorAll('.lp-tool-panel')];
  function selectTool(button){
    const target=button.getAttribute('aria-controls');
    if(!panels.some(panel=>panel.id===target))return;
    for(const item of tools){
      const selected=item===button;
      item.classList.toggle('active',selected);item.setAttribute('aria-pressed',String(selected));
    }
    for(const panel of panels)panel.hidden=panel.id!==target;
  }
  tools.forEach(button=>button.addEventListener('click',()=>selectTool(button)));
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const reveals=[...document.querySelectorAll('.lp-reveal')];
  let observer=null;
  function configureReveal(){
    observer?.disconnect();observer=null;
    reveals.forEach(el=>el.classList.remove('lp-pending'));
    if(media.matches||typeof IntersectionObserver==='undefined')return;
    observer=new IntersectionObserver(entries=>{
      entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.remove('lp-pending');observer?.unobserve(entry.target);}});
    },{rootMargin:'0px 0px -6% 0px',threshold:.08});
    reveals.forEach(el=>{if(el.getBoundingClientRect().top>innerHeight*.97){el.classList.add('lp-pending');observer.observe(el);}});
  }
  configureReveal();media.addEventListener?.('change',configureReveal);
})();
