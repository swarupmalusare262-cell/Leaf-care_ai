"""Account-isolated robot telemetry. Actuator decisions stay on the robot."""
import csv
from datetime import datetime, timezone
import hashlib
import math
import secrets
import time
from functools import wraps
from io import BytesIO, StringIO

from flask import Blueprint, jsonify, request, send_file
from flask_login import current_user, login_required
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.exc import IntegrityError
from extensions import csrf, db

robot_bp = Blueprint("robot", __name__)
MAX_IMAGE = 500_000
MAX_HISTORY = 120


class RobotDevice(db.Model):
    __tablename__ = "robot_devices"
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    token_hash = db.Column(db.String(64), nullable=False, unique=True)
    last_seen = db.Column(db.Float, nullable=True)
    image_at = db.Column(db.Float, nullable=True)
    image_data = db.Column(db.LargeBinary, nullable=True)
    latest = db.Column(db.JSON, nullable=True)


class RobotReading(db.Model):
    __tablename__ = "robot_readings"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    at = db.Column(db.Float, nullable=False)
    data = db.Column(db.JSON, nullable=False)


def digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def device_auth(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer ") or not 30 <= len(auth) <= 150:
            return jsonify(error="Robot pairing token required."), 401
        device = RobotDevice.query.filter_by(token_hash=digest(auth[7:])).first()
        if not device:
            return jsonify(error="Invalid or rotated robot token."), 401
        return fn(device, *args, **kwargs)
    return wrapped


@robot_bp.after_request
def private_response(response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@robot_bp.post("/api/robot/pair")
@login_required
def pair():
    token = secrets.token_urlsafe(32)
    device = db.session.get(RobotDevice, current_user.id)
    if device is None:
        device = RobotDevice(user_id=current_user.id, token_hash=digest(token))
        db.session.add(device)
    else:
        device.token_hash = digest(token)
        device.latest = None
        device.last_seen = None
        device.image_data = None
        device.image_at = None
        RobotReading.query.filter_by(user_id=current_user.id).delete()
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify(error="Pairing changed concurrently. Try again."), 409
    return jsonify(token=token, note="Save privately. Pairing again revokes the old token.")


def validate_reading(raw):
    if not isinstance(raw, dict):
        raise ValueError("JSON object required.")
    output = {}
    for name, limit in (("soil_ph", 14), ("moisture_percent", 100)):
        value = raw.get(name)
        if value is not None and (
            type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= limit
        ):
            raise ValueError("Invalid sensor reading: " + name)
        output[name] = value
    for name in ("ph_calibrated", "moisture_calibrated", "armed", "tank_ok",
                 "water_pump", "fertilizer_pump", "auto_irrigation"):
        if type(raw.get(name)) is not bool:
            raise ValueError("Missing or invalid boolean: " + name)
        output[name] = raw[name]
    for field, calibrated in (("soil_ph", "ph_calibrated"), ("moisture_percent", "moisture_calibrated")):
        if not output[calibrated]:
            output[field] = None
        if output[field] is None:
            output[calibrated] = False
    threshold = raw.get("moisture_threshold")
    if threshold is not None and (
        type(threshold) not in (int, float) or not math.isfinite(threshold) or not 0 < threshold < 100
    ):
        raise ValueError("Invalid configured moisture threshold.")
    output["moisture_threshold"] = threshold
    for name in ("water_cycles", "feed_cycles"):
        value = raw.get(name)
        if type(value) is not int or not 0 <= value <= 1000000:
            raise ValueError("Invalid actuator counter: " + name)
        output[name] = value
    output["feed_ready"] = raw.get("feed_ready") is True
    # Do not interpret a relative sensor percentage as volumetric water content.
    output["moisture_unit"] = "relative_calibrated_percent"
    return output


@robot_bp.post("/api/robot/telemetry")
@csrf.exempt
@device_auth
def telemetry(device):
    if request.content_length is None or request.content_length > 8192:
        return jsonify(error="Telemetry is limited to 8 KB."), 413
    try:
        data = validate_reading(request.get_json(silent=True))
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    now = time.time()
    if device.last_seen and now - device.last_seen < 10:
        return jsonify(error="Upload no more than once every 10 seconds."), 429
    device.latest = data
    device.last_seen = now
    db.session.add(RobotReading(user_id=device.user_id, at=now, data=data))
    db.session.flush()
    keep = db.select(RobotReading.id).where(RobotReading.user_id == device.user_id).order_by(
        RobotReading.id.desc()).limit(MAX_HISTORY)
    RobotReading.query.filter(RobotReading.user_id == device.user_id,
                              ~RobotReading.id.in_(keep)).delete(synchronize_session=False)
    db.session.commit()
    return jsonify(ok=True)


@robot_bp.post("/api/robot/image")
@csrf.exempt
@device_auth
def upload_image(device):
    if request.mimetype != "image/jpeg" or request.content_length is None or not 1 <= request.content_length <= MAX_IMAGE:
        return jsonify(error="Send a JPEG snapshot no larger than 500 KB."), 415
    now = time.time()
    if device.image_at and now - device.image_at < 15:
        return jsonify(error="Upload a snapshot no more than once every 15 seconds."), 429
    try:
        with Image.open(BytesIO(request.get_data())) as image:
            if image.format != "JPEG" or not (80 <= image.width <= 1920 and 80 <= image.height <= 1920):
                raise ValueError("Invalid dimensions or format.")
            image.load()
            image = ImageOps.exif_transpose(image).convert("RGB")
            image.thumbnail((960, 960))
            out = BytesIO()
            image.save(out, "JPEG", quality=80)
            data = out.getvalue()
            if len(data) > MAX_IMAGE:
                raise ValueError("Image too large.")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="Invalid JPEG snapshot."), 400
    device.image_data = data
    device.image_at = now
    db.session.commit()
    return jsonify(ok=True)


@robot_bp.get("/api/robot/status")
@login_required
def status():
    device = db.session.get(RobotDevice, current_user.id)
    if not device:
        return jsonify(paired=False, online=False, history=[])
    now = time.time()
    history = RobotReading.query.filter_by(user_id=current_user.id).order_by(RobotReading.id.desc()).limit(30).all()
    return jsonify(paired=True, online=bool(device.last_seen and 0 <= now-device.last_seen <= 90),
                   last_seen=device.last_seen, reading=device.latest,
                   image_at=device.image_at,
                   history=[{"at": r.at, **r.data} for r in reversed(history)])


@robot_bp.get("/api/robot/image")
@login_required
def image():
    device = db.session.get(RobotDevice, current_user.id)
    if not device or not device.image_data:
        return jsonify(error="No robot snapshot yet."), 404
    return send_file(BytesIO(device.image_data), mimetype="image/jpeg", max_age=0)


@robot_bp.post("/api/robot/unpair")
@login_required
def unpair():
    RobotReading.query.filter_by(user_id=current_user.id).delete()
    RobotDevice.query.filter_by(user_id=current_user.id).delete()
    db.session.commit()
    return jsonify(ok=True)


@robot_bp.get("/api/robot/export")
@login_required
def export_readings():
    rows = RobotReading.query.filter_by(user_id=current_user.id).order_by(RobotReading.id.desc()).limit(MAX_HISTORY).all()
    fields = ["soil_ph", "moisture_percent", "moisture_threshold", "ph_calibrated",
              "moisture_calibrated", "armed", "tank_ok", "auto_irrigation",
              "water_pump", "fertilizer_pump", "water_cycles", "feed_cycles", "feed_ready"]
    stream = StringIO()
    writer = csv.writer(stream)
    writer.writerow(["received_utc", "moisture_unit", *fields])
    for row in reversed(rows):
        writer.writerow([datetime.fromtimestamp(row.at, timezone.utc).isoformat(),
                         "relative_calibrated_percent", *[row.data.get(field) for field in fields]])
    return send_file(BytesIO(stream.getvalue().encode("utf-8")), mimetype="text/csv",
                     as_attachment=True, download_name="leafcare-robot-readings.csv")
