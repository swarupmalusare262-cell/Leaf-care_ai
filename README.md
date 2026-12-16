# LeafCare AI

LeafCare AI is a Flask plant-disease screening website using the hosted Gradio
model at `https://kumarjitc-indoor-plant-disease-gradio-app.hf.space`. Farmers
can create accounts, analyze leaf images, review their own scan history, and
get general next-step guidance.

## Features

- Account registration, login, remember-me, and logout
- Werkzeug password hashing and CSRF-protected forms/API requests
- Private farmer dashboard and per-user scan history
- JPG, JPEG, PNG, and WEBP uploads (up to 8 MB) and camera capture
- Hosted model inference through Gradio `/predict`
- Disease, health-status, and alternative-prediction display without confidence
  scores
- General, conservative next-step guidance and browser text-to-speech
- Render-ready Gunicorn configuration and SQLite persistent-disk support


## Install LeafCare AI as a mobile app (PWA)

LeafCare AI is an installable **Progressive Web App** for Android and iPhone.
It uses the same hosted Flask backend, login, live plant screening, voice AI,
and weather dashboard as the website. It is **not** a standalone Android APK
or a Play Store/App Store binary.

- **Android (Chrome):** Open `https://leaf-care-ai-idwq.onrender.com/login`,
  then tap **Install app** on the page (if the browser offers a native prompt).
  Otherwise use Chrome's **⋮ → Install app** or **Add to Home screen** menu.
- **iPhone (Safari):** Open the site, tap **Share → Add to Home Screen → Add**.
  The in-page Install app button also explains these manual steps.
- **Desktop (Chrome/Edge):** Open the site, click the browser's install icon
  or the in-page **Install app** button.

After installation, LeafCare opens in its own app-style window with a home-screen
icon. On small screens it has bottom tabs for Home, Scan, Weather, History, and
the Assistant. The interface supports English, Hindi, and Marathi.

**Internet connection:** Live scanning, AI assistant answers, weather, account
login, and scan history all require the internet. When offline, the service
worker can show only a lightweight offline/retry page. For privacy, it does
**not** save private history, API responses, account HTML, or uploaded images
for offline access.

**Assets and security:** The root-scope service worker is served at `/sw.js`,
the web manifest is `/static/manifest.webmanifest`, and both 192px and
512px PNG icons are in `/static/icons/`. The PWA requires HTTPS outside
localhost (Render already serves the production domain over HTTPS).


## Connect a real soil pH sensor (USB / ESP32)

LeafCare AI includes an optional **Connect USB sensor** feature under
**Soil pH Checker**, also reachable from the homepage beside Farm Weather.

This connects directly through the browser's **Web Serial API** (desktop
Chrome or Edge over HTTPS; browser support varies). It does not require a new
cloud API, a public IP for the ESP32, or a hardware account. Safari/iPhone and
many mobile browsers cannot open serial ports; manual pH readings still work.
The device is connected only after the user selects the serial port.

Hardware supported by the example sketch:
- Classic **ESP32 DevKit** connected by USB to the computer.
- A suitable **analog pH electrode with amplifier/interface board**.
  **Never** connect a bare pH electrode directly to an ADC pin.
- The example sketch uses **ADC1 GPIO34** and **115200 baud**.
  An Arduino Uno or other ESP32 variant needs hardware and sketch changes.
- Use a safe voltage divider/buffer if the pH interface output can exceed
  **3.3 V**. ESP32 ADC inputs are not 5 V tolerant. See the hardware datasheet.
- Two calibration solutions, **pH 7.00 and pH 4.00** (and clean rinse water).

### Setup

1. In Arduino IDE install the ESP32 board platform, select the correct
   classic ESP32 development board and upload
   [`hardware/esp32_soil_ph_usb.ino`](hardware/esp32_soil_ph_usb.ino).
2. Open Serial Monitor at **115200 baud**, set line ending to Newline.
   Put the probe in pH 7.00 buffer, allow stabilization, then send `CAL7`.
   Rinse and repeat in pH 4.00 buffer, sending `CAL4`.
   The calibration values are stored in ESP32 flash.
3. Close Serial Monitor (only one application may own the serial port).
4. Open LeafCare AI over HTTPS in **desktop Chrome or Edge**, log in, open
   **Soil pH Checker**, and click **Connect USB sensor**. Select the ESP32
   serial device in the browser chooser.
5. A calibrated device emits JSON lines like
   `{"ph":6.72,"calibrated":true}`. The website shows the live number.
   Click **Use reading** to copy the latest value into the existing pH
   analysis and display crop-specific reference guidance.
6. Disconnect before unplugging the device. Reconnect when needed.

The website accepts **only** a numeric pH from 0 through 14 in a `ph`
field or a line formatted `pH: 6.72`; uncalibrated JSON messages with
`"calibrated":false` are rejected. It does not silently guess a pH from
raw voltage, images, or generic text logs.

**Accuracy note:** This is an educational sensor integration, not a validated
laboratory test. Probe quality, calibration, temperature, electrode care and
sample preparation matter. Standard water-based pH probes normally require a
proper soil/water slurry rather than direct insertion into dry soil. Follow
the probe manufacturer's instructions. If accuracy matters for soil amendments,
confirm the result with an accredited soil-testing laboratory.

**Privacy:** Sensor data is read inside the browser and is **not uploaded**
or saved to your LeafCare account. The serial port requires explicit permission;
closing the tab or disconnecting releases it. An internet connection is still
needed for the hosted website and other live AI features.


## Water pH Monitor (irrigation water)

LeafCare's **Soil pH Checker** now has two switchable modes: **Soil pH**
and **Water pH Monitor**, both accessible under the existing soil pH
navigation and via a new **Water pH Monitor** shortcut on the homepage.

**Water mode** is for **actual measured irrigation water** (well/borewell,
canal/river, pond/reservoir, tank, rainwater or another source):

- Enter a reading from a properly calibrated *water-rated* pH meter,
  a water pH test kit or an accredited laboratory.
- Interpret the result on a 0–14 pH scale and compare it with the **FAO
  normal reference interval of 6.5–8.4 for irrigation water**. An in-range
  value does **not** mean that water is safe or suitable for a particular
  field, crop, or drinking.
- A separate USB water-sensor interface accepts a compatible water pH probe
  and an ESP32/Arduino via desktop Chrome/Edge Web Serial (HTTPS; 115200
  baud). Select the device with **Connect water sensor**. It must send
  **newline-separated JSON** including numeric pH 0–14 and
  `"calibrated":true` (e.g. `{"ph":7.2,"calibrated":true}`).
  Optional `"sample_type":"water"` is accepted; an explicit non-water
  sample type is rejected.
- **Use reading** copies a fresh measured sensor value into the water pH
  checker. The **Live session monitor** displays the last 12 actual
  calibrated USB readings and minimum, maximum and average. It does not
  synthesize data or stream to the server.
- English, Hindi and Marathi labels, instructions and guidance.
- Soil and water interpretation stay separate. Selecting Water mode does
  not change or replace a soil-pH measurement.

### Water sensor setup and precautions

The existing
[`hardware/esp32_soil_ph_usb.ino`](hardware/esp32_soil_ph_usb.ino)
sketch demonstrates the serial protocol and two-point calibration on a
classic ESP32. It may be used to read water **only with a pH electrode and
amplifier explicitly rated and calibrated for liquid water**. A sensor
rated only for direct soil testing is **not** automatically waterproof or
suitable for immersion. Disconnect the soil sensor in LeafCare before
trying to access the *same* serial port from Water mode. A separately
configured sensor may also use `"sample_type":"water"`. Keep the probe
within its manufacturer's specified temperature, voltage and immersion limits.

**pH alone does not establish suitability for irrigation.** Depending
on source and use, a water laboratory should assess electrical
conductivity (EC), total salinity, sodium adsorption ratio (SAR),
alkalinity/bicarbonates and other relevant ions/contaminants. A pH
outside the reference range is a reason to verify the measurement and
test further, **not** proof the water cannot be used. Do not add acids,
alkalis, fertilizer or chemicals based solely on the monitor.

**Privacy:** Measurements and live trend points stay in the browser's
current page session and are not sent to Render, the database, or the
owner dashboard. Refreshing/closing the page clears the live trend;
sensor access is explicitly granted by the user.

Reference (FAO): [Water quality for agriculture, Ayers & Westcot]
(https://www.fao.org/4/t0234e/t0234e06.htm), [FAO irrigation-water
guidelines](https://www.fao.org/4/T0234e/T0234E01.htm).

## Indian crop database and Indian field guidance

The application seeds a **Indian crop and garden plant reference catalog** into the
SQL \`crop_profiles\` table on startup. This catalog adds Indian crops to the
scanner: tomato, potato, chilli, rice, cotton, soybean, sugarcane, onion, garlic,
brinjal, okra, groundnut, wheat, chickpea (harbhara), pigeon pea (tur),
green gram (moong), black gram (urad), sorghum (jowar), pearl millet (bajra),
finger millet (nachni), mustard, turmeric, ginger, banana, mango, pomegranate,
grapes and many more.

Each profile has English, Hindi and Marathi names, a crop category, general
Kharif/Rabi/Zaid season examples, and **possible** field problems. Season
windows depend on district, variety, planting date and irrigation. Possible
problems are **not** a diagnosis. The database updates are idempotent and
do not overwrite farmers' scan history.

- Scanner: search by crop name in English, Hindi or Marathi, or choose a crop
  from the dropdown. Select Kharif/Rabi/Zaid and current field conditions for
  contextual monsoon, irrigation and drainage notes.
- API (login required): GET \`/api/crops\` returns the catalog.
- Soil pH: any catalog crop can be selected, but pH targets are only shown
  for crops with an existing reference. Other crops display **no verified
  crop-specific pH range** rather than receiving a fabricated range.
- **Important**: The hosted Hugging Face image model remains an
  **indoor-plant classifier**. Adding catalog records does not train its
  neural network. Unverified crops produce an **Inconclusive** reference note
  instead of a misleading disease label. Selected legacy crops also have
  conservative reliability checks.

Suggested Indian agriculture reference sources:
- ICAR-NRIIPM, crop-specific integrated pest management material:
  https://nriipm.res.in/extension-folders.aspx
- ICAR-NRIIPM curated crop and pest databases:
  https://nriipm.res.in/OnlineDatabases.aspx
- ICAR Krishi Vigyan Kendras (KVKs) for district-level advice:
  https://icar.org.in/en/krishi-vigyan-kendras-kvks
- Agricultural advisories by ICAR:
  https://icar.gov.in/sites/default/files/Circulars/ICAR-En-Kharif-Agro-Advisories-for-Farmers-2025.pdf

### Train a classifier on field images from India (NOT yet executed)

A **training-ready script** is included at
[\`training/train_indian_field_model.py\`](training/train_indian_field_model.py).
No real labeled Indian field-image dataset, training run, evaluation
results or trained weights have been supplied. The live hosted model has
**not** been retrained or replaced.

To train responsibly, gather consented images (with proper usage rights)
from **multiple Indian farms and districts**, covering different seasons,
phone cameras, crop growth stages, and healthy/diseased cases. Have crop
disease specialists verify labels and keep unknown conditions separate.
Do not infer labels from image filenames or an unchecked prediction.

Create a UTF-8 CSV with columns \`path,crop,disease,split,field_id\`.
Example layout (these example photos do not exist):

\`\`\`csv
path,crop,disease,split,field_id
images/tomato_farmA_001.jpg,Tomato,Early Blight,train,farm_A
images/tomato_farmB_002.jpg,Tomato,Early Blight,val,farm_B
images/tomato_farmC_003.jpg,Tomato,Early Blight,test,farm_C
images/tomato_farmD_004.jpg,Tomato,Healthy,train,farm_D
images/tomato_farmE_005.jpg,Tomato,Healthy,val,farm_E
images/tomato_farmF_006.jpg,Tomato,Healthy,test,farm_F
\`\`\`

Keep each \`field_id\` in only ONE split to reduce leakage between train,
validation and test. All classes must appear in all three splits; for real
evaluation use many images and diverse farms per class, not just one photo.
Review duplicate/cropped copies separately. Hold out entire farm locations
and, ideally, another season or year for external generalization testing.

Run training **on a machine with PyTorch and the labeled dataset**:
\`\`\`powershell
python -m pip install -r training/requirements.txt
python training/train_indian_field_model.py --manifest data/field_images.csv --epochs 20 --output training/runs/indian-v1
\`\`\`

The script fine-tunes MobileNetV3, evaluates macro F1 on validation data,
early-stops, and reports test-set results and confusion matrix separately.
It saves \`best_model.pt\` and \`report.json\` under the output folder.
Training can take significant compute. Do not commit private field photos
or large model weights to GitHub without permission.

Before any production deployment, review confusion by crop/disease and test
on separate Indian farms and monsoon/non-monsoon images, calculate
appropriate reject/uncertainty thresholds, check out-of-domain images
and seek field-expert review. **The model will not be activated automatically**:
a trained model must be hosted behind a compatible inference endpoint and
integrated deliberately, then retested.



## Private Owner Console and farmer feedback

LeafCare has a **separately authenticated owner dashboard** on the same Render
Flask service (no second paid server required):

- **Owner login:** `/owner/login`
- **Owner overview:** `/owner` — total registered users, new signups in the
  last 30 days, total and weekly saved scans, common crops, feedback count,
  and average voluntary star rating.
- **Customers:** `/owner/customers` — searchable, paginated customer names,
  registered emails, signup dates, scan counts and latest scan dates.
- **Feedback inbox:** `/owner/feedback` — ratings, comments and status
  controls (new, reviewing, resolved); shows contact email with the feedback
  only when the customer opted into follow-up.
- **Farmer feedback:** integrated as a `Feedback` page inside `/dashboard`
  (sidebar, homepage and scrollable mobile bottom navigation), with a
  1–5 star rating, category, message, optional follow-up permission and
  the farmer's five most recent entries. The existing `/feedback` route
  remains available as a standalone page for all entries.
  Form submissions redirect back to `/dashboard#feedback`; status and
  deletion are reflected in the embedded page and the private owner inbox.
- **Privacy notice:** `/privacy`.

The owner pages deliberately **never display customer passwords, password
hashes, private scan advice, or raw uploaded images**. Feedback entries are
private and stored in the existing database. To minimize spam, accounts can
submit at most five feedback messages per 24 hours. POST forms use Flask-WTF
CSRF protection, and owner pages are marked no-store/noindex.

### Secure owner access setup (Render)

Set these secret environment variables in your Render web service:

- `LEAFCARE_OWNER_USERNAME`: your separate owner login name. It is NOT a
  public farmer account.
- `LEAFCARE_OWNER_PASSWORD_HASH`: a **Werkzeug scrypt password hash**. Do
  not store the clear-text owner password in GitHub or this variable.
  Generate a hash locally using:

```powershell
python -c "from werkzeug.security import generate_password_hash; from getpass import getpass; print(generate_password_hash(getpass('New owner password: ')))"
```

Use a long, unique password. Configure both variables in Render
**Environment** and redeploy. Without them, the owner login is intentionally
disabled (503). The username and password hash are only read server-side;
no owner access is granted through ordinary public registration. To revoke
owner sessions, replace the password hash in Render: existing owner sessions
become invalid.

**Operational note:** The in-memory IP-based login throttle is a best-effort
safeguard for the current single-worker Render deployment; for multi-instance
production, use a shared Redis-backed rate limiter and consider 2FA. Only
log in at the HTTPS production domain, never share your credentials, and
restrict access to the Render admin account.

**Privacy responsibility:** Update the published privacy notice with an owner
contact address, data retention policy and legally required disclosures before
collecting substantial personal information. Do not use users' registration
emails for unsolicited marketing or contact them from feedback without opt-in.


## Windows setup

Use Python 3.10 or later. In PowerShell, from the project directory:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
$env:SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(32))"
$env:DATABASE_PATH = ".\leafcare.db"
$env:FLASK_ENV = "development"
python app.py
```

Open `http://127.0.0.1:5000`, register an account, and sign in. The database is
created automatically at `leafcare.db` in the project directory by default.
Set a stable `SECRET_KEY` when you need sessions to survive application
restarts; do not commit it to source control.

If PowerShell blocks virtual-environment activation, run this in the current
PowerShell window and activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\venv\Scripts\Activate.ps1
```

Run the test suite and Python syntax check:

```powershell
python -m unittest discover -s tests -v
python -m py_compile app.py extensions.py forms.py models.py tests\test_app.py
```

## Configuration

| Variable | Local development | Render |
| --- | --- | --- |
| `SECRET_KEY` | Optional; a random key is generated if absent | Required; `render.yaml` generates a secret |
| `DATABASE_PATH` | Optional; defaults to `leafcare.db` in the project | Set to `/var/data/leafcare.db` |
| `DATABASE_URL` | Optional alternative to `DATABASE_PATH` | Optional alternative connection URI |
| `FLASK_ENV` | Set to `development` for the local debug server | Set to `production` |

`DATABASE_URL` takes precedence over `DATABASE_PATH`. If either variable
contains a SQLite URI/path, its parent directory is created automatically. The
application refuses to start in production if neither database variable is
configured; it will not silently create a temporary production database.

## Deploy to Render from GitHub

1. Create an empty repository on GitHub (do not initialize it with another
   README). From PowerShell in the project directory, push the project:

   ```powershell
   git init
   git add .
   git commit -m "Prepare LeafCare AI for deployment"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPOSITORY>.git
   git push -u origin main
   ```

   Replace the two placeholders with your GitHub account and repository name.
   Do not upload `venv/`, `.env`, or database files; `.gitignore` excludes
   these. Never put production secrets in GitHub.
2. In Render, choose **New + → Blueprint**, connect the GitHub repository, and
   let Render read `render.yaml`.
3. Use these exact commands if creating the web service manually:
   - Build: `python -m pip install -r requirements.txt`
   - Start: `gunicorn app:app`
4. Configure the service environment:
   - `SECRET_KEY`: a long random secret (or use Render's generated value)
   - `DATABASE_PATH`: `/var/data/leafcare.db`
   - `FLASK_ENV`: `production`
5. Add a persistent disk mounted at `/var/data`. The included blueprint
   requests a 1 GB disk. Confirm the selected Render plan supports persistent
   disks; disk availability and pricing are controlled by Render.
6. Deploy and wait for the `/health` check to report healthy.
7. Open the deployed URL, register a test account, log out, sign in with the
   correct password, and verify that an incorrect password is rejected. Run a
   scan to check that the result appears in that account's dashboard history.

Render's default filesystem is ephemeral. Without the persistent disk, SQLite
data can be lost when the service restarts or is redeployed. This SQLite setup
is intended for a single web-service instance and is not suitable for
multi-instance scaling or concurrent high-volume workloads. Back up the disk
data before destructive changes.

The app listens on `0.0.0.0` and uses Render's `PORT` when started with
`python app.py`; the production Gunicorn command is `gunicorn app:app`.
`render.yaml` also configures the health endpoint and the persistent disk.

## Hosted model and privacy

- Space: `https://kumarjitc-indoor-plant-disease-gradio-app.hf.space`
- API: `/predict`
- Images are sent from the Flask server to the hosted third-party model.
- Temporary normalized image files are deleted after inference.
- If the Space is sleeping or unavailable, the site reports an error instead
  of fabricating a prediction.
- Results can be wrong. Guidance is general and is not a pesticide prescription;
  seek local agricultural expertise before acting.

The crop selector is saved with each scan, but the hosted model predicts from
the image and does not receive that selector as an input.

## Project files

- `app.py` — Flask application factory, authentication routes, image analysis,
  history, and health check
- `extensions.py`, `forms.py`, `models.py` — shared extensions, validated forms,
  users, and scan-history database models
- `templates/` — dashboard and authentication pages
- `static/` — dashboard, scanner, and authentication scripts/styles
- `tests/test_app.py` — authentication, authorization, persistence, CSRF, and
  prediction-persistence tests
- `render.yaml`, `Procfile` — Render Blueprint and production startup settings

## LeafCare Robot Control Centre

Connect an ESP32 + Raspberry Pi robot for calibrated pH and relative moisture telemetry, camera snapshots and local pump status. See the [robot setup and safety guide](hardware/robot/README.md). Prototype firmware defaults to monitoring-only; hardware calibration and independent physical safeguards are required. Fertilizer is not inferred from pH or photos.

### Independent visual cross-check

With the scanner's vision option enabled, Groq Qwen examines photo suitability, crop candidates and visible symptoms before accepting a legacy model result. Conflicts, unclear images and unsupported classes produce an unsaved visual review, not a diagnosis. Scores are not calibrated field accuracy. Live provider access and expert-labeled photo evaluation are required before claiming reliability.

### Vision permission troubleshooting

A live HTTP 403 from Groq is an access failure, not a bad plant photo. In Groq console check organization and project model permissions for `qwen/qwen3.8-27b`, and accept model terms if required. The optional `GROQ_VISION_API_KEY` Render secret can be set to a key for an authorized project without changing the voice assistant's `GROQ_API_KEY`. Never put keys in the repo. If independent review is requested but unavailable, the scanner returns provisional suggestions and the service error category without saving a diagnosis. Farmers can explicitly opt out for limited single-model screening.

### Published model coverage correction

The [Plantulus class metadata](https://huggingface.co/KumarjitC/plantulus-doctor/blob/main/class_info.json) lists 54 classes across 19 plant types. The catalog now distinguishes bell pepper from chilli and orange from generic citrus; rice is reference-only. Soybean, blueberry and raspberry have only healthy classes, so their health remains inconclusive. This corrects routing and does not validate field accuracy or repair Groq permissions. If cross-checking fails, the user may explicitly choose limited single-model screening. The model can force a class on unrelated photos.

### Scanner interaction and privacy improvements

New photos reset crop selection and stale results. Limited screening applies to a single request, and the camera stops on page changes. The interface reports slow requests and times out its wait after 90 seconds (server-side processing may still finish; check history before retrying). Private responses are marked no-store. An independent healthy screening result requires an explicit visual report of no obvious symptoms; disease screening requires visible signs. This is not clinical or field validation.


### Immersive visual experience

The sign-in and overview screens use a locally hosted, AI-generated botanical photograph optimized as WebP. The optional 3-D leaf explorer renders an illustrative curved leaf mesh entirely in the browser, with touch/pointer and arrow-key rotation, reset and optional auto-rotation. It is not a scan result, plant identification, or actual sensor data. The explorer is inactive until opened, stops animation when hidden or closed, and respects reduced-motion preferences. Core screening, account, voice, weather, soil/water monitoring and robot functions are unchanged. Run `node tests/test_immersive.cjs` to check rendering and interaction logic.


### Public introductory website

All visitors can see the standalone LeafCare product introduction at `/` and `/welcome`. Signed-in visitors get a workspace link; the installed app's `/login` start URL and post-login routing to the dashboard remain unchanged. Original optimized botanical artwork, motion-aware scrolling, an interactive tool menu and the shared illustrative 3D explorer are self-contained; no new third-party runtime library or paid service is needed. Sign-in, registration and authenticated farming tools remain separate. The introduction describes tools rather than displaying invented scan results or unverified sensor data. Run `node tests/test_landing.cjs` for the interaction and language checks.
