/* Curated Indian crop selector: database-backed choices rendered by Flask.
   Crop profiles contain reference information, not trained model classes. */
(() => {
  const select=document.getElementById('crop');
  if(!select)return;
  const query=document.getElementById('cropSearch');
  const matches=document.getElementById('cropMatches');
  const byId=id=>document.getElementById(id);
  const options=Array.from(select.options).filter(option=>option.value!=='Auto');
  const profiles=new Map(options.map(option=>[option.value,{
    code:option.value,
    en:option.dataset.en||option.value,
    hi:option.dataset.hi||option.value,
    mr:option.dataset.mr||option.value,
    category:option.dataset.category||'Other',
    seasons:(option.dataset.seasons||'').split(',').map(s=>s.trim()).filter(Boolean),
    issues:(option.dataset.issues||'').split(';').map(s=>s.trim()).filter(Boolean),
    eligible:option.dataset.modelEligible==='true'
  }]));
  const messages={
    en:{heading:'Indian crop reference',seasons:'Common growing seasons',issues:'Issues sometimes seen',caution:'These are possible field problems, not a disease diagnosis.',coverage:'The current hosted image model has not been validated for this crop. Scans may be inconclusive.',limited:'The hosted image model has limited class matching; Indian field accuracy has not been verified.',noResults:'No matching crop. Try English, Hindi or Marathi.',count:'Indian crop profiles',source:'Crop reference profiles and seasons vary by state and irrigation.',season:'Growing season (optional)',condition:'Field condition (optional)',unspecified:'Not specified',Kharif:'Kharif (monsoon)',Rabi:'Rabi (winter)',Zaid:'Zaid (summer)',Normal:'Normal',Rainy:'Rainy or humid',Hot:'Hot or dry',Waterlogged:'Waterlogged'},
    hi:{heading:'भारतीय फसल जानकारी',seasons:'सामान्य फसल मौसम',issues:'कभी-कभी दिखने वाली समस्याएँ',caution:'ये संभावित समस्याएँ हैं, रोग का पक्का निदान नहीं।',coverage:'इस फसल के लिए वर्तमान फोटो AI मॉडल की पुष्टि नहीं हुई है। जाँच का नतीजा अनिश्चित हो सकता है।',limited:'फोटो AI मॉडल में सीमित वर्ग हैं; भारतीय खेतों में इसकी सटीकता सत्यापित नहीं है।',noResults:'यह फसल नहीं मिली। अंग्रेज़ी, हिंदी या मराठी में खोजें।',count:'भारतीय फसल प्रोफ़ाइल',source:'मौसम और खेती राज्य तथा सिंचाई के अनुसार बदलते हैं।',season:'फसल का मौसम (वैकल्पिक)',condition:'खेत की स्थिति (वैकल्पिक)',unspecified:'नहीं बताया',Kharif:'खरीफ (बरसात)',Rabi:'रबी (सर्दी)',Zaid:'ज़ायद (गर्मी)',Normal:'सामान्य',Rainy:'बरसात या नमी',Hot:'गर्मी या सूखा',Waterlogged:'जलभराव'},
    mr:{heading:'भारतीय पीक माहिती',seasons:'सामान्य लागवड हंगाम',issues:'कधीकधी दिसणाऱ्या समस्या',caution:'या शक्य समस्या आहेत, रोगाचे निश्चित निदान नाही।',coverage:'या पिकासाठी सध्याच्या फोटो AI मॉडेलची पडताळणी झालेली नाही. तपासणीचा निकाल अनिश्चित असू शकतो.',limited:'फोटो AI मॉडेलमध्ये मर्यादित प्रकार आहेत; भारतीय शेतांतील अचूकता पडताळलेली नाही.',noResults:'हे पीक सापडले नाही. इंग्रजी, हिंदी किंवा मराठीत शोधा.',count:'भारतीय पीक प्रोफाइल',source:'हंगाम राज्य व सिंचनानुसार बदलतात.',season:'हंगाम (ऐच्छिक)',condition:'शेतातील स्थिती (ऐच्छिक)',unspecified:'निवडलेले नाही',Kharif:'खरीप (पावसाळा)',Rabi:'रब्बी (हिवाळा)',Zaid:'उन्हाळी हंगाम',Normal:'सामान्य',Rainy:'पावसाळी किंवा दमट',Hot:'उष्ण किंवा कोरडे',Waterlogged:'पाणी साचलेले'}
  };
  const lang=()=>window.leafcareLanguage?.()||'en';
  const t=()=>messages[lang()]||messages.en;
  const name=p=>p[lang()]||p.en;
  function updateSelected(){
    const p=profiles.get(select.value);
    const copy=t();
    if(!p){
      const autoText={
        en:['Automatic plant identification','Upload a clear plant photo. When enabled, vision AI checks identity and visible symptoms before accepting a specialist model result.','Identification suggestions must be checked before treatment. Disease model coverage is still limited.'],
        hi:['पौधे की स्वतः पहचान','पौधे की साफ़ फोटो अपलोड करें। विकल्प चालू होने पर AI पहचान और दिखने वाले लक्षणों की दोबारा जाँच करता है।','उपचार से पहले पहचान जाँचें। रोग मॉडल की क्षमता सीमित है।'],
        mr:['पिकाची आपोआप ओळख','पिकाचा स्पष्ट फोटो अपलोड करा. पर्याय सुरू असल्यास AI ओळख आणि दिसणारी लक्षणे पडताळतो.','उपचारापूर्वी ओळख तपासा. रोग मॉडेलची क्षमता मर्यादित आहे.']
      }[lang()];
      byId('cropReferenceHeading').textContent=autoText[0];
      byId('cropReferenceInfo').textContent=autoText[1];
      byId('cropModelNotice').textContent=autoText[2];
      byId('cropReference').dataset.coverage='limited';
      return;
    }
    byId('cropReferenceHeading').textContent=copy.heading+' · '+name(p);
    byId('cropReferenceInfo').textContent=copy.seasons+': '+p.seasons.join(', ')+'. '+copy.issues+': '+p.issues.join(', ')+'. '+copy.caution+' '+copy.source;
    byId('cropModelNotice').textContent=p.eligible?copy.limited:copy.coverage;
    byId('cropReference').dataset.coverage=p.eligible?'limited':'unverified';
  }
  function searchCrops(){
    const term=(query?.value||'').trim().toLocaleLowerCase();
    matches.replaceChildren();
    if(!term)return;
    const found=Array.from(profiles.values()).filter(p=>
      [p.code,p.en,p.hi,p.mr,p.category].some(value=>value.toLocaleLowerCase().includes(term))
    ).slice(0,12);
    if(!found.length){
      const empty=document.createElement('span');empty.textContent=t().noResults;matches.append(empty);return;
    }
    for(const p of found){
      const b=document.createElement('button');
      b.type='button';b.className='crop-match';
      b.textContent=name(p)+' · '+p.en;
      b.addEventListener('click',()=>{
        select.value=p.code;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        query.value='';matches.replaceChildren();
        select.focus();
      });
      matches.append(b);
    }
  }
  function localize(){
    const copy=t();
    const autoOption=select.querySelector('option[value="Auto"]');
    if(autoOption)autoOption.textContent=({en:'Auto-detect plant (recommended)',hi:'पौधे की स्वतः पहचान (सुझावित)',mr:'पीक आपोआप ओळखा (शिफारस)'})[lang()];
    for(const opt of options){const p=profiles.get(opt.value);opt.textContent=name(p)+(p.en!==name(p)?' · '+p.en:'');}
    byId('fieldSeasonLabel').textContent=copy.season;
    byId('fieldConditionsLabel').textContent=copy.condition;
    const season=byId('fieldSeason');
    for(const opt of season.options){
      opt.textContent=opt.value==='Unspecified'?copy.unspecified:copy[opt.value];
    }
    const cond=byId('fieldConditions');
    const key={Unspecified:'unspecified',Normal:'Normal','Rainy or humid':'Rainy','Hot or dry':'Hot',Waterlogged:'Waterlogged'};
    for(const opt of cond.options)opt.textContent=copy[key[opt.value]]||opt.value;
    byId('cropSearchHelp').textContent=profiles.size+' '+copy.count+'. '+copy.source;
    const promo={
      en:{eyebrow:'INDIAN CROP LIBRARY',title:'Indian crop profiles',description:'Browse Indian crops with Hindi and Marathi names, seasonal notes and possible field issues. Reference profiles are not trained AI classes.',button:'Explore Indian crops →'},
      hi:{eyebrow:'भारतीय फसल सूची',title:'भारतीय फसल प्रोफ़ाइल',description:'भारतीय फसलें, हिंदी और मराठी नाम, मौसम और संभावित खेत समस्याएँ देखें। यह जानकारी AI मॉडल की ट्रेनिंग नहीं है।',button:'भारतीय फसलें देखें →'},
      mr:{eyebrow:'भारतीय पिकांची यादी',title:'भारतीय पीक प्रोफाइल',description:'भारतीय पिकांची हिंदी-मराठी नावे, हंगाम आणि संभाव्य शेतातील समस्या पाहा. ही माहिती AI मॉडेलचे प्रशिक्षण नाही.',button:'भारतीय पिके पाहा →'}
    }[lang()]||{eyebrow:'INDIAN CROP LIBRARY',title:'Indian crop profiles',description:'Browse Indian crops.',button:'Explore crops →'};
    const label=byId('cropBannerTitle');
    if(label){
      byId('cropBannerEyebrow').textContent=promo.eyebrow;
      label.textContent=profiles.size+' '+promo.title;
      byId('cropBannerDescription').textContent=promo.description;
      byId('openCropLibrary').textContent=promo.button;
    }
    updateSelected();searchCrops();
  }
  byId('openCropLibrary')?.addEventListener('click',()=>{
    if(typeof window.showPage==='function')window.showPage('scanner');
    query?.scrollIntoView({behavior:'smooth',block:'center'});
    query?.focus({preventScroll:true});
  });
  select.addEventListener('change',updateSelected);
  query?.addEventListener('input',searchCrops);
  document.addEventListener('leafcare:languagechange',localize);

  // Use the catalog to localize crop names throughout saved scan history.
  const older=window.leafcareCropName;
  window.leafcareCropName=(crop,language=window.leafcareLanguage?.()||'en')=>{
    const p=profiles.get(crop);
    if(p)return p[language]||p.en;
    return typeof older==='function'?older(crop,language):crop;
  };
  localize();
})();
