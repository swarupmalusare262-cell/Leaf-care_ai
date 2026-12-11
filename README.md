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
