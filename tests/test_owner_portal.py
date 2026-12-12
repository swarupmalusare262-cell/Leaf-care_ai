import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sqlalchemy.engine import URL
from werkzeug.security import generate_password_hash

from app import create_app
from extensions import db
from models import Feedback, ScanHistory, User


class OwnerPortalTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        uri = URL.create(
            "sqlite", database=str(Path(self.dir.name) / "owner-tests.db")
        ).render_as_string(hide_password=False)
        self.app = create_app({
            "TESTING": True,
            "SECRET_KEY": "owner-unit-tests-not-production",
            "SQLALCHEMY_DATABASE_URI": uri,
            "WTF_CSRF_ENABLED": False,
        })
        self.client = self.app.test_client()
        self.username = "leafcare-owner"
        self.password = "ExampleOwnerPassphrase36!Unique"
        self.owner_vars = patch.dict(os.environ, {
            "LEAFCARE_OWNER_USERNAME": self.username,
            "LEAFCARE_OWNER_PASSWORD_HASH": generate_password_hash(self.password),
        })
        self.owner_vars.start()

    def tearDown(self):
        self.owner_vars.stop()
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.dir.cleanup()

    def farmer(self, name="Asha Farmer", email="asha@example.test"):
        return self.client.post("/register", data={
            "full_name": name,
            "email": email,
            "password": "StrongFarmerPass123",
            "confirm_password": "StrongFarmerPass123",
        }, follow_redirects=True)

    def owner_login(self, password=None):
        return self.client.post("/owner/login", data={
            "username": self.username,
            "password": self.password if password is None else password,
        }, follow_redirects=True)

    def test_owner_requires_separate_login_even_if_farmer_signed_in(self):
        anonymous = self.client.get("/owner")
        self.assertEqual(anonymous.status_code, 302)
        self.assertIn("/owner/login", anonymous.headers["Location"])
        self.farmer()
        for path in ("/owner", "/owner/customers", "/owner/feedback"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 302)
            self.assertIn("/owner/login", response.headers["Location"])
        page = self.client.get("/owner/login")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"Welcome, owner.", page.data)
        self.assertIn("no-store", page.headers["Cache-Control"])
        denied = self.client.post("/owner/login", data={
            "username": self.username, "password": "definitely-wrong",
        })
        self.assertEqual(denied.status_code, 200)
        self.assertNotIn(b"Customer directory", denied.data)
        allowed = self.owner_login()
        self.assertEqual(allowed.status_code, 200)
        self.assertIn(b"Registered farmers", allowed.data)
        self.assertNotIn(b"password_hash", allowed.data)
        # A farmer login must not inherit privileged owner session.
        self.client.post("/owner/logout")
        self.assertEqual(self.client.get("/owner").status_code, 302)

    def test_customer_feedback_cannot_be_forged_or_read_by_other_farmers(self):
        self.farmer()
        result = self.client.post("/feedback", data={
            "category": "idea", "rating": "5",
            "message": "Please support more Indian cotton diseases.",
        }, follow_redirects=True)
        self.assertEqual(result.status_code, 200)
        self.assertIn(b"Thanks!", result.data)
        with self.app.app_context():
            f = Feedback.query.one()
            self.assertEqual(f.status, "new")
            self.assertFalse(f.contact_ok)
            self.assertEqual(f.user.full_name, "Asha Farmer")
            self.assertEqual(f.rating, 5)
        self.client.post("/logout")
        self.farmer("Second User", "second@example.test")
        page = self.client.get("/feedback")
        self.assertNotIn(b"Please support more", page.data)
        forbidden = self.client.post("/feedback/1/delete")
        self.assertEqual(forbidden.status_code, 404)
        self.client.post("/logout")
        self.owner_login()
        owner = self.client.get("/owner/feedback")
        self.assertEqual(owner.status_code, 200)
        self.assertIn(b"Please support more Indian cotton diseases.", owner.data)
        self.assertIn(b"No contact permission granted", owner.data)
        self.assertNotIn(b"asha@example.test", owner.data)

    def test_owner_review_status_and_consent_visibility(self):
        self.farmer()
        response = self.client.post("/feedback", data={
            "category": "bug", "rating": "2",
            "message": "The leaf scanner occasionally times out.",
            "contact_ok": "on",
        })
        self.assertEqual(response.status_code, 302)
        self.client.post("/logout")
        self.owner_login()
        inbox = self.client.get("/owner/feedback")
        self.assertIn(b"asha@example.test", inbox.data)
        self.assertIn(b"2/5", inbox.data)
        result = self.client.post("/owner/feedback/1/status", data={
            "status": "resolved",
        }, follow_redirects=True)
        self.assertEqual(result.status_code, 200)
        with self.app.app_context():
            note = db.session.get(Feedback, 1)
            self.assertEqual(note.status, "resolved")
            self.assertIsNotNone(note.resolved_at)
        invalid = self.client.post("/owner/feedback/1/status", data={
            "status": "admin",
        })
        self.assertEqual(invalid.status_code, 400)

    def test_feedback_embedded_in_dashboard_and_owner_inbox(self):
        self.farmer()
        page = self.client.get("/dashboard")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b'id="feedback" class="page feedback-main-page"', page.data)
        self.assertIn(b'data-target="feedback"', page.data)
        self.assertIn(b'data-mobile-target="feedback"', page.data)
        self.assertIn(b'id="mainFeedbackForm"', page.data)
        self.assertIn(b'name="origin" value="dashboard"', page.data)
        self.assertIn(b'feedback-main.js', page.data)
        self.assertIn(b'data-feedback-text="home"', page.data)
        saved = self.client.post("/feedback", data={
            "category": "crop", "rating": "5",
            "message": "Please add more Indian field crop diseases.",
            "origin": "dashboard",
        })
        self.assertEqual(saved.status_code, 302)
        self.assertTrue(saved.headers["Location"].endswith("/dashboard#feedback"))
        page = self.client.get("/dashboard")
        self.assertIn(b"Please add more Indian field crop diseases.", page.data)
        self.assertIn(b"/feedback/1/delete", page.data)
        self.client.post("/logout")
        self.owner_login()
        inbox = self.client.get("/owner/feedback")
        self.assertEqual(inbox.status_code, 200)
        self.assertIn(b"Please add more Indian field crop diseases.", inbox.data)

    def test_dashboard_feedback_delete_redirect_and_ownership(self):
        self.farmer()
        self.client.post("/feedback", data={
            "category": "idea", "rating": "4",
            "message": "Please add local market alerts for crops.",
            "origin": "dashboard",
        })
        deleted = self.client.post("/feedback/1/delete", data={"origin":"dashboard"})
        self.assertEqual(deleted.status_code, 302)
        self.assertTrue(deleted.headers["Location"].endswith("/dashboard#feedback"))
        self.assertNotIn(b"Please add local market alerts", self.client.get("/dashboard").data)
        with self.app.app_context():
            self.assertEqual(Feedback.query.count(), 0)

    def test_invalid_embedded_feedback_stays_inside_dashboard(self):
        self.farmer()
        result = self.client.post("/feedback", data={
            "category": "general", "rating": "7",
            "message": "Something else about LeafCare feedback.",
            "origin": "dashboard",
        })
        self.assertEqual(result.status_code, 302)
        self.assertTrue(result.headers["Location"].endswith("/dashboard#feedback"))
        content = self.client.get("/dashboard").data
        self.assertIn(b"Choose a category and 1", content)
        self.assertIn(b'feedback-main-page', content)
        with self.app.app_context():
            self.assertEqual(Feedback.query.count(), 0)

    def test_feedback_validation_and_escaping(self):
        self.farmer()
        for invalid in [
            {"category": "general", "rating": "7", "message": "A long valid text"},
            {"category": "bad", "rating": "4", "message": "A long valid text"},
            {"category": "bug", "rating": "4", "message": "tiny"},
        ]:
            response = self.client.post("/feedback", data=invalid)
            self.assertEqual(response.status_code, 200)
        with self.app.app_context():
            self.assertEqual(Feedback.query.count(), 0)
        self.client.post("/feedback", data={
            "category": "general", "rating": "3",
            "message": "<script>alert('xss')</script> very unhappy",
        })
        display = self.client.get("/feedback")
        self.assertNotIn(b"<script>alert", display.data)
        self.assertIn(b"&lt;script&gt;", display.data)

    def test_owner_customer_directory_and_statistics(self):
        self.farmer()
        with self.app.app_context():
            user = User.query.first()
            db.session.add(ScanHistory(
                user_id=user.id, plant_name="Cotton", disease_name="Inconclusive",
                health_status="Uncertain", treatment_advice="See local experts",
            ))
            db.session.commit()
        self.client.post("/logout")
        self.owner_login()
        dashboard = self.client.get("/owner")
        self.assertIn(b"Most scanned crops", dashboard.data)
        self.assertIn(b"Cotton", dashboard.data)
        customers = self.client.get("/owner/customers?q=asha")
        self.assertIn(b"asha@example.test", customers.data)
        self.assertNotIn(b"StrongFarmerPass123", customers.data)
        self.assertNotIn(b"password_hash", customers.data)
        unmatched = self.client.get("/owner/customers?q=doesnotexist")
        self.assertIn(b"No matching customers", unmatched.data)

    def test_login_retries_keep_username_without_exposing_password(self):
        attempted = "leafcare-owner"
        fail = self.client.post("/owner/login", data={
            "username": attempted,
            "password": "incorrect-example",
        })
        self.assertEqual(fail.status_code, 200)
        self.assertIn(b'value="leafcare-owner"', fail.data)
        self.assertNotIn(b"incorrect-example", fail.data)
        self.assertIn(b'id="ownerPasswordToggle"', fail.data)
        self.assertIn(b"owner-login.js", fail.data)
        self.assertIn("no-store", fail.headers["Cache-Control"])
        self.assertEqual(fail.headers["X-Frame-Options"], "DENY")
        self.assertEqual(fail.headers["Referrer-Policy"], "same-origin")
        script = self.client.get("/static/owner-login.js")
        self.assertEqual(script.status_code, 200)
        self.assertIn(b"aria-pressed", script.data)
        allowed = self.owner_login()
        self.assertEqual(allowed.status_code, 200)
        self.assertIn(b"Most scanned crops", allowed.data)

    def test_mobile_sign_out_remains_accessible(self):
        self.owner_login()
        dashboard = self.client.get("/owner")
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn(b'owner-mobile-logout', dashboard.data)
        self.assertEqual(dashboard.data.count(b'action="/owner/logout"'), 2)
        self.assertIn(b'name="csrf_token"', dashboard.data)
        response = self.client.post("/owner/logout")
        self.assertEqual(response.status_code, 302)
        denied = self.client.get("/owner/customers")
        self.assertEqual(denied.status_code, 302)

    def test_feedback_review_keeps_selected_filter(self):
        self.farmer()
        result = self.client.post("/feedback", data={
            "category": "bug", "rating": "4",
            "message": "Please improve the responsive layout.",
        })
        self.assertEqual(result.status_code, 302)
        self.client.post("/logout")
        self.owner_login()
        page = self.client.get("/owner/feedback?status=new&page=1")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b'name="view_status" value="new"', page.data)
        response = self.client.post("/owner/feedback/1/status", data={
            "status": "resolved", "view_status": "new", "page": "1",
        })
        self.assertEqual(response.status_code, 302)
        self.assertIn("status=new", response.headers["Location"])
        self.assertIn("page=1", response.headers["Location"])
        redirected = self.client.get(response.headers["Location"])
        self.assertNotIn(b"Please improve the responsive layout.", redirected.data)

    def test_private_paths_excluded_from_search_robots(self):
        response = self.client.get("/robots.txt")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Disallow: /owner\n", response.data)
        self.assertIn(b"Disallow: /dashboard\n", response.data)
        self.assertIn(b"Disallow: /feedback\n", response.data)
        self.assertIn("text/plain", response.mimetype)

    def test_owner_login_disabled_without_configuration(self):
        self.owner_vars.stop()
        self.owner_vars = patch.dict(os.environ, {
            "LEAFCARE_OWNER_USERNAME": "",
            "LEAFCARE_OWNER_PASSWORD_HASH": "",
        })
        self.owner_vars.start()
        response = self.client.get("/owner/login")
        self.assertEqual(response.status_code, 503)
        self.assertIn(b"Owner access is not configured", response.data)

    def test_csrf_protects_owner_login_and_feedback(self):
        self.owner_vars.stop()
        self.owner_vars = patch.dict(os.environ, {
            "LEAFCARE_OWNER_USERNAME": self.username,
            "LEAFCARE_OWNER_PASSWORD_HASH": generate_password_hash(self.password),
        })
        self.owner_vars.start()
        csrf_app = create_app({
            "TESTING": True,
            "SECRET_KEY": "csrf-unit-test-key",
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "WTF_CSRF_ENABLED": True,
        })
        client = csrf_app.test_client()
        denied = client.post("/owner/login", data={
            "username": self.username, "password": self.password,
        })
        self.assertEqual(denied.status_code, 400)
        with csrf_app.app_context():
            db.session.remove()
            db.engine.dispose()


if __name__ == "__main__":
    unittest.main()
