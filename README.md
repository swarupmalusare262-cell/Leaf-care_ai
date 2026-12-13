# SAATHI for Maharashtra, India

Installable static web app. No server-side contact database, analytics or automatic dispatch. Open the HTTPS site in Chrome on Android or Safari on iOS. Choose Add to Home Screen. After installation open it online and check saved contacts, as browser storage can differ between installed apps and tabs. Offline files can be evicted. Dial 112 directly for urgent help.

## Render
Use Static Site, build command `sh build.sh`, publish directory `public` from this project's root. No secrets or environment variables. Increment the cache version in public/sw.js when changing files. For local development run sh build.sh then python -m http.server 8080 --directory public and open http://localhost:8080.

## Privacy and testing
Contacts are stored locally in browser storage without additional encryption. GPS is optional and included only in the SMS draft after permission. Review the message before sending. The phone and messaging apps can retain call and message records. Only use trusted people. Test offline loading after first setup, denied location and removal of contacts. Never test-call emergency services. SMS and calls require compatible device service. Check the address and recipient manually.

Directory sources
- https://simhasthamahakumbh.maharashtra.gov.in/emergency-contacts
- https://www.womenchild.maharashtra.gov.in/en/support-helpline

## Recording and foreground location
Optional automatic GPS refresh on entry and return. Clear or disable from My location. Only the preference persists. The share checkbox controls captions and SMS. Google Maps receives the coordinates only when the nearby station link opens. Video and voice clips are held in the tab until discarded or unloaded. Sharing opens the OS chooser. Verify recipients independently. No direct police integration or delivery confirmation.

## Browser profiles
Sign in or create a local profile to keep a separate encrypted contact list. Each profile uses a random salt, PBKDF2-SHA256 with 600,000 iterations and AES-GCM with a fresh IV per write. Sign out before handing over the device. There is no cloud backup, sync or password reset. Guest contacts and the location preference remain shared in this browser. Sign-out switches contact lists and leaves active emergency tools and drafts available.
