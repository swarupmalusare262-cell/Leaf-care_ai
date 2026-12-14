/* LeafCare AI PWA: installation and mobile navigation controls.
   Never caches personal records or alters server authentication. */
(() => {
  const installButtons = Array.from(document.querySelectorAll('[data-install-app]'));
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const deviceIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const translations = {
    en: {install:'Install app',home:'Home',scanner:'Plant Scan',weather:'Weather',soil:'Soil pH',history:'History',feedback:'Feedback',voice:'Assistant',title:'Add LeafCare AI to your phone',ios:'In your browser, open the Share menu and choose Add to Home Screen, then tap Add.',android:'Open your browser menu (⋮) and choose Install app or Add to Home screen.',other:'Use your browser menu to install or add this website to your home screen.',close:'Close'},
    hi: {install:'ऐप इंस्टॉल करें',home:'होम',scanner:'पौधा जाँच',weather:'मौसम',soil:'मिट्टी pH',history:'इतिहास',feedback:'प्रतिक्रिया',voice:'सहायक',title:'LeafCare AI फ़ोन में जोड़ें',ios:'ब्राउज़र में शेयर मेन्यू खोलें, Add to Home Screen चुनें और Add दबाएँ।',android:'ब्राउज़र मेन्यू (⋮) से Install app या Add to Home screen चुनें।',other:'ब्राउज़र मेन्यू से इस वेबसाइट को होम स्क्रीन पर जोड़ें।',close:'बंद करें'},
    mr: {install:'ॲप इन्स्टॉल करा',home:'मुख्य',scanner:'पीक तपासणी',weather:'हवामान',soil:'माती pH',history:'इतिहास',feedback:'अभिप्राय',voice:'सहाय्यक',title:'LeafCare AI फोनवर जोडा',ios:'ब्राउझरमधील Share मेन्यू उघडा आणि Add to Home Screen निवडून Add दाबा.',android:'ब्राउझर मेन्यू (⋮) मध्ये Install app किंवा Add to Home screen निवडा.',other:'ब्राउझर मेन्यूमधून ही वेबसाइट होम स्क्रीनवर जोडा.',close:'बंद करा'}
  };
  const language = () => translations[window.leafcareLanguage?.()] || translations.en;
  let deferredPrompt = null;

  function updateLabels() {
    const copy = language();
    installButtons.forEach(button => { button.textContent = '↓ ' + copy.install; button.setAttribute('aria-label',copy.install); });
    document.querySelectorAll('[data-app-nav-label]').forEach(el => {
      const name = el.dataset.appNavLabel;
      if (copy[name]) {
        el.textContent = copy[name];
        el.parentElement?.setAttribute('aria-label',copy[name]);
      }
    });
  }

  function updateInstallVisibility() {
    installButtons.forEach(button => { button.hidden = standalone(); });
  }

  function showInstructions() {
    const copy = language();
    const help = deviceIOS() ? copy.ios : /Android/i.test(navigator.userAgent) ? copy.android : copy.other;
    const dialog = document.createElement('dialog');
    dialog.className = 'pwa-install-dialog';
    const title = document.createElement('h2');title.textContent = copy.title;
    const message = document.createElement('p');message.textContent = help;
    const close = document.createElement('button');close.type = 'button';close.textContent = copy.close;
    close.className = 'pwa-close-instructions';
    close.addEventListener('click',() => dialog.close());
    dialog.addEventListener('close',() => dialog.remove(),{once:true});
    dialog.append(title,message,close);document.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else { dialog.remove();window.alert(copy.title + '\n\n' + help); }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    updateInstallVisibility();
  });

  window.addEventListener('appinstalled',() => {deferredPrompt = null;updateInstallVisibility();});

  installButtons.forEach(button => button.addEventListener('click', async () => {
    if (standalone()) return;
    if (!deferredPrompt) {showInstructions();return;}
    const prompt = deferredPrompt;
    deferredPrompt = null;
    try {await prompt.prompt();await prompt.userChoice;}
    catch (_) {showInstructions();}
    updateInstallVisibility();
  }));

  document.querySelectorAll('[data-mobile-target]').forEach(button => {
    button.addEventListener('click',() => {
      if (typeof window.showPage === 'function') window.showPage(button.dataset.mobileTarget);
    });
  });
  const assistant = document.getElementById('mobileVoiceNav');
  assistant?.addEventListener('click',() => document.getElementById('voiceNav')?.click());

  document.addEventListener('leafcare:languagechange', updateLabels);
  updateLabels();
  updateInstallVisibility();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', {scope:'/'})
        .catch(err => console.warn('LeafCare PWA: offline support unavailable',err?.name || 'registration error'));
    },{once:true});
  }
})();
