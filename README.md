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
Sign in or create a local profile to keep a separate encrypted contact list. Each profile uses a random salt, PBKDF2-SHA256 with 600,000 iterations and AES-GCM with a fresh IV per write. Sign out before handing over the device. See recovery and portability below. Guest contacts and the location preference remain shared in this browser. Sign-out switches contact lists and leaves active emergency tools and drafts available.

## Recovery and portability (supersedes the earlier no-reset limitation)
Sign in once to upgrade older profiles. Store the one-time recovery code separately from your encrypted file. Reset decrypts with the recovery key and issues a new code for the current copy only. Older copies still use their previous passwords and codes. No reset is possible if you have lost both the password and recovery code. Guest contacts stay separate.

A profile download includes the username in plain text and encrypted contacts. Use Open a profile from another device and sign in on a browser without a conflicting profile name. For optional trial cloud storage, download first, then select Upload encrypted copy. Preserve the private cloud ID separately. Each upload is an independent snapshot encrypted on the device before upload. The API stores opaque ciphertext and derived identifiers. Anyone with the cloud ID can delete that snapshot. Use Cloud sign-in to open or delete a copy. The trial API stops serving requests at 00:00 UTC January 12, 2027. Cloud storage is temporary. Do not rely on it in an emergency.

## Email login
Email login is the default for the free trial through 11 January 2027. Register a new SAATHI account with an email address and a unique password. The email is a login identifier only. There is no mailbox verification or email reset. Accounts are separate from LeafCare. Keep the recovery code and download a file before expiry. Contact edits save encrypted to the trial database. Sign in again to refresh another device. Conflicting changes are rejected. Deleting an account leaves independent files and earlier snapshots alone.

The client derives a separate login credential from the password and normalized email identifier. The API stores a hash of the email, a Werkzeug password verifier for that credential, a recovery verifier and an encrypted contact record. No mailbox provider is configured. Existing browser-only accounts, cloud IDs and files remain under Offline profile. Email accounts do not import guest contacts automatically.
