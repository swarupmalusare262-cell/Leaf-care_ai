import os
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

def configure_database(app):
    database_url = os.environ.get("DATABASE_URL")

    if database_url:
        database_url = database_url.replace(
            "postgresql://", "postgresql+psycopg2://", 1
        )
        app.config["SQLALCHEMY_DATABASE_URI"] = database_url
    else:
        app.config["SQLALCHEMY_DATABASE_URI"] = (
            "sqlite:///leafcare.db"
        )

    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
