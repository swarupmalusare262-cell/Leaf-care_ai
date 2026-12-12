/* Display-only Marathi naming. Keep underlying English AI classes unchanged. */
(function () {
  'use strict';
  const crops = {
    tomato:'टोमॅटो',potato:'बटाटा',chilli:'मिरची',chili:'मिरची',pepper:'मिरची',
    'bell pepper':'ढोबळी मिरची',capsicum:'ढोबळी मिरची',rice:'भात',paddy:'भात',
    aloe:'कोरफड','aloe vera':'कोरफड',apple:'सफरचंद',grape:'द्राक्ष',
    maize:'मका',corn:'मका',wheat:'गहू',cotton:'कापूस',strawberry:'स्ट्रॉबेरी',
    peach:'पीच',cherry:'चेरी',orange:'संत्रे',citrus:'लिंबूवर्गीय फळ',
    lemon:'लिंबू',cucumber:'काकडी',soybean:'सोयाबीन',banana:'केळी',
    mango:'आंबा',rose:'गुलाब',guava:'पेरू',sugarcane:'ऊस',other:'इतर'
  };
  const diseases = {
    'healthy':'निरोगी','healthy leaf':'निरोगी पान','no disease':'रोग आढळला नाही',
    inconclusive:'निश्चित निष्कर्ष नाही',uncertain:'निष्कर्ष अनिश्चित',
    'early blight':'लवकर येणारा करपा','late blight':'उशिरा येणारा करपा',
    'septoria leaf spot':'सेप्टोरिया पानांवरील ठिपके रोग',
    'leaf spot':'पानांवरील ठिपके रोग','bacterial spot':'जिवाणूजन्य ठिपके रोग',
    'bacterial leaf spot':'जिवाणूजन्य पानांवरील ठिपके रोग',
    'bacterial blight':'जिवाणूजन्य करपा',
    'bacterial leaf blight':'जिवाणूजन्य पानांचा करपा',
    'leaf blight':'पानांचा करपा',
    'northern leaf blight':'उत्तरेकडील पानांचा करपा',
    'southern leaf blight':'दक्षिणेकडील पानांचा करपा',
    'leaf mold':'पानांवरील बुरशी','powdery mildew':'भुरी रोग',
    'downy mildew':'केवडा रोग','gray leaf spot':'करडे पानांवरील ठिपके रोग',
    'grey leaf spot':'करडे पानांवरील ठिपके रोग',
    'target spot':'लक्ष्याकार ठिपके रोग',
    'yellow leaf curl virus':'पिवळी पाने वाकडी होण्याचा विषाणूजन्य रोग',
    'tomato yellow leaf curl virus':'टोमॅटो पिवळी पाने वाकडी होण्याचा विषाणूजन्य रोग',
    'yellow leaf curl':'पिवळी पाने वाकडी होण्याचा रोग',
    'mosaic virus':'मोझॅक विषाणूजन्य रोग',
    'tomato mosaic virus':'टोमॅटो मोझॅक विषाणूजन्य रोग',
    mosaic:'मोझॅक रोग',
    'spider mites':'कोळी किडीचा प्रादुर्भाव',
    'two spotted spider mite':'दोन ठिपक्यांच्या कोळी किडीचा प्रादुर्भाव',
    rust:'तांबेरा रोग','common rust':'सामान्य तांबेरा',
    'cedar apple rust':'सीडर-सफरचंद तांबेरा',
    'black rot':'काळी कूज','brown rot':'तपकिरी कूज',
    'root rot':'मुळकूज','fruit rot':'फळकूज',
    anthracnose:'अँथ्रॅक्नोज रोग',scab:'खरूज रोग',
    'apple scab':'सफरचंदाचा खरूज रोग',
    'cercospora leaf spot':'सर्कोस्पोरा पानांवरील ठिपके रोग',
    'cercospora leaf spot gray leaf spot':'सर्कोस्पोरा करडे पानांवरील ठिपके रोग',
    'esca black measles':'एस्का (काळे डाग) रोग',
    'huanglongbing citrus greening':'सिट्रस ग्रीनिंग रोग',
    'citrus greening':'सिट्रस ग्रीनिंग रोग',
    'leaf scorch':'पानांवरील करपणे','leaf curl':'पान गुंडाळी रोग',
    'stripe rust':'पट्टेरी तांबेरा','yellow rust':'पिवळा तांबेरा',
    blast:'करपा रोग','rice blast':'भातावरील करपा रोग',
    'brown spot':'तपकिरी ठिपके रोग','sheath blight':'पानाच्या आवरणावरील करपा',
    tungro:'तुंग्रो विषाणूजन्य रोग',
    'leaf smut':'पानावरील काजळी रोग',
    'angular leaf spot':'कोनीय पानांवरील ठिपके रोग'
  };
  const norm = value => String(value ?? '').toLowerCase()
    .replace(/[_–—-]+/g,' ').replace(/[()[\],.:;]+/g,' ').replace(/\s+/g,' ').trim();
  function disease(label,language=window.leafcareLanguage?.()||'en') {
    const raw=String(label??'').trim();
    if(language!=='mr'||!raw)return raw;
    const normal=norm(raw);
    if(diseases[normal])return diseases[normal];
    const sep=raw.match(/___+|\s+-\s+|\s+—\s+/);
    if(sep&&sep.index!=null){
      const crop=norm(raw.slice(0,sep.index));
      const problem=norm(raw.slice(sep.index+sep[0].length));
      if(crops[crop]&&diseases[problem])return crops[crop]+' — '+diseases[problem];
    }
    for(const crop of Object.keys(crops).sort((a,b)=>b.length-a.length)){
      if(normal.startsWith(crop+' ')&&diseases[normal.slice(crop.length+1)])
        return crops[crop]+' — '+diseases[normal.slice(crop.length+1)];
    }
    return raw; // Unknown model class: don't invent a translation.
  }
  function crop(label,language=window.leafcareLanguage?.()||'en'){
    const raw=String(label??'').trim();
    return language==='mr'?(crops[norm(raw)]||raw):raw;
  }
  window.leafcareDiseaseName=disease;
  window.leafcareCropName=crop;
})();
