# FORMLAB Fitness
Standalone fitness-coaching demo. FastAPI, SQLAlchemy and HTML/CSS/JS.
Run locally: pip install -r requirements.txt; uvicorn app:app --reload
Render: pip install -r requirements.txt; uvicorn app:app --host 0.0.0.0 --port $PORT
APP_ENV=demo allows temporary SQLite on Render. Use test-only emails/passwords; accounts may disappear on restart. To enable persistent storage set DATABASE_URL to the separate FormLab PostgreSQL internal URL and APP_ENV=production in the Render dashboard. Set PUBLIC_ORIGIN to the HTTPS service origin if necessary.
No payments, renewals or real coaching services are provided. Demo only; add verified coach details, password recovery, rate limiting, email verification, privacy/terms and payment-provider integration before a commercial launch.
