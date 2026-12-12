"""Gunicorn settings for the existing `gunicorn app:app` Render command.

A single synchronous worker blocks login and page requests whenever the hosted
AI model or Groq API is slow. Use one threaded worker to keep the app responsive
within Render Free's limited memory budget. Do not preload DB connections
before forking.
"""

worker_class = "gthread"
workers = 1
threads = 4
timeout = 120
graceful_timeout = 30
keepalive = 5
max_requests = 800
max_requests_jitter = 80
preload_app = False
