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
