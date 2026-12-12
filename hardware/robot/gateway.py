"""Raspberry Pi / Linux gateway for the LeafCare ESP32 robot controller.
Camera snapshots and real serial telemetry only. No cloud-controlled pumps.
Optional one-time, locally approved fertilizer plan. Default: no fertilizer.
Run on the robot, NOT on Render. Python 3.10+.
"""
import argparse
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import re
import time

LOG = logging.getLogger("leafcare-robot")
REQUIRED_BOOLS = ("ph_calibrated", "moisture_calibrated", "armed", "tank_ok",
                  "water_pump", "fertilizer_pump", "auto_irrigation")


def read_plan(path):
    if not path:
        return None
    plan = json.loads(Path(path).read_text(encoding="utf-8"))
    if plan.get("approved") is not True or not plan.get("approved_by") or not plan.get("soil_test_reference"):
        raise ValueError("A locally approved soil-test plan is required.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,60}", str(plan.get("plan_id", ""))):
        raise ValueError("Invalid plan ID.")
    start = datetime.fromisoformat(plan["not_before_utc"])
    end = datetime.fromisoformat(plan["not_after_utc"])
    if start.utcoffset() is None or end.utcoffset() is None or not start < end:
        raise ValueError("Plan must have a valid timezone-aware time window.")
    return {**plan, "start": start, "end": end}


def maybe_feed(plan, data, port, ledger):
    """Reserve the one-time plan before writing; no automatic retry after failure."""
    if plan is None or data.get("feed_ready") is not True:
        return False
    now = datetime.now(timezone.utc)
    if not plan["start"] <= now <= plan["end"]:
        return False
    if not all(data.get(k) is True for k in ("armed", "tank_ok", "ph_calibrated", "moisture_calibrated")):
        return False
    if data.get("water_pump") is not False or data.get("fertilizer_pump") is not False:
        return False
    ledger.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = ledger / (plan["plan_id"] + ".attempted")
    try:
        with path.open("x", encoding="utf-8") as out:
            out.write(now.isoformat() + "\n")
            out.flush()
            os.fsync(out.fileno())
    except FileExistsError:
        return False
    port.write(b"FEED\n")
    port.flush()
    LOG.warning("One approved feed request sent locally. Confirm actual dispensing; never retry automatically.")
    return True


def parse(line):
    try:
        data = json.loads(line)
        if not isinstance(data, dict) or any(type(data.get(k)) is not bool for k in REQUIRED_BOOLS):
            return None
        return data
    except (ValueError, TypeError):
        return None


def main():
    import requests
    import serial
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", default="/dev/ttyUSB0")
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--no-camera", action="store_true")
    parser.add_argument("--feed-plan", help="Optional approved LOCAL one-time plan JSON")
    parser.add_argument("--ledger", default=str(Path.home()/".leafcare-robot"/"feed-ledger"))
    args = parser.parse_args()
    token = os.getenv("LEAFCARE_ROBOT_TOKEN", "").strip()
    if len(token) < 32:
        raise SystemExit("Pair your robot in LeafCare and set LEAFCARE_ROBOT_TOKEN privately.")
    base = os.getenv("LEAFCARE_URL", "https://leaf-care-ai-idwq.onrender.com").rstrip("/")
    if not base.startswith("https://"):
        raise SystemExit("Use an HTTPS LeafCare URL.")
    plan = read_plan(args.feed_plan)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    session = requests.Session()
    session.headers["Authorization"] = "Bearer " + token
    camera = None
    cv2 = None
    if not args.no_camera:
        try:
            import cv2
            camera = cv2.VideoCapture(args.camera)
            camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            if not camera.isOpened():
                camera.release()
                camera = None
                LOG.warning("Camera unavailable; telemetry will continue.")
        except ImportError:
            LOG.warning("OpenCV not installed; telemetry will continue.")
    last_upload = last_image = 0.0
    LOG.info("Starting robot gateway; pump safety and automatic irrigation remain local.")
    try:
        with serial.Serial(args.port, 115200, timeout=2, write_timeout=1) as port:
            while True:
                # Discard old buffered packets after network waits; use the next complete line.
                port.reset_input_buffer()
                raw = port.readline(4096)
                data = parse(raw)
                if data is None:
                    continue
                now = time.monotonic()
                if plan:
                    maybe_feed(plan, data, port, Path(args.ledger))
                if now-last_upload >= 30:
                    last_upload = now
                    try:
                        r = session.post(base+"/api/robot/telemetry", json=data, timeout=(5,10), allow_redirects=False)
                        LOG.info("Telemetry upload HTTP %s", r.status_code)
                    except requests.RequestException:
                        LOG.warning("Telemetry unavailable; local controller remains independent.")
                if camera is not None and now-last_image >= 60:
                    last_image=now
                    try:
                        ok, frame=camera.read()
                        if ok:
                            encoded, jpg=cv2.imencode(".jpg",frame,[cv2.IMWRITE_JPEG_QUALITY,78])
                            if encoded and len(jpg) <= 500000:
                                r=session.post(base+"/api/robot/image", data=jpg.tobytes(),
                                               headers={"Content-Type":"image/jpeg"},timeout=(5,15),allow_redirects=False)
                                LOG.info("Camera upload HTTP %s",r.status_code)
                    except (requests.RequestException, cv2.error):
                        LOG.warning("Camera upload failed.")
    except KeyboardInterrupt:
        LOG.info("Gateway stopped. Use the physical stop to stop local automation.")
    finally:
        if camera is not None:
            camera.release()
        session.close()


if __name__ == "__main__":
    main()
