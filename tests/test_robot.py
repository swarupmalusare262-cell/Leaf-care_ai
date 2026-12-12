import io
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from sqlalchemy.engine import URL
from app import create_app
from extensions import db
from robot_portal import validate_reading


class RobotTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = create_app({
            "TESTING": True, "SECRET_KEY": "robot-test-key",
            "SQLALCHEMY_DATABASE_URI": URL.create("sqlite", database=str(Path(self.tmp.name)/"robot.db")).render_as_string(hide_password=False),
            "WTF_CSRF_ENABLED": False,
        })
        self.client = self.app.test_client()
        self.device = self.app.test_client()
        self.client.post("/register", data={"full_name": "Test Farmer",
            "email": "robot-test@example.test", "password": "TestPass1234",
            "confirm_password": "TestPass1234"})

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp.cleanup()

    def sample(self, **changes):
        data = dict(soil_ph=6.7, moisture_percent=35.2, ph_calibrated=True,
                    moisture_calibrated=True, armed=False, tank_ok=False,
                    water_pump=False, fertilizer_pump=False, auto_irrigation=False,
                    moisture_threshold=None, water_cycles=0, feed_cycles=0, feed_ready=False)
        data.update(changes)
        return data

    def test_robot_dashboard_and_readings(self):
        dashboard = self.client.get("/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn(b'id="robot" class="page robot-centre"', dashboard.data)
        self.assertIn(b'data-mobile-target="robot"', dashboard.data)
        self.assertEqual(self.device.get("/api/robot/status").status_code, 401)
        paired = self.client.post("/api/robot/pair")
        self.assertEqual(paired.status_code, 200)
        headers = {"Authorization": "Bearer " + paired.json["token"]}
        self.assertEqual(self.device.post("/api/robot/telemetry", json=self.sample(), headers=headers).status_code, 200)
        status = self.client.get("/api/robot/status").json
        self.assertTrue(status["online"])
        self.assertEqual(status["reading"]["soil_ph"], 6.7)
        self.assertEqual(status["reading"]["moisture_percent"], 35.2)
        self.assertEqual(len(status["history"]), 1)
        image = io.BytesIO()
        Image.new("RGB", (160, 160), "green").save(image, "JPEG")
        result = self.device.post("/api/robot/image", data=image.getvalue(),
                                  content_type="image/jpeg", headers=headers)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.client.get("/api/robot/image").mimetype, "image/jpeg")
        self.assertEqual(self.device.get("/api/robot/image").status_code, 401)
        self.assertEqual(self.client.post("/api/robot/unpair").status_code, 200)
        self.assertFalse(self.client.get("/api/robot/status").json["paired"])

    def test_robot_export_is_private_and_contains_only_own_readings(self):
        self.assertEqual(self.device.get("/api/robot/export").status_code, 401)
        paired = self.client.post("/api/robot/pair")
        headers = {"Authorization": "Bearer " + paired.json["token"]}
        sent = self.device.post("/api/robot/telemetry", json=self.sample(soil_ph=6.73), headers=headers)
        self.assertEqual(sent.status_code, 200)
        report = self.client.get("/api/robot/export")
        self.assertEqual(report.status_code, 200)
        self.assertIn("attachment", report.headers["Content-Disposition"])
        self.assertIn("no-store", report.headers["Cache-Control"])
        self.assertIn(b"6.73", report.data)
        self.assertIn(b"relative_calibrated_percent", report.data)
        self.device.post("/register", data={"full_name": "Second Farmer",
            "email": "robot-second@example.test", "password": "TestPass1234",
            "confirm_password": "TestPass1234"})
        other = self.device.get("/api/robot/export")
        self.assertEqual(other.status_code, 200)
        self.assertNotIn(b"6.73", other.data)

    def test_automatic_screening_controls(self):
        page = self.client.get("/dashboard")
        self.assertIn(b'id="robotCrop"', page.data)
        self.assertIn(b'id="robotAutoScan"', page.data)
        self.assertIn(b'/api/robot/export', page.data)
        source = self.client.get("/static/robot.js").get_data(as_text=True)
        for marker in ("300000", "screenSnapshot", "lastScannedPhoto", "/api/analyze", "document.hidden"):
            self.assertIn(marker, source)

    def test_sensor_validation(self):
        for change in ({"soil_ph":15}, {"moisture_percent":-1}, {"armed":"true"}, {"water_cycles":-1}):
            with self.assertRaises(ValueError):
                validate_reading(self.sample(**change))
        data = validate_reading(self.sample(ph_calibrated=False, moisture_calibrated=False))
        self.assertIsNone(data["soil_ph"])
        self.assertIsNone(data["moisture_percent"])
