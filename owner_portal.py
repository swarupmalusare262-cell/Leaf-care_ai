"""Private owner console and opt-in customer feedback for LeafCare AI.

Owner authentication is independent of farmer accounts. It uses a username
and a scrypt password HASH from Render environment variables; no default
password, public owner registration, or secret in source control.
"""
import hashlib
import logging
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import (
    Blueprint, abort, current_app, flash, redirect, render_template,
    request, session, url_for,
)
from flask_login import current_user, login_required, logout_user
from sqlalchemy import func, or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload
from werkzeug.security import check_password_hash

from extensions import db
from models import Feedback, ScanHistory, User

owner_bp = Blueprint("owner", __name__)
LOG = logging.getLogger(__name__)
OWNER_SESSION_SECONDS = 8 * 3600
OWNER_LOGIN_WINDOW = 15 * 60
OWNER_LOGIN_MAX_FAILS = 8
_failed_attempts = defaultdict(deque)
_attempt_lock = threading.Lock()
CATEGORIES = {
    "general": "General feedback", "bug": "Bug / Website issue",
    "crop": "Crop or disease suggestion", "sensor": "Soil sensor",
    "idea": "Feature idea", "account": "Account / privacy request",
}
FEEDBACK_STATUSES = {"new", "reviewing", "resolved"}


def _owner_settings():
    return (
        (os.getenv("LEAFCARE_OWNER_USERNAME") or "").strip(),
        (os.getenv("LEAFCARE_OWNER_PASSWORD_HASH") or "").strip(),
    )


def _owner_fingerprint(password_hash):
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()


def _owner_session_valid():
    _, secret_hash = _owner_settings()
    if not secret_hash:
        return False
    token = session.get("owner_verified_for")
    verified_at = session.get("owner_verified_at")
    if not isinstance(token, str) or not isinstance(verified_at, (float, int)):
        return False
    if time.time() - verified_at > OWNER_SESSION_SECONDS or time.time() < verified_at:
        return False
    return secrets.compare_digest(token, _owner_fingerprint(secret_hash))


def _owner_guard(route):
    @wraps(route)
    def guarded(*args, **kwargs):
        if not _owner_session_valid():
            session.pop("owner_verified_for", None)
            session.pop("owner_verified_at", None)
            return redirect(url_for("owner.login", next=request.path))
        return route(*args, **kwargs)
    return guarded


def _attempts_blocked(ip):
    now = time.monotonic()
    with _attempt_lock:
        history = _failed_attempts[ip]
        while history and now - history[0] > OWNER_LOGIN_WINDOW:
            history.popleft()
        if len(_failed_attempts) > 1500:
            for key in list(_failed_attempts):
                if not _failed_attempts[key] or now - _failed_attempts[key][-1] > OWNER_LOGIN_WINDOW:
                    del _failed_attempts[key]
        return len(history) >= OWNER_LOGIN_MAX_FAILS


def _record_attempt(ip, valid):
    with _attempt_lock:
        if valid:
            _failed_attempts.pop(ip, None)
        else:
            _failed_attempts[ip].append(time.monotonic())


@owner_bp.after_request
def secure_owner_response(response):
    response.headers["Cache-Control"] = "private, no-store, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    return response


@owner_bp.route("/owner/login", methods=["GET", "POST"])
def login():
    username, password_hash = _owner_settings()
    if not username or not password_hash:
        return render_template("owner_login.html", not_configured=True), 503
    if _owner_session_valid():
        return redirect(url_for("owner.dashboard"))
    if request.method == "POST":
        ip = request.remote_addr or "unknown"
        if _attempts_blocked(ip):
            flash("Too many login attempts. Try again later.", "error")
            return render_template("owner_login.html", not_configured=False), 429
        entered_user = (request.form.get("username") or "").strip()
        entered_password = request.form.get("password") or ""
        # Bound input size. Never log the password or entered username.
        valid = (
            len(entered_user) <= 120 and len(entered_password) <= 256
            and secrets.compare_digest(entered_user.casefold(), username.casefold())
            and check_password_hash(password_hash, entered_password)
        )
        _record_attempt(ip, valid)
        if valid:
            session.clear()
            session.permanent = False
            session["owner_verified_at"] = time.time()
            session["owner_verified_for"] = _owner_fingerprint(password_hash)
            return redirect(url_for("owner.dashboard"))
        flash("Owner login failed. Check your owner username (not your farmer email) and password. Avoid spaces when pasting.", "error")
    return render_template("owner_login.html", not_configured=False)


@owner_bp.post("/owner/logout")
@_owner_guard
def logout():
    session.clear()
    flash("Signed out of the owner console.", "success")
    return redirect(url_for("owner.login"))


@owner_bp.get("/owner")
@_owner_guard
def dashboard():
    now = datetime.now(timezone.utc)
    last_week = now - timedelta(days=7)
    last_month = now - timedelta(days=30)
    users = db.session.query(func.count(User.id)).scalar() or 0
    scans = db.session.query(func.count(ScanHistory.id)).scalar() or 0
    new_users = User.query.filter(User.created_at >= last_month).count()
    scans_week = ScanHistory.query.filter(ScanHistory.scanned_at >= last_week).count()
    pending = Feedback.query.filter(Feedback.status != "resolved").count()
    rating = db.session.query(func.avg(Feedback.rating)).scalar()
    top_crops = (
        db.session.query(ScanHistory.plant_name, func.count(ScanHistory.id))
        .group_by(ScanHistory.plant_name)
        .order_by(func.count(ScanHistory.id).desc())
        .limit(6).all()
    )
    latest = (
        Feedback.query.options(joinedload(Feedback.user))
        .order_by(Feedback.created_at.desc()).limit(6).all()
    )
    return render_template(
        "owner_dashboard.html", active="overview",
        users=users, scans=scans, new_users=new_users, scans_week=scans_week,
        pending=pending, average_rating=round(float(rating), 1) if rating is not None else None,
        top_crops=top_crops, latest=latest,
    )


@owner_bp.get("/owner/customers")
@_owner_guard
def customers():
    page = max(request.args.get("page", 1, type=int) or 1, 1)
    query_text = (request.args.get("q") or "").strip()[:100]
    query = User.query.order_by(User.created_at.desc(), User.id.desc())
    if query_text:
        pattern = "%" + query_text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        query = query.filter(or_(
            User.full_name.ilike(pattern, escape="\\"),
            User.email.ilike(pattern, escape="\\"),
        ))
    results = query.paginate(page=page, per_page=25, error_out=False, max_per_page=25)
    ids = [account.id for account in results.items]
    activities = {}
    if ids:
        activities = {
            user_id: {"count": count, "last_scan": last_scan}
            for user_id, count, last_scan in (
                db.session.query(
                    ScanHistory.user_id,
                    func.count(ScanHistory.id),
                    func.max(ScanHistory.scanned_at),
                )
                .filter(ScanHistory.user_id.in_(ids))
                .group_by(ScanHistory.user_id)
                .all()
            )
        }
    return render_template("owner_customers.html", active="customers",
                           results=results, query_text=query_text, activities=activities)


@owner_bp.get("/owner/feedback")
@_owner_guard
def feedback_list():
    page = max(request.args.get("page", 1, type=int) or 1, 1)
    status = (request.args.get("status") or "all").lower()
    if status not in FEEDBACK_STATUSES:
        status = "all"
    query = Feedback.query.options(joinedload(Feedback.user))
    if status != "all":
        query = query.filter(Feedback.status == status)
    results = query.order_by(Feedback.created_at.desc(), Feedback.id.desc()).paginate(
        page=page, per_page=20, error_out=False, max_per_page=20
    )
    return render_template("owner_feedback.html", active="feedback", results=results,
                           status=status)


@owner_bp.post("/owner/feedback/<int:feedback_id>/status")
@_owner_guard
def feedback_status(feedback_id):
    entry = db.get_or_404(Feedback, feedback_id)
    state = (request.form.get("status") or "").lower()
    if state not in FEEDBACK_STATUSES:
        abort(400)
    entry.status = state
    entry.resolved_at = datetime.now(timezone.utc) if state == "resolved" else None
    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        current_app.logger.exception("Owner failed to update feedback status")
        flash("Could not update the feedback status.", "error")
    else:
        flash("Feedback updated.", "success")
    # Keep the active inbox filter after a review action, rather than
    # unexpectedly returning the owner to the unfiltered first page.
    view = (request.form.get("view_status") or "all").lower()
    if view not in FEEDBACK_STATUSES and view != "all":
        view = "all"
    page = request.form.get("page", type=int) or 1
    page = min(10000, max(1, page))
    return redirect(url_for("owner.feedback_list", status=view, page=page))


@owner_bp.route("/feedback", methods=["GET", "POST"])
@login_required
def feedback():
    # This form requires login to limit spam and link reports to the right
    # account. No additional customer contact fields are collected.
    my_entries = Feedback.query.filter_by(user_id=current_user.id).order_by(
        Feedback.created_at.desc()).limit(5).all()
    from_dashboard = request.method == "POST" and request.form.get("origin") == "dashboard"
    if request.method == "POST":
        category = (request.form.get("category") or "").strip()
        rating_raw = (request.form.get("rating") or "").strip()
        message = (request.form.get("message") or "").strip()
        contact_ok = request.form.get("contact_ok") == "on"
        try:
            rating = int(rating_raw)
        except (TypeError, ValueError):
            rating = 0
        if category not in CATEGORIES or not (1 <= rating <= 5) or not (12 <= len(message) <= 1500):
            flash("Choose a category and 1–5 stars; write 12–1500 characters.", "error")
        else:
            # Limit repeated feedback spam; the user can still read past entries.
            since = datetime.now(timezone.utc) - timedelta(days=1)
            submitted = Feedback.query.filter(
                Feedback.user_id == current_user.id,
                Feedback.created_at >= since,
            ).count()
            if submitted >= 5:
                flash("Feedback limit reached for today (5 messages).", "error")
            else:
                entry = Feedback(
                    user_id=current_user.id, category=category,
                    rating=rating, message=message,
                    contact_ok=contact_ok, status="new",
                )
                db.session.add(entry)
                try:
                    db.session.commit()
                except SQLAlchemyError:
                    db.session.rollback()
                    current_app.logger.exception("Could not save customer feedback")
                    flash("Could not send feedback right now.", "error")
                else:
                    flash("Thanks! Your feedback has been sent to the LeafCare owner.", "success")
                    return redirect(
                        url_for("dashboard") + "#feedback"
                        if from_dashboard else url_for("owner.feedback")
                    )
    # Stay on the new in-dashboard feedback page after validation failures.
    if from_dashboard:
        return redirect(url_for("dashboard") + "#feedback")
    return render_template("customer_feedback.html", categories=CATEGORIES,
                           entries=my_entries)


@owner_bp.post("/feedback/<int:feedback_id>/delete")
@login_required
def delete_my_feedback(feedback_id):
    entry = Feedback.query.filter_by(
        id=feedback_id, user_id=current_user.id
    ).first_or_404()
    db.session.delete(entry)
    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        flash("Could not delete this feedback.", "error")
    else:
        flash("Your feedback was deleted.", "success")
    return redirect(
        url_for("dashboard") + "#feedback"
        if request.form.get("origin") == "dashboard"
        else url_for("owner.feedback")
    )


@owner_bp.get("/privacy")
def privacy():
    return render_template("privacy.html")
