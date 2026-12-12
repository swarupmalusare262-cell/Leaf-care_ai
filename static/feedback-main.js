/* Farmer feedback within the main dashboard. The form uses existing
   authenticated Flask feedback routes and CSRF-protected POST requests. */
(() => {
  const page = document.getElementById('feedback');
  if (!page) return;
  const copy = {
    en: {
      nav:'Feedback',home:'Send feedback',eyebrow:'FARMER VOICE · YOUR IDEAS MATTER',
      title:'Feedback & suggestions',intro:'Tell us what works, report a bug or suggest crops and features for LeafCare AI.',
      formTitle:'Share your experience',formIntro:'Your feedback goes privately to the LeafCare owner.',
      category:'What is your feedback about?',catGeneral:'General feedback',catBug:'Bug / Website issue',
      catCrop:'Crop or disease suggestion',catSensor:'Soil sensor',catIdea:'Feature idea',catAccount:'Account / privacy request',
      rating:'Rate your LeafCare experience',message:'Your message (12–1500 characters)',
      consent:'I agree that the owner may email me about this feedback. Optional.',
      privacy:'The owner sees your rating, message and account name. Contact for follow-up requires your permission.',
      send:'Send feedback',pastTitle:'Your recent feedback',pastIntro:'Only you and the owner can view these messages.',
      delete:'Delete feedback',noTitle:'No feedback yet',noIntro:'Your messages will appear here after you send them.',
      all:'View all my feedback',privacyLink:'Privacy notice',
      placeholder:'Tell us how we can improve LeafCare AI...',
      askDelete:'Delete this feedback message permanently?',new:'New',reviewing:'Reviewing',resolved:'Resolved'
    },
    hi: {
      nav:'प्रतिक्रिया',home:'प्रतिक्रिया भेजें',eyebrow:'किसानों की आवाज़ · आपकी राय महत्वपूर्ण है',
      title:'प्रतिक्रिया और सुझाव',intro:'LeafCare AI के बारे में अपनी राय दें, समस्या बताएँ या नई फसल और सुविधाएँ सुझाएँ।',
      formTitle:'अपना अनुभव साझा करें',formIntro:'आपकी प्रतिक्रिया केवल LeafCare मालिक को भेजी जाएगी।',
      category:'आपकी प्रतिक्रिया किस बारे में है?',catGeneral:'सामान्य प्रतिक्रिया',catBug:'वेबसाइट में समस्या',
      catCrop:'फसल या रोग का सुझाव',catSensor:'मिट्टी का सेंसर',catIdea:'नई सुविधा का विचार',catAccount:'खाता या गोपनीयता का अनुरोध',
      rating:'LeafCare का अनुभव कैसा रहा?',message:'अपना संदेश लिखें (12–1500 अक्षर)',
      consent:'मैं इस प्रतिक्रिया के बारे में मालिक से अपने ईमेल पर संपर्क की अनुमति देता/देती हूँ। (वैकल्पिक)',
      privacy:'मालिक आपकी रेटिंग, संदेश और खाते का नाम देख सकता है। संपर्क की अनुमति देना वैकल्पिक है।',
      send:'प्रतिक्रिया भेजें',pastTitle:'आपकी हाल की प्रतिक्रियाएँ',
      pastIntro:'ये संदेश केवल आप और मालिक देख सकते हैं।',delete:'प्रतिक्रिया हटाएँ',
      noTitle:'अभी कोई प्रतिक्रिया नहीं',noIntro:'आपका संदेश भेजने के बाद यहाँ दिखाई देगा।',
      all:'मेरी सभी प्रतिक्रियाएँ देखें',privacyLink:'गोपनीयता जानकारी',
      placeholder:'बताएँ कि LeafCare AI को और बेहतर कैसे बनाया जाए...',
      askDelete:'क्या यह प्रतिक्रिया हमेशा के लिए हटानी है?',new:'नई',reviewing:'समीक्षा जारी',resolved:'सुलझाई गई'
    },
    mr: {
      nav:'अभिप्राय',home:'अभिप्राय पाठवा',eyebrow:'शेतकऱ्यांचा आवाज · तुमचे मत महत्त्वाचे',
      title:'अभिप्राय आणि सूचना',intro:'LeafCare AI कसा वाटतो, समस्या काय आहेत किंवा कोणती पिके व सुविधा हव्यात ते सांगा.',
      formTitle:'तुमचा अनुभव सांगा',formIntro:'तुमचा अभिप्राय फक्त LeafCare मालकाला पाठवला जातो.',
      category:'अभिप्राय कोणत्या विषयावर आहे?',catGeneral:'सामान्य अभिप्राय',catBug:'वेबसाइटची समस्या',
      catCrop:'पीक किंवा रोगाविषयी सूचना',catSensor:'मातीचा सेन्सर',catIdea:'नवीन सुविधेची कल्पना',catAccount:'खाते किंवा गोपनीयतेची विनंती',
      rating:'LeafCare चा अनुभव कसा होता?',message:'तुमचा संदेश (12–1500 अक्षरे)',
      consent:'या अभिप्रायाबाबत मालकाने माझ्या ईमेलवर संपर्क साधण्यास मी परवानगी देतो/देते. (ऐच्छिक)',
      privacy:'मालक तुमचे रेटिंग, संदेश आणि खाते नाव पाहू शकतो. संपर्कासाठी तुमची परवानगी आवश्यक आहे.',
      send:'अभिप्राय पाठवा',pastTitle:'तुमचे अलीकडील अभिप्राय',
      pastIntro:'हे संदेश फक्त तुम्ही आणि मालक पाहू शकता.',delete:'अभिप्राय हटवा',
      noTitle:'अजून अभिप्राय नाही',noIntro:'संदेश पाठवल्यानंतर तो इथे दिसेल.',
      all:'माझे सर्व अभिप्राय पहा',privacyLink:'गोपनीयता माहिती',
      placeholder:'LeafCare AI आणखी कसे सुधारता येईल ते सांगा...',
      askDelete:'हा अभिप्राय कायमचा हटवायचा आहे का?',new:'नवीन',reviewing:'तपासणी सुरू',resolved:'निराकरण झाले'
    }
  };
  const lang = () => window.leafcareLanguage?.() || 'en';
  const current = () => copy[lang()] || copy.en;
  function localize() {
    const translated = current();
    document.querySelectorAll('[data-feedback-text]').forEach(node => {
      if (translated[node.dataset.feedbackText]) node.textContent = translated[node.dataset.feedbackText];
    });
    document.querySelectorAll('[data-feedback-state]').forEach(node => {
      node.textContent = translated[node.dataset.feedbackState] || node.dataset.feedbackState;
    });
    const message = document.getElementById('mainFeedbackMessage');
    if (message) message.placeholder = translated.placeholder;
  }
  document.querySelectorAll('.feedback-main-delete').forEach(form => {
    form.addEventListener('submit',event => {
      if (!window.confirm(current().askDelete)) event.preventDefault();
    });
  });
  document.addEventListener('leafcare:languagechange', localize);
  localize();
})();