import re

from flask_wtf import FlaskForm
from wtforms import BooleanField, PasswordField, StringField, SubmitField
from wtforms.validators import DataRequired, EqualTo, Length, ValidationError

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email_address(_form, field):
    if not EMAIL_PATTERN.fullmatch(field.data or ""):
        raise ValidationError("Enter a valid email address.")


class RegistrationForm(FlaskForm):
    full_name = StringField(
        "Full name",
        filters=[lambda value: value.strip() if value else value],
        validators=[DataRequired(), Length(min=2, max=120)],
    )
    email = StringField(
        "Email address",
        filters=[lambda value: value.strip().lower() if value else value],
        validators=[DataRequired(), Length(max=254), validate_email_address],
    )
    password = PasswordField(
        "Password",
        validators=[DataRequired(), Length(min=8, max=128)],
    )
    confirm_password = PasswordField(
        "Confirm password",
        validators=[DataRequired(), EqualTo("password", message="Passwords do not match.")],
    )
    submit = SubmitField("Create account")


class LoginForm(FlaskForm):
    email = StringField(
        "Email address",
        filters=[lambda value: value.strip().lower() if value else value],
        validators=[DataRequired(), Length(max=254), validate_email_address],
    )
    password = PasswordField("Password", validators=[DataRequired()])
    remember = BooleanField("Remember me")
    submit = SubmitField("Log in")
