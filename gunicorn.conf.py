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


# One-off deployment smoke probe: no customer data and no credentials in logs.
def post_worker_init(worker):
    import os
    import threading
    from pathlib import Path
    if not os.environ.get("RENDER"):
        return
    marker = Path("/tmp/leafcare-vision-permission-probe-20261214-v1")
    try:
        fd = os.open(marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
    except OSError:
        return

    def probe():
        import tempfile
        from PIL import Image
        from plant_identification import vision_review, VisionUnavailable
        try:
            with tempfile.TemporaryDirectory() as temp:
                photo = Path(temp) / "synthetic-nonplant.jpg"
                Image.new("RGB", (224, 224), (220, 220, 220)).save(photo, "JPEG")
                result = vision_review(photo)
            if result is None:
                worker.log.warning("LEAFCARE_VISION_PROBE: invalid_response")
            else:
                worker.log.info("LEAFCARE_VISION_PROBE: request_accepted; structured_response_valid; photo_state=%s", result["photo_state"])
        except VisionUnavailable as exc:
            worker.log.warning("LEAFCARE_VISION_PROBE: %s", exc.reason)
        except Exception as exc:
            worker.log.warning("LEAFCARE_VISION_PROBE: unexpected_%s", type(exc).__name__)

    threading.Thread(target=probe, name="leafcare-vision-probe", daemon=True).start()
