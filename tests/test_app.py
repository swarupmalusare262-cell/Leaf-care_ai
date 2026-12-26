import json
import re
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image
from sqlalchemy.engine import URL

from app import create_app, database_uri_from_environment, database_engine_options, prediction_crop_mismatch, localized_guidance, prediction_is_uncertain
from app import get_health_status, format_top_predictions
from extensions import db
from models import CropProfile, ScanHistory, User
from crop_catalog import CROP_CODES, load_indian_crops, indian_field_guidance, legacy_model_label_matches


class LeafCareAppTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_uri = URL.create(
            "sqlite",
            database=str(Path(self.temp_dir.name) / "test-leafcare.db"),
        ).render_as_string(hide_password=False)
        self.app = create_app({
            "TESTING": True,
            "SECRET_KEY": "test-key-not-for-deployment",
            "SQLALCHEMY_DATABASE_URI": database_uri,
            "WTF_CSRF_ENABLED": False,
        })
        self.client = self.app.test_client()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.temp_dir.cleanup()

    def register(self, name="Asha Farmer", email="asha@example.test", password="leafcare123"):
        return self.client.post(
            "/register",
            data={
                "full_name": name,
                "email": email,
                "password": password,
                "confirm_password": password,
            },
            follow_redirects=True,
        )

    def create_user(self, name, email):
        user = User(full_name=name, email=email)
        user.set_password("leafcare123")
        db.session.add(user)
        db.session.commit()
        return user

    def test_indian_crop_database_seed_and_authenticated_directory(self):
        self.assertGreaterEqual(len(CROP_CODES), 45)
        self.assertIn("Cotton", CROP_CODES)
        self.assertIn("Soybean", CROP_CODES)
        self.assertIn("Pigeon Pea", CROP_CODES)
        with self.app.app_context():
            self.assertEqual(CropProfile.query.count(), len(load_indian_crops()))
            cotton = db.session.get(CropProfile, "Cotton")
            self.assertEqual(cotton.name_mr, "कापूस")
            self.assertEqual(cotton.name_hi, "कपास")
            self.assertIn("Kharif", cotton.seasons)
        self.assertNotEqual(self.client.get("/api/crops").status_code, 200)
        self.register()
        response = self.client.get("/api/crops")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()["crops"]
        self.assertEqual(len(data), len(CROP_CODES))
        self.assertIn("Turmeric", {crop["code"] for crop in data})
        self.assertFalse(next(c for c in data if c["code"] == "Cotton")["legacy_model_eligible"])
        dashboard = self.client.get("/dashboard")
        self.assertIn(b'id="cropSearch"', dashboard.data)
        self.assertIn(b'value="Cotton"', dashboard.data)
        self.assertIn("कापूस".encode(), dashboard.data)
        self.assertIn(b'id="fieldSeason"', dashboard.data)
        self.assertIn(b'id="fieldConditions"', dashboard.data)
        self.assertIn(b"crop-library.js", dashboard.data)

    def test_india_field_guidance_and_coverage_flags(self):
        self.assertTrue(legacy_model_label_matches("Tomato", "Tomato___Early_Blight"))
        self.assertFalse(legacy_model_label_matches("Cotton", "Tomato___Early_Blight"))
        self.assertFalse(legacy_model_label_matches("Rice", "Aloe - Leaf Spot"))
        text = indian_field_guidance(
            "Cotton", season="Kharif", field_conditions="Rainy or humid",
            language="mr", model_unverified=True
        )
        self.assertIn("खरीप", text)
        self.assertIn("पाण्याचा निचरा", text)
        self.assertIn("पडताळणी", text)
        self.assertNotIn("कीटकनाशकाचा डोस", text)

    def test_unsupported_indian_crop_returns_inconclusive_without_hosted_inference(self):
        self.register()
        image = BytesIO()
        Image.new("RGB", (128, 128), "green").save(image, format="PNG")
        with patch("app.get_model_client") as remote:
            response = self.client.post(
                "/api/analyze",
                data={
                    "image": (BytesIO(image.getvalue()), "cotton.png", "image/png"),
                    "crop": "Cotton",
                    "season": "Kharif",
                    "field_conditions": "Rainy or humid",
                    "language": "mr",
                }, content_type="multipart/form-data"
            )
            remote.assert_not_called()
        self.assertEqual(response.status_code, 200, response.get_json())
        payload = response.get_json()
        self.assertEqual(payload["disease"], "Inconclusive")
        self.assertEqual(payload["health_status"], "Uncertain")
        self.assertEqual(payload["model_coverage"], "unverified")
        self.assertEqual(payload["top_predictions"], [])
        self.assertIn("खरीप", payload["advice"])
        self.assertIn("मॉडेलची", payload["advice"])
        with self.app.app_context():
            saved = ScanHistory.query.one()
            self.assertEqual(saved.plant_name, "Cotton")
            self.assertEqual(saved.disease_name, "Inconclusive")

    def test_indian_field_context_validation(self):
        self.register()
        image = BytesIO()
        Image.new("RGB", (128, 128), "green").save(image, format="PNG")
        response = self.client.post(
            "/api/analyze",
            data={
                "image": (BytesIO(image.getvalue()), "cotton.png", "image/png"),
                "crop": "Cotton",
                "season": "Summer",
                "field_conditions": "Rainy or humid",
            }, content_type="multipart/form-data"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("season", response.get_json()["error"])

    def test_guidance_is_available_in_hindi_and_marathi(self):
        self.assertIn("स्थानीय कृषि विशेषज्ञ", localized_guidance("hi", "Needs attention"))
        self.assertIn("स्थानिक कृषी तज्ज्ञ", localized_guidance("mr", "Needs attention"))
        self.assertIn("इस परिणाम के आधार पर उपचार न करें", localized_guidance(
            "hi", "Uncertain", crop_mismatch=True, crop="Tomato"
        ))
        self.assertIn("या निष्कर्षावरून उपचार करू नका", localized_guidance(
            "mr", "Uncertain", crop_mismatch=True, crop="Tomato"
        ))
        self.assertIsNone(localized_guidance("en", "Healthy"))

    def test_crop_mismatch_is_flagged_but_unknown_labels_are_not_guessed(self):
        self.assertTrue(prediction_crop_mismatch("Tomato", "Potato___Early_Blight"))
        self.assertTrue(prediction_crop_mismatch("Chilli", "Pepper___Leaf_Spot"))
        self.assertFalse(prediction_crop_mismatch("Bell Pepper", "Pepper___Leaf_Spot"))
        self.assertTrue(prediction_crop_mismatch("Tomato", "Aloe - Leaf Spot"))
        self.assertFalse(prediction_crop_mismatch("Tomato", "Tomato___Leaf_Mold"))
        self.assertFalse(prediction_crop_mismatch("Other", "Aloe - Leaf Spot"))
        self.assertFalse(prediction_crop_mismatch("Tomato", "Leaf Spot"))

    def test_health_status_does_not_match_negative_words_as_healthy(self):
        self.assertEqual(get_health_status(None, "unhealthy", ""), "Needs attention")
        self.assertEqual(get_health_status(None, "abnormal", ""), "Needs attention")
        self.assertEqual(get_health_status(0, "", ""), "Healthy")
        self.assertEqual(get_health_status(None, "healthy", ""), "Healthy")

    def test_conflicting_duplicate_scores_are_uncertain(self):
        label = "Tomato___Leaf_Mold"
        self.assertTrue(prediction_is_uncertain(label, [
            {"label": label, "confidence": 0.1},
            {"label": label.upper(), "confidence": 0.95},
        ], "Needs attention"))

    def test_alternative_predictions_are_unique(self):
        self.assertEqual(format_top_predictions([
            {"label": "Tomato___Leaf_Mold"},
            {"label": "Tomato___Early_Blight"},
            {"label": "tomato___early_blight"},
        ], "Tomato___Leaf_Mold"), [{"label": "Tomato___Early_Blight"}])

    def test_animated_image_rejected_before_inference(self):
        self.register()
        image = BytesIO()
        Image.new("RGB", (120, 120), "green").save(
            image, format="PNG", save_all=True,
            append_images=[Image.new("RGB", (120, 120), "red")],
            duration=100, loop=0,
        )
        with patch("app.get_model_client") as remote:
            response = self.client.post("/api/analyze", data={
                "image": (BytesIO(image.getvalue()), "leaf.png", "image/png"),
                "crop": "Tomato",
            }, content_type="multipart/form-data")
            remote.assert_not_called()
        self.assertEqual(response.status_code, 400)
        self.assertIn("still image", response.get_json()["error"])

    def test_prediction_reliability_gates(self):
        label = "Tomato___Early_Blight"
        self.assertFalse(prediction_is_uncertain(label, {label: 0.85, "Other": 0.15}, "Needs attention"))
        self.assertTrue(prediction_is_uncertain(label, {label: 0.247}, "Needs attention"))
        self.assertTrue(prediction_is_uncertain(label, {}, "Needs attention"))
        self.assertTrue(prediction_is_uncertain(label, {label: 0.65, "Other": 0.60}, "Needs attention"))
        self.assertTrue(prediction_is_uncertain(label, {label: 0.95}, "Healthy"))
        self.assertTrue(prediction_is_uncertain("Tomato___Healthy", {"Tomato___Healthy": 0.95}, "Needs attention"))

    def test_favicon_redirect_and_render_gunicorn_concurrency(self):
        icon = self.client.get("/favicon.ico")
        self.assertEqual(icon.status_code, 302)
        self.assertIn("/static/icons/icon-192.png", icon.headers["Location"])
        static_icon = self.client.get(icon.headers["Location"])
        self.assertEqual(static_icon.status_code, 200)
        config = (Path(__file__).resolve().parents[1] / "gunicorn.conf.py").read_text()
        self.assertIn('worker_class = "gthread"', config)
        self.assertIn("workers = 1", config)
        self.assertIn("threads = 4", config)
        self.assertIn("preload_app = False", config)

    def test_supabase_pooler_uses_no_psycopg_prepared_statements(self):
        uri = "postgresql+psycopg://user:password@pooler.example.com:6543/postgres"
        options = database_engine_options(uri)
        self.assertIsNone(options["connect_args"]["prepare_threshold"])
        self.assertEqual(options["connect_args"]["connect_timeout"], 10)
        self.assertTrue(options["pool_pre_ping"])
        self.assertEqual(options["pool_recycle"], 300)
        self.assertLessEqual(options["pool_size"] + options["max_overflow"], 6)
        # Keep SQLite and test engines untouched.
        self.assertEqual(database_engine_options("sqlite://"), {})

    def test_indian_crop_seed_is_idempotent(self):
        from crop_catalog import seed_crop_profiles, CROP_DEFINITIONS
        with self.app.app_context():
            seed_crop_profiles(db.session)
            self.assertEqual(CropProfile.query.count(), len(CROP_DEFINITIONS))
            seed_crop_profiles(db.session)
            self.assertEqual(CropProfile.query.count(), len(CROP_DEFINITIONS))

    def test_production_database_path_uses_persistent_sqlite_file(self):
        with patch.dict("os.environ", {"DATABASE_PATH": "/var/data/leafcare.db"}, clear=True):
            with patch("app.is_production", return_value=True):
                uri = database_uri_from_environment()
        self.assertTrue(uri.startswith("sqlite:///"))
        self.assertIn("/var/data/leafcare.db", uri)

    def test_database_url_takes_precedence_over_database_path(self):
        database_url = "postgresql://farmer:secret@example.test/leafcare"
        with patch.dict("os.environ", {
            "DATABASE_URL": database_url,
            "DATABASE_PATH": "/var/data/leafcare.db",
        }, clear=True):
            uri = database_uri_from_environment()
        self.assertEqual(
            uri,
            "postgresql+psycopg://farmer:secret@example.test/leafcare",
        )

    def test_pwa_install_assets_and_private_cache_policy(self):
        manifest_response = self.client.get("/static/manifest.webmanifest")
        self.assertEqual(manifest_response.status_code, 200)
        manifest = json.loads(manifest_response.data)
        self.assertEqual(manifest["start_url"], "/login")
        self.assertEqual(manifest["scope"], "/")
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(
            {icon["sizes"] for icon in manifest["icons"]},
            {"192x192", "512x512"},
        )

        for size in (192, 512):
            response = self.client.get(f"/static/icons/icon-{size}.png")
            self.assertEqual(response.status_code, 200)
            with Image.open(BytesIO(response.data)) as image:
                self.assertEqual(image.format, "PNG")
                self.assertEqual(image.size, (size, size))
                image.verify()

        worker = self.client.get("/sw.js")
        self.assertEqual(worker.status_code, 200)
        self.assertEqual(worker.headers["Service-Worker-Allowed"], "/")
        self.assertIn("no-cache", worker.headers.get("Cache-Control", ""))
        source = worker.get_data(as_text=True)
        self.assertIn("request.mode === 'navigate'", source)
        self.assertNotIn("cache.put(request", source)
        self.assertNotIn("'/dashboard'", source)

        offline_page = self.client.get("/static/offline.html")
        self.assertEqual(offline_page.status_code, 200)
        self.assertIn(b"You're offline", offline_page.data)

    def test_soil_ph_usb_sensor_page_and_device_firmware(self):
        self.register()
        response = self.client.get("/dashboard")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'id="soilSensorConnect"', response.data)
        self.assertIn(b'id="soilSensorUse"', response.data)
        self.assertIn(b'id="soilSensorDisconnect"', response.data)
        self.assertIn(b'soil-sensor.js', response.data)
        self.assertIn(b'id="soilPhValue" step="any"', response.data)
        sensor_script = self.client.get("/static/soil-sensor.js")
        self.assertEqual(sensor_script.status_code, 200)
        code = sensor_script.get_data(as_text=True)
        self.assertIn("navigator.serial.requestPort()", code)
        self.assertIn("baudRate:115200", code)
        self.assertIn("obj.calibrated===false", code)
        self.assertIn("value<0||value>14", code)
        self.assertIn("soilPhForm').requestSubmit()", code)

    def test_water_ph_monitor_is_part_of_soil_ph_checker(self):
        self.register()
        page = self.client.get("/dashboard")
        self.assertEqual(page.status_code, 200)
        for item in (
            b'id="soilPhMode"', b'id="waterPhMode"',
            b'id="soilModeTab"', b'id="waterModeTab"',
            b'id="homeWaterShortcut"',
            b'id="waterPhForm"', b'id="waterPhValue"',
            b'id="waterSourceType"', b'id="waterReadingMethod"',
            b'id="waterPhResult"', b'id="waterPhRecent"',
            b'id="waterPhAverage"', b'id="waterPhMin"',
            b'id="waterPhMax"', b'id="waterUsbConnect"',
            b'id="waterUsbUse"', b'id="waterUsbDisconnect"',
            b'water-ph.js',
        ):
            self.assertIn(item, page.data, item)
        self.assertIn(b'href="https://www.fao.org/4/t0234e/t0234e06.htm"', page.data)
        self.assertIn(b'id="soilSensorConnect"', page.data)
        # The irrigation-water monitor must be part of the same pH page,
        # and not a second account or unrestricted endpoint.
        self.assertLess(page.data.index(b'id="soil" class="page soil-ph-page"'), page.data.index(b'id="waterPhMode"'))
        self.assertLess(page.data.index(b'id="waterPhMode"'), page.data.index(b'id="feedback"'))

    def test_water_ph_monitor_frontend_and_bilingual_guidance(self):
        script = self.client.get("/static/water-ph.js")
        self.assertEqual(script.status_code, 200)
        code = script.get_data(as_text=True)
        for token in (
            "6.5", "8.4", "Number.isFinite(value)",
            "value < 0 || value > 14", "navigator.serial.requestPort()",
            "baudRate:115200", "packet.calibrated !== true",
            "packet.sample_type", "MAX_AGE_MS", "MAX_SAMPLES",
            "sampleHistory", "waterPhForm", "waterPhIndicator",
            "soilPhMode", "waterPhMode",
            "leafcare:languagechange",
            "waterUsbConnect", "waterUsbDisconnect", "waterUsbUse",
            "renderSamples()", "form.requestSubmit()", "noSamples",
        ):
            self.assertIn(token, code, token)
        self.assertIn("सिंचाई", code)
        self.assertIn("सिंचन", code)
        self.assertIn("EC", code)
        self.assertIn("SAR", code)
        self.assertIn("Do not add acids", code)
        self.assertNotIn("fetch(", code)
        self.assertNotIn("localStorage", code)
        self.assertNotIn("sessionStorage", code)

    def test_water_ph_page_requires_authentication(self):
        anonymous = self.client.get("/dashboard")
        self.assertEqual(anonymous.status_code, 302)
        self.assertIn("/login", anonymous.headers["Location"])
        self.assertEqual(self.client.get("/static/water-ph.js").status_code, 200)

    def test_sidebar_navigation_has_consistent_icon_and_label_structure(self):
        self.register()
        page = self.client.get("/dashboard")
        self.assertEqual(page.status_code, 200)
        sidebar = page.get_data(as_text=True).split('<aside class="sidebar">', 1)[1].split("</aside>", 1)[0]
        self.assertEqual(sidebar.count('class="nav-icon"'), 9)
        self.assertEqual(sidebar.count('class="nav-text"'), 9)
        self.assertIn('class="nav-text" data-weather-text="title"', sidebar)
        self.assertIn('class="nav-text" data-soil-text="title"', sidebar)
        self.assertIn('class="nav-text">Robot Control Centre</span>', sidebar)
        self.assertIn(b'style.css', page.data)
        css = self.client.get("/static/style.css").get_data(as_text=True)
        self.assertIn(".sidebar button.nav > .nav-text", css)
        self.assertIn("flex: 0 0 auto;", css)

    def test_assistant_known_question_fallback_and_unknown_question_error(self):
        self.register()
        with patch.dict("os.environ", {"GROQ_API_KEY": ""}):
            for language, question in (("en", "What is soil pH?"),
                                       ("hi", "मिट्टी का pH क्या है?"),
                                       ("mr", "मातीचा pH म्हणजे काय?")):
                response = self.client.post("/api/assistant", json={"question": question, "language": language})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json["source"], "built_in")
                self.assertIn("7", response.json["reply"])
            unknown = self.client.post("/api/assistant", json={"question": "What is the current market price of cotton?"})
            self.assertEqual(unknown.status_code, 503)
            followup = self.client.post("/api/assistant", json={"question": "What is soil pH?",
                "history": [{"role": "user", "content": "Tell me about my field"}]})
            self.assertEqual(followup.status_code, 503)

    def test_assistant_quick_answers_avoid_provider_and_keep_language(self):
        self.register()
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-only-key"}), patch("app.urllib.request.urlopen") as remote:
            for language, question, expected in (
                ("en", "What is water pH?", "soil pH"),
                ("hi", "मिट्टी की नमी क्या है?", "जड़ों"),
                ("mr", "मातीतील ओलावा म्हणजे काय?", "मुळां"),
                ("en", "When to water plants?", "roots"),
            ):
                response = self.client.post("/api/assistant", json={"question": question, "language": language})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json["source"], "built_in")
                self.assertIn(expected, response.json["reply"])
            remote.assert_not_called()

    def test_crop_choice_is_conversational_and_localized(self):
        from assistant_guidance import fallback_answer, plain_language_prompt
        self.assertIn("not a textbook", plain_language_prompt("English"))
        self.assertIn("market demand", plain_language_prompt("English"))
        for language, question, expected in (
            ("en", "Which crop should I grow?", "Where are you farming?"),
            ("hi", "कौन सी फसल उगाऊँ?", "आप किस इलाके"),
            ("mr", "कोणते पीक घ्यावे?", "तुम्ही कोणत्या भागात"),
        ):
            reply = fallback_answer(question, language)
            self.assertIn(expected, reply)
            self.assertIsNone(fallback_answer(question, language, [{"role": "user", "content": "my field"}]))

    def test_neural_voice_requires_consent_and_returns_private_audio(self):
        self.register()
        with patch("assistant_speech.configured_engine", return_value="groq"), patch("assistant_speech.synthesize", return_value=(b"fake-wav", "audio/wav")) as synth:
            response = self.client.post("/api/assistant/speech", json={"text":"Hello", "language":"en"})
            self.assertEqual(response.status_code, 400)
            synth.assert_not_called()
            response = self.client.post("/api/assistant/speech", json={"text":"Hello", "language":"en", "consent":True})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data, b"fake-wav")
            self.assertEqual(response.headers["Cache-Control"], "private, no-store")
            synth.assert_called_once_with("Hello", "en", "groq")
            self.assertEqual(self.client.post("/api/assistant/speech", json={"text":"Hello","language":"en","consent":True}).status_code,429)

    def test_neural_voice_chunks_keep_words_and_fit_provider(self):
        from assistant_speech import chunks
        text = "Check the soil near the roots. " * 25
        pieces = chunks(text.strip())
        self.assertTrue(all(len(piece) <= 200 for piece in pieces))
        self.assertEqual(" ".join(pieces), text.strip())

    def test_assistant_plain_language_prompt_and_optional_context(self):
        from assistant_guidance import plain_language_prompt
        normal = plain_language_prompt("Marathi")
        self.assertIn("40–80 words", normal)
        self.assertIn("at most one", normal)
        self.assertIn("Never invent sensor readings", normal)
        self.assertIn("100–180 words", plain_language_prompt("English", True))
        self.register()
        with self.app.app_context():
            user = User.query.first()
            db.session.add(ScanHistory(user_id=user.id, plant_name="Tomato",
                disease_name="Inconclusive", health_status="Uncertain",
                treatment_advice="private scan marker"))
            db.session.commit()
        result = BytesIO(json.dumps({"choices": [{"message": {"content": "Check the soil before watering."}}]}).encode())
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-only-key"}), patch("app.urllib.request.urlopen") as remote:
            remote.return_value.__enter__.return_value = result
            response = self.client.post("/api/assistant", json={"question": "How should I water?"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["source"], "ai")
            sent = json.loads(remote.call_args.args[0].data)
            self.assertNotIn("private scan marker", sent["messages"][0]["content"])
            self.assertIn("everyday words", sent["messages"][0]["content"])
            result.seek(0)
            response = self.client.post("/api/assistant", json={"question": "Explain my scan", "include_scan": True})
            self.assertEqual(response.status_code, 200)
            sent = json.loads(remote.call_args.args[0].data)
            self.assertIn("private scan marker", sent["messages"][0]["content"])

    def test_soil_ph_checker_assets_and_navigation(self):
        script = self.client.get("/static/soil-ph.js")
        self.assertEqual(script.status_code, 200)
        source = script.get_data(as_text=True)
        self.assertIn("soilPhValue", source)
        self.assertIn("मातीचा pH तपासक", source)
        self.assertIn("मिट्टी pH जाँच", source)
        self.assertIn("Number.isFinite", source)
        self.register()
        dashboard = self.client.get("/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn(b'id="soilPhForm"', dashboard.data)
        self.assertIn(b'data-target="soil"', dashboard.data)
        self.assertIn(b'data-mobile-target="soil"', dashboard.data)
        self.assertIn(b"soil-ph.js", dashboard.data)

    def test_marathi_disease_display_assets_are_available(self):
        script = self.client.get("/static/disease-names.js")
        self.assertEqual(script.status_code, 200)
        content = script.get_data(as_text=True)
        self.assertIn("leafcareDiseaseName", content)
        self.assertIn("सेप्टोरिया", content)
        self.assertIn("निश्चित निष्कर्ष नाही", content)
        self.register()
        dashboard = self.client.get("/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn(b"disease-names.js", dashboard.data)
        self.assertLess(dashboard.data.index(b"disease-names.js"), dashboard.data.index(b"/static/app.js"))

    def test_pwa_install_and_mobile_navigation_present(self):
        login = self.client.get("/login")
        self.assertIn(b'manifest.webmanifest', login.data)
        self.assertIn(b'data-install-app', login.data)
        self.assertIn(b'pwa.js', login.data)
        self.register()
        dashboard = self.client.get("/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn(b'mobile-app-nav', dashboard.data)
        self.assertIn(b'data-mobile-target="weather"', dashboard.data)
        self.assertIn(b'data-mobile-target="scanner"', dashboard.data)
        self.assertIn(b'data-install-app', dashboard.data)

    def test_registration_hashes_password_and_rejects_duplicate_email(self):
        response = self.register()
        self.assertEqual(response.status_code, 200)
        with self.app.app_context():
            user = User.query.filter_by(email="asha@example.test").one()
            self.assertNotEqual(user.password_hash, "leafcare123")
            self.assertTrue(user.check_password("leafcare123"))

        self.client.post("/logout")
        duplicate = self.client.post(
            "/register",
            data={
                "full_name": "Another Farmer",
                "email": "ASHA@example.test",
                "password": "leafcare123",
                "confirm_password": "leafcare123",
            },
        )
        self.assertEqual(duplicate.status_code, 200)
        self.assertIn(b"already exists", duplicate.data)
        with self.app.app_context():
            self.assertEqual(User.query.count(), 1)

    def test_registration_validates_required_fields_and_confirmation(self):
        response = self.client.post("/register", data={
            "full_name": "A",
            "email": "not-an-email",
            "password": "short",
            "confirm_password": "different",
        })
        self.assertEqual(response.status_code, 200)
        with self.app.app_context():
            self.assertEqual(User.query.count(), 0)

    def test_public_landing_and_authenticated_home(self):
        landing = self.client.get("/")
        self.assertEqual(landing.status_code, 200)
        self.assertIn(b"LeafCare AI", landing.data)
        self.assertIn(b"botanical-studio.webp", landing.data)
        self.assertIn(b'id="lcOpenLeaf"', landing.data)
        self.assertIn(b'id="lcLeafDialog"', landing.data)
        self.assertIn(b'href="/register"', landing.data)
        self.assertIn(b'href="/login"', landing.data)
        self.assertIn(b"landing.js", landing.data)
        self.assertEqual(landing.headers.get("Cache-Control"), "private, no-store")
        self.assertEqual(self.client.get("/welcome").status_code, 200)
        asset = self.client.get("/static/botanical-studio.webp")
        self.assertEqual(asset.status_code, 200)
        self.assertEqual(asset.mimetype, "image/webp")
        self.register()
        signed_home = self.client.get("/")
        self.assertEqual(signed_home.status_code, 200)
        self.assertIn(b'href="/dashboard"', signed_home.data)
        welcome = self.client.get("/welcome")
        self.assertEqual(welcome.status_code, 200)
        self.assertIn(b'href="/dashboard"', welcome.data)
        self.assertEqual(welcome.headers.get("Cache-Control"), "private, no-store")

    def test_farmer_login_has_left_owner_tab(self):
        page = self.client.get("/login")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b'class="auth-access-row"', page.data)
        self.assertIn(b'class="auth-owner-login-tab"', page.data)
        self.assertIn(b'href="/owner/login"', page.data)
        self.assertIn(b"Owner Login", page.data)
        # Its position must precede the right-side language selector.
        self.assertLess(
            page.data.index(b'auth-owner-login-tab'),
            page.data.index(b'auth-language-menu'),
        )
        self.assertIn(b'/static/style.css?v=', page.data)
        owner_page = self.client.get("/owner/login")
        self.assertIn(owner_page.status_code, (200, 503))
        # Public account registration does not gain an owner role.
        signup = self.client.get("/register")
        self.assertNotIn(b'auth-owner-login-tab', signup.data)

    def test_login_success_failure_remember_and_logout(self):
        self.register()
        self.client.post("/logout")

        wrong_password = self.client.post("/login", data={
            "email": "asha@example.test",
            "password": "incorrect",
        })
        self.assertEqual(wrong_password.status_code, 200)
        self.assertIn(b"Email or password is incorrect", wrong_password.data)

        response = self.client.post("/login", data={
            "email": "ASHA@example.test",
            "password": "leafcare123",
            "remember": "y",
        })
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response.headers["Location"], "/dashboard")
        dashboard = self.client.get("/dashboard")
        self.assertIn(b"Good day, Asha Farmer", re.sub(rb"<[^>]+>", b"", dashboard.data))

        logout = self.client.post("/logout")
        self.assertEqual(logout.status_code, 302)
        self.assertEqual(self.client.get("/dashboard").status_code, 302)
        self.assertEqual(self.client.get("/logout").status_code, 405)

    def test_private_routes_require_authentication(self):
        dashboard = self.client.get("/dashboard")
        self.assertEqual(dashboard.status_code, 302)
        self.assertIn("/login", dashboard.headers["Location"])
        self.assertEqual(self.client.post("/api/analyze").status_code, 401)
        self.assertEqual(self.client.delete("/api/history").status_code, 401)

    def test_scan_history_is_private_and_delete_only_affects_current_user(self):
        with self.app.app_context():
            first = self.create_user("Asha Farmer", "asha@example.test")
            second = self.create_user("Bala Farmer", "bala@example.test")
            db.session.add_all([
                ScanHistory(
                    user_id=first.id,
                    plant_name="Tomato",
                    disease_name="Tomato___Leaf_Mold_Asha",
                    health_status="Needs attention",
                    treatment_advice="Keep foliage dry.",
                ),
                ScanHistory(
                    user_id=second.id,
                    plant_name="Potato",
                    disease_name="Potato___Blight_Bala",
                    health_status="Needs attention",
                    treatment_advice="Check nearby plants.",
                ),
            ])
            db.session.commit()

        self.client.post("/login", data={"email": "asha@example.test", "password": "leafcare123"})
        response = self.client.get("/dashboard")
        match = re.search(rb'<script id="initialScans" type="application/json">(.*?)</script>', response.data)
        self.assertIsNotNone(match)
        scans = json.loads(match.group(1))
        self.assertEqual([scan["disease"] for scan in scans], ["Tomato___Leaf_Mold_Asha"])
        deleted = self.client.delete("/api/history")
        self.assertEqual(deleted.status_code, 200)

        with self.app.app_context():
            self.assertEqual(ScanHistory.query.filter_by(user_id=1).count(), 0)
            self.assertEqual(ScanHistory.query.filter_by(user_id=2).count(), 1)

    def test_valid_ai_result_is_saved_for_logged_in_user(self):
        self.register()

        class FakeModel:
            def predict(self, _image, api_name=None):
                self_api = api_name
                assert self_api == "/predict"
                return (
                    "Tomato___Leaf_Mold",
                    "True",
                    "Leaf mold",
                    "not displayed",
                    {"confidences": [
                        {"label": "Tomato___Leaf_Mold", "confidence": 0.8},
                        {"label": "Tomato___Early_Blight", "confidence": 0.2},
                    ]},
                )

        image_bytes = BytesIO()
        Image.new("RGB", (120, 120), "green").save(image_bytes, format="PNG")
        with patch("app.get_model_client", return_value=FakeModel()):
            response = self.client.post(
                "/api/analyze",
                data={
                    "image": (BytesIO(image_bytes.getvalue()), "leaf.png", "image/png"),
                    "crop": "Tomato",
                },
                content_type="multipart/form-data",
            )

        payload = response.get_json()
        self.assertEqual(response.status_code, 200, payload)
        self.assertEqual(set(payload["advice_i18n"]), {"en","hi","mr"})
        self.assertEqual(payload["disease"], "Tomato___Leaf_Mold")
        self.assertEqual(payload["health_status"], "Needs attention")
        self.assertEqual(payload["top_predictions"], [{"label": "Tomato___Early_Blight"}])
        self.assertNotIn("confidence", payload)
        self.assertNotIn("note", payload)
        with self.app.app_context():
            scan = ScanHistory.query.one()
            self.assertEqual(scan.user_id, 1)
            self.assertEqual(scan.plant_name, "Tomato")
            self.assertEqual(scan.disease_name, "Tomato___Leaf_Mold")
            self.assertTrue(scan.treatment_advice)

    def test_uncertain_scan_does_not_expose_conflicting_disease(self):
        self.register()
        image = BytesIO()
        Image.new("RGB", (120, 120), "green").save(image, format="PNG")
        with patch("app.get_model_client") as remote:
            remote.return_value.predict.return_value = (
                "Tomato___Leaf_Mold", True, "Leaf mold", 0.2,
                {"Tomato___Leaf_Mold": 0.2},
            )
            response = self.client.post("/api/analyze", data={
                "image": (BytesIO(image.getvalue()), "leaf.png", "image/png"), "crop": "Tomato",
            }, content_type="multipart/form-data")
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["disease"], "Inconclusive")
        self.assertEqual(payload["health_status"], "Uncertain")
        self.assertEqual(payload["sickness"], "")
        self.assertEqual(payload["is_sick"], "")
        self.assertEqual(payload["top_predictions"], [])

    def test_history_batches_and_totals(self):
        self.register()
        with self.app.app_context():
            for i in range(31):
                db.session.add(ScanHistory(user_id=1, plant_name="Tomato", disease_name=str(i),
                                           health_status="Healthy", treatment_advice="Sample"))
            db.session.commit()
        html = self.client.get("/dashboard").data
        summary = json.loads(re.search(rb'<script id="scanSummary" type="application/json">(.*?)</script>', html).group(1))
        self.assertEqual(summary, {"total":31, "healthy":31, "crops":["Tomato"]})
        first = self.client.get("/api/history").get_json()
        last = self.client.get("/api/history?offset=25").get_json()
        self.assertTrue(first["more"])
        self.assertFalse(last["more"])
        self.assertEqual(len(first["scans"]),25)
        self.assertEqual(len({row["id"] for row in first["scans"]+last["scans"]}),31)

    def test_busy_scanner_returns_retry_hint_without_saving(self):
        self.register()
        image = BytesIO()
        Image.new("RGB", (120, 120), "green").save(image, format="PNG")
        with patch("app._prediction_lock") as lock, patch("app.get_model_client") as remote:
            lock.acquire.return_value = False
            response = self.client.post("/api/analyze", data={
                "image": (BytesIO(image.getvalue()), "leaf.png", "image/png"), "crop": "Tomato",
            }, content_type="multipart/form-data")
            lock.acquire.assert_called_once_with(timeout=2)
            lock.release.assert_not_called()
            remote.assert_not_called()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers["Retry-After"], "5")
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 0)

    def test_automatic_crop_identification_and_scan(self):
        self.register()
        from app import identify_crop_from_prediction
        self.assertEqual(identify_crop_from_prediction("Tomato___Leaf_Mold", {"Tomato___Leaf_Mold": .85, "Potato___Early_Blight": .10}), "Tomato")
        self.assertIsNone(identify_crop_from_prediction("Tomato___Leaf_Mold", {"Tomato___Leaf_Mold": .65, "Potato___Early_Blight": .60}))
        self.assertEqual(identify_crop_from_prediction("Aloe - Leaf Spot", {"Aloe - Leaf Spot": .95}), "Aloe")
        self.assertIsNone(identify_crop_from_prediction("Tomato___Leaf_Mold", {}))
        def image_data():
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"), "crop": "Auto"}
        with patch("app.get_model_client") as remote:
            remote.return_value.predict.return_value = ("Tomato___Leaf_Mold", True, "Leaf mold", .85, {"Tomato___Leaf_Mold": .85, "Potato___Early_Blight": .10})
            response = self.client.post("/api/analyze", data=image_data(), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200, response.get_json())
            self.assertEqual(response.get_json()["crop"], "Tomato")
            self.assertEqual(response.get_json()["crop_identification"], "automatic")
            remote.return_value.predict.return_value = ("Aloe - Leaf Spot", True, "Leaf spot", .25, {"Aloe - Leaf Spot": .25})
            response = self.client.post("/api/analyze", data=image_data(), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.get_json()["identification_pending"])
            self.assertIsNone(response.get_json()["scan"])
            self.assertEqual(response.get_json()["health_status"], "Uncertain")
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 1)
            self.assertEqual(ScanHistory.query.one().plant_name, "Tomato")

    def test_second_plant_model_suggests_crop_without_saving_diagnosis(self):
        self.register()
        def form(allow=True):
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"),
                    "crop": "Auto", "vision_fallback": "true" if allow else "false"}
        with patch("app.get_model_client") as remote, patch("plant_identification.vision_review", return_value={"photo_state":"clear","candidates":["Mango"],"symptoms":["spots"]}) as vision:
            remote.return_value.predict.return_value = ("Aloe - Leaf Spot", True, "Leaf spot", .2, {"Aloe - Leaf Spot": .2})
            result = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(result.status_code, 200)
            payload = result.get_json()
            self.assertEqual(payload["crop_candidates"], ["Mango"])
            self.assertEqual(payload["candidate_source"], "vision")
            self.assertEqual(payload["visual_symptoms"], ["spots"])
            remote.return_value.predict.assert_not_called()
            self.assertIsNone(payload["scan"])
            vision.assert_called_once()
            vision.reset_mock()
            self.client.post("/api/analyze", data=form(False), content_type="multipart/form-data")
            vision.assert_not_called()
            remote.side_effect = RuntimeError("hosted model offline")
            result = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.get_json()["crop_candidates"], ["Mango"])
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 0)

    def test_vision_crosscheck_rejects_confident_wrong_crop_and_nonplant(self):
        self.register()
        def form():
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"),
                    "crop": "Auto", "vision_fallback": "true"}
        with patch("app.get_model_client") as remote, patch("plant_identification.vision_review") as vision:
            remote.return_value.predict.return_value = ("Tomato___Leaf_Mold", True, "Leaf mold", .95, {"Tomato___Leaf_Mold": .95})
            vision.return_value = {"photo_state":"clear","candidates":["Potato"],"symptoms":["spots"]}
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.get_json()["review_reason"], "model_disagreement")
            self.assertIsNone(response.get_json()["scan"])
            vision.return_value = {"photo_state":"nonplant","candidates":[],"symptoms":[]}
            remote.reset_mock()
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.get_json()["photo_state"], "nonplant")
            remote.assert_not_called()
            vision.return_value = {"photo_state":"clear","candidates":["Tomato"],"symptoms":["spots"]}
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.get_json()["cross_checked"])
            self.assertEqual(response.get_json()["crop"], "Tomato")
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 1)

    def test_published_model_crop_coverage_and_healthy_only_classes(self):
        from crop_catalog import LEGACY_MODEL_CROPS, model_crop_from_label
        from app import identify_crop_from_prediction
        self.assertEqual(len(LEGACY_MODEL_CROPS), 19)
        self.assertNotIn("Rice", LEGACY_MODEL_CROPS)
        self.assertNotIn("Chilli", LEGACY_MODEL_CROPS)
        for crop, label in [("Maize", "Corn (Maize) - Common Rust"),
                            ("Grapes", "grape_black_rot"),
                            ("Apple", "Apple - Scab"),
                            ("Bell Pepper", "pepper_bell_bacterial_spot"),
                            ("Orange", "Orange - Huanglongbing (Citrus Greening)"),
                            ("Money Plant", "money_plant_healthy"),
                            ("Aloe", "Aloe - Leaf Spot")]:
            self.assertEqual(model_crop_from_label(label), crop)
            self.assertEqual(identify_crop_from_prediction(label, {label: .9}), crop)
        self.assertFalse(legacy_model_label_matches("Citrus", "Orange - Healthy"))
        self.register()
        def form():
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"), "crop": "Auto"}
        with patch("app.get_model_client") as remote:
            label = "Maize - Common Rust"
            remote.return_value.predict.return_value = (label, True, "Common Rust", .9, {label: .9})
            result = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.get_json()["crop"], "Maize")
            self.assertEqual(result.get_json()["health_status"], "Needs attention")
            label = "Soybean - Healthy"
            remote.return_value.predict.return_value = (label, False, "", .9, {label: .9})
            result = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(result.get_json()["crop"], "Soybean")
            self.assertEqual(result.get_json()["health_status"], "Uncertain")

    def test_vision_permission_failure_does_not_silently_save_legacy_diagnosis(self):
        from plant_identification import VisionUnavailable, vision_error_reason
        self.assertEqual(vision_error_reason(403, "model_permission_blocked_org"), "vision_org_blocked")
        self.assertEqual(vision_error_reason(403, "model_permission_blocked_project"), "vision_project_blocked")
        self.assertEqual(vision_error_reason(403, "model_terms_required"), "vision_terms_required")
        self.assertEqual(vision_error_reason(403, None), "vision_permission_denied")
        self.register()
        def form(crop, enabled):
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"),
                    "crop": crop, "vision_fallback": "true" if enabled else "false"}
        with patch("app.get_model_client") as remote, patch("plant_identification.vision_review", side_effect=VisionUnavailable("vision_project_blocked")):
            remote.return_value.predict.return_value = ("Tomato___Leaf_Mold", True, "Leaf mold", .95, {"Tomato___Leaf_Mold": .95})
            for crop in ("Auto", "Tomato", "Mango"):
                response = self.client.post("/api/analyze", data=form(crop, True), content_type="multipart/form-data")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.get_json()["review_reason"], "vision_project_blocked")
                self.assertIsNone(response.get_json()["scan"])
            response = self.client.post("/api/analyze", data=form("Tomato", False), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200)
            self.assertFalse(response.get_json()["cross_checked"])
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 1)

    def test_private_responses_are_not_cacheable(self):
        self.register()
        for path in ("/dashboard", "/api/crops"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Cache-Control"], "private, no-store")
            self.assertEqual(response.headers["X-Frame-Options"], "DENY")
            self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertNotEqual(self.client.get("/static/style.css").headers.get("Cache-Control"), "private, no-store")

    def test_crosschecked_health_requires_visible_evidence_and_preserves_manual_review(self):
        self.register()
        def form():
            image = BytesIO()
            Image.new("RGB", (120, 120), "green").save(image, format="PNG")
            return {"image": (BytesIO(image.getvalue()), "plant.png", "image/png"),
                    "crop": "Tomato", "vision_fallback": "true"}
        with patch("app.get_model_client") as remote, patch("plant_identification.vision_review") as vision:
            label = "Tomato - Healthy"
            remote.return_value.predict.return_value = (label, False, "", .95, {label: .95})
            vision.return_value = {"photo_state":"clear","candidates":["Tomato"],"symptoms":[]}
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json()["review_reason"], "symptom_disagreement")
            self.assertIsNone(response.get_json()["scan"])
            vision.return_value = {"photo_state":"clear","candidates":["Tomato"],"symptoms":["no_obvious_symptoms"]}
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.get_json()["health_status"], "Healthy")
            remote.side_effect = RuntimeError("offline")
            response = self.client.post("/api/analyze", data=form(), content_type="multipart/form-data")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json()["review_reason"], "classifier_unavailable")
            self.assertIsNone(response.get_json()["scan"])
        with self.app.app_context():
            self.assertEqual(ScanHistory.query.count(), 1)

    def test_vision_review_schema_rejects_invented_codes_and_bad_photo_guesses(self):
        from plant_identification import normalize_review
        self.assertIsNone(normalize_review({"photo_state":"invalid"}))
        self.assertEqual(normalize_review({"photo_state":"nonplant","candidates":["Tomato"],"symptoms":["spots"]}),
                         {"photo_state":"nonplant","candidates":[],"symptoms":[]})
        self.assertEqual(normalize_review({"photo_state":"clear","candidates":["Tomato","fake"],"symptoms":["spots","fake","no_obvious_symptoms","spots"]}),
                         {"photo_state":"clear","candidates":["Tomato"],"symptoms":["spots"]})

    def test_plant_candidate_parser_rejects_unknown_and_duplicate_codes(self):
        from plant_identification import normalize_candidates, legacy_candidates
        self.assertEqual(normalize_candidates(["Mango", "Mango", "not a crop", "Tomato", "Rice", "Potato"]), ["Mango", "Tomato", "Rice"])
        self.assertEqual(legacy_candidates("Apple___Leaf_Spot", {"Apple___Leaf_Spot": .4, "Tomato___Leaf_Mold": .3}), ["Apple", "Tomato"])
        self.assertEqual(legacy_candidates("Aloe - Leaf Spot", {}), ["Aloe"])

    def test_plant_scan_labels_and_localizations(self):
        self.register()
        page = self.client.get("/dashboard")
        self.assertEqual(page.status_code, 200)
        for text in (b"Plant Scan", b"Upload plant image", b"Analyze plant",
                     b"Waiting for your plant image", b"Analyzing your plant",
                     b"plant-scan-1", b"identify the plant automatically"):
            self.assertIn(text, page.data)
        for old in (b"Leaf disease scanner", b"Scan a leaf", b"Analyze leaf", b"Upload leaf image"):
            self.assertNotIn(old, page.data)
        root = Path(__file__).resolve().parents[1]
        translations = (root / "static" / "language.js").read_text(encoding="utf-8")
        self.assertIn('"Plant Scan":"पौधे की जाँच"', translations)
        self.assertIn('"Plant Scan":"पीक तपासणी"', translations)
        app_js = (root / "static" / "app.js").read_text(encoding="utf-8")
        self.assertIn("Analyze plant <span>", app_js)
        self.assertNotIn("Analyze leaf", app_js)

    def test_theme_controls_on_auth_and_dashboard(self):
        login = self.client.get("/login")
        self.assertIn(b'id="authThemeToggle"', login.data)
        self.assertIn(b'leafcare-theme', login.data)
        self.assertIn(b'prefers-color-scheme', login.data)
        self.assertIn(b'style.css?v=language-ui-20261216', login.data)
        register = self.client.get("/register")
        self.assertIn(b'id="authThemeToggle"', register.data)
        self.register()
        dashboard = self.client.get("/dashboard")
        self.assertIn(b'id="themeToggle"', dashboard.data)
        self.assertIn(b'prefers-color-scheme', dashboard.data)
        self.assertIn(b'style.css?v=language-ui-20261216', dashboard.data)

    def test_theme_stylesheet_has_both_palettes(self):
        css = (Path(__file__).resolve().parents[1] / "static" / "style.css").read_text(encoding="utf-8")
        self.assertIn('--lc-bg:#f1f7f5', css)
        self.assertIn('--lc-bg:#071923', css)
        self.assertIn('color-scheme:light', css)
        self.assertIn('color-scheme:dark', css)

    def test_database_persists_between_app_instances(self):
        self.register()
        with self.app.app_context():
            user = User.query.filter_by(email="asha@example.test").one()
            db.session.add(ScanHistory(
                user_id=user.id,
                plant_name="Potato",
                disease_name="Potato___Early_Blight",
                health_status="Needs attention",
                treatment_advice="Check plant stems.",
            ))
            db.session.commit()
            database_uri = self.app.config["SQLALCHEMY_DATABASE_URI"]

        other_app = create_app({
            "TESTING": True,
            "SECRET_KEY": "test-key-not-for-deployment",
            "SQLALCHEMY_DATABASE_URI": database_uri,
            "WTF_CSRF_ENABLED": False,
        })
        with other_app.app_context():
            self.assertEqual(User.query.count(), 1)
            self.assertEqual(ScanHistory.query.count(), 1)
            db.session.remove()
            db.engine.dispose()

    def test_csrf_rejects_unverified_auth_form(self):
        csrf_app = create_app({
            "TESTING": True,
            "SECRET_KEY": "test-key-not-for-deployment",
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "WTF_CSRF_ENABLED": True,
        })
        response = csrf_app.test_client().post("/register", data={
            "full_name": "Asha Farmer",
            "email": "asha@example.test",
            "password": "leafcare123",
            "confirm_password": "leafcare123",
        })
        self.assertEqual(response.status_code, 400)
        with csrf_app.app_context():
            db.session.remove()
            db.engine.dispose()


if __name__ == "__main__":
    unittest.main()

