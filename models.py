from datetime import datetime, timezone

from flask_login import UserMixin
from werkzeug.security import check_password_hash, generate_password_hash

from extensions import db


def utc_now():
    return datetime.now(timezone.utc)


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(254), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utc_now, nullable=False)
    scans = db.relationship(
        "ScanHistory",
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="ScanHistory.scanned_at.desc()",
    )

    feedbacks = db.relationship(
        "Feedback",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class ScanHistory(db.Model):
    __tablename__ = "scan_history"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plant_name = db.Column(db.String(100), nullable=False)
    disease_name = db.Column(db.String(200), nullable=False)
    health_status = db.Column(db.String(32), nullable=False)
    treatment_advice = db.Column(db.Text, nullable=False)
    scanned_at = db.Column(db.DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    user = db.relationship("User", back_populates="scans")


class CropProfile(db.Model):
    """Curated Indian crop reference catalog, not classifier training data."""

    __tablename__ = "crop_profiles"

    code = db.Column(db.String(80), primary_key=True)
    name_en = db.Column(db.String(100), nullable=False)
    name_hi = db.Column(db.String(120), nullable=False)
    name_mr = db.Column(db.String(120), nullable=False)
    category = db.Column(db.String(60), nullable=False)
    seasons = db.Column(db.String(80), nullable=False)
    common_issues = db.Column(db.Text, nullable=False)
    legacy_model_eligible = db.Column(db.Boolean, default=False, nullable=False)

    def to_dict(self):
        return {
            "code": self.code,
            "name_en": self.name_en,
            "name_hi": self.name_hi,
            "name_mr": self.name_mr,
            "category": self.category,
            "seasons": [s for s in self.seasons.split(",") if s],
            "common_issues": [s for s in self.common_issues.split(";") if s],
            "legacy_model_eligible": self.legacy_model_eligible,
        }



class Feedback(db.Model):
    """Voluntary farmer feedback, visible only to the farmer and app owner."""

    __tablename__ = "customer_feedback"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    category = db.Column(db.String(24), nullable=False, default="general")
    rating = db.Column(db.Integer, nullable=False)
    message = db.Column(db.Text, nullable=False)
    contact_ok = db.Column(db.Boolean, nullable=False, default=False)
    status = db.Column(db.String(18), nullable=False, default="new", index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    resolved_at = db.Column(db.DateTime(timezone=True), nullable=True)
    user = db.relationship("User", back_populates="feedbacks")
