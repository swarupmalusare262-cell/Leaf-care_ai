
import os

from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager
from flask_wtf.csrf import CSRFProtect

db = SQLAlchemy()
login_manager = LoginManager()
csrf = CSRFProtect()


def configure_database(app):
    database_url = os.environ.get("DATABASE_URL")

    if database_url:
        if database_url.startswith("postgres://"):
            database_url = database_url.replace(
                "postgres://", "postgresql://", 1
            )

        if database_url.startswith("postgresql://"):
            database_url = database_url.replace(
                "postgresql://", "postgresql+psycopg://", 1
            )

        app.config["SQLALCHEMY_DATABASE_URI"] = database_url

    else:
        if os.environ.get("RENDER", "").lower() == "true":
            raise RuntimeError(
                "DATABASE_URL must be configured on Render."
            )

        app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///leafcare.db"

    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
