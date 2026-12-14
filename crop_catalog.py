"""Reviewed crop metadata and conservative India-specific field context.

This catalog is NOT training data, and common issues are not diagnoses.
"""
import json
import logging
import re
from functools import lru_cache
from pathlib import Path

from sqlalchemy.exc import IntegrityError

CATALOG_PATH = Path(__file__).resolve().parent / "data" / "indian_crop_catalog.json"
LOGGER = logging.getLogger(__name__)
SEASONS = frozenset({"Unspecified", "Kharif", "Rabi", "Zaid"})
FIELD_CONDITIONS = frozenset({
    "Unspecified", "Normal", "Rainy or humid", "Hot or dry", "Waterlogged",
})


@lru_cache(maxsize=1)
def load_indian_crops():
    """Load a fixed, versioned list of crop reference profiles."""
    with CATALOG_PATH.open(encoding="utf-8") as stream:
        records = json.load(stream)["crops"]
    codes = [item["code"] for item in records]
    if len(codes) != len(set(codes)) or "Other" not in codes:
        raise ValueError("Crop catalog contains duplicates or has no Other option.")
    return tuple(records)


CROP_DEFINITIONS = load_indian_crops()
CROP_CODES = frozenset(item["code"] for item in CROP_DEFINITIONS)
LEGACY_MODEL_CROPS = frozenset(
    item["code"] for item in CROP_DEFINITIONS
    if item["legacy_model_eligible"]
)


def seed_crop_profiles(session):
    """Idempotently populate the actual SQL database with crop metadata."""
    from models import CropProfile

    # Read existing profiles in one query rather than 47 get-by-primary-key
    # round trips for every Gunicorn worker. This also avoids repeatedly
    # preparing the same SQL over a transaction-mode pooler.
    existing = {item.code: item for item in session.query(CropProfile).all()}
    changed = False
    for item in CROP_DEFINITIONS:
        profile = existing.get(item["code"])
        if profile is None:
            profile = CropProfile(code=item["code"])
            session.add(profile)
            changed = True
        fields = {
            "name_en": item["name_en"],
            "name_hi": item["name_hi"],
            "name_mr": item["name_mr"],
            "category": item["category"],
            "seasons": ",".join(item["seasons"]),
            "common_issues": ";".join(item["common_issues"]),
            "legacy_model_eligible": bool(item["legacy_model_eligible"]),
        }
        for key, value in fields.items():
            if getattr(profile, key, None) != value:
                setattr(profile, key, value)
                changed = True
    if not changed:
        # Close the read-only transaction and release its database connection.
        session.rollback()
        return
    try:
        session.commit()
    except IntegrityError:
        # Concurrent workers may seed the same new database simultaneously.
        session.rollback()
        LOGGER.info("Crop catalog seed raced another worker; using existing rows.")


# Published Plantulus class prefixes (54 classes across 19 plant types).
# Bell pepper is not hot chilli; orange is not every citrus species.
MODEL_CROP_PREFIXES = {
    "Tomato": [
        "tomato"
    ],
    "Potato": [
        "potato"
    ],
    "Apple": [
        "apple"
    ],
    "Maize": [
        "corn maize",
        "corn",
        "maize"
    ],
    "Grapes": [
        "grape",
        "grapes"
    ],
    "Soybean": [
        "soybean"
    ],
    "Aloe": [
        "aloe vera",
        "aloe"
    ],
    "Blueberry": [
        "blueberry"
    ],
    "Cactus": [
        "cactus"
    ],
    "Cherry": [
        "cherry"
    ],
    "Money Plant": [
        "money plant"
    ],
    "Orange": [
        "orange"
    ],
    "Peach": [
        "peach"
    ],
    "Bell Pepper": [
        "bell pepper",
        "pepper bell",
        "pepper"
    ],
    "Raspberry": [
        "raspberry"
    ],
    "Snake Plant": [
        "snake plant"
    ],
    "Spider Plant": [
        "spider plant"
    ],
    "Squash": [
        "squash"
    ],
    "Strawberry": [
        "strawberry"
    ]
}
HEALTHY_ONLY_MODEL_CROPS = frozenset({"Blueberry", "Raspberry", "Soybean"})

if frozenset(MODEL_CROP_PREFIXES) != LEGACY_MODEL_CROPS:
    raise ValueError("Crop catalog model coverage and published label mapping disagree.")


def model_crop_from_label(predicted_class):
    normalized = re.sub(r"[^a-z]+", " ", str(predicted_class or "").lower()).strip()
    prefixes = sorted(
        ((prefix, crop) for crop, names in MODEL_CROP_PREFIXES.items() for prefix in names),
        key=lambda row: len(row[0]), reverse=True,
    )
    for prefix, crop in prefixes:
        if normalized.startswith(prefix + " "):
            return crop
    return None


def legacy_model_label_matches(crop, predicted_class):
    return crop in LEGACY_MODEL_CROPS and model_crop_from_label(predicted_class) == crop


CONTEXT_TEXT = {
    "en": {
        "season": {
            "Kharif": "Kharif field note: monsoon rainfall may increase prolonged leaf wetness; inspect drainage and scout after wet spells.",
            "Rabi": "Rabi field note: watch for crop stress during cool nights and changing morning humidity; follow your district's crop calendar.",
            "Zaid": "Zaid field note: monitor heat and irrigation stress and water according to actual soil moisture and crop needs.",
        },
        "condition": {
            "Rainy or humid": "Wet or humid conditions: avoid spreading infection through wet foliage, improve airflow where practical, and check field drainage.",
            "Hot or dry": "Hot or dry conditions: inspect soil moisture and irrigation uniformity; heat stress can resemble crop disease.",
            "Waterlogged": "Waterlogging: prioritize safe drainage and inspect roots and lower stems; confirm the cause before treatment.",
        },
        "unverified": "This crop is in the Indian crop reference database, but the current hosted leaf-image model has NOT been validated for it. A photo cannot confirm this disease. Consult your local KVK or State Agricultural University for diagnosis.",
        "footer": "These are general Indian field observations, not a confirmed diagnosis or fertilizer/pesticide recommendation. Practices depend on district, variety and crop stage.",
    },
    "hi": {
        "season": {
            "Kharif": "खरीफ सलाह: मानसूनी बारिश से पत्तियाँ अधिक समय तक गीली रह सकती हैं; जल निकासी जाँचें और बारिश के बाद पौधों का निरीक्षण करें।",
            "Rabi": "रबी सलाह: ठंडी रातों और सुबह की नमी में पौधों पर तनाव और लक्षण देखें; स्थानीय फसल कैलेंडर अपनाएँ।",
            "Zaid": "ज़ायद सलाह: गर्मी, सिंचाई और मिट्टी की नमी पर नज़र रखें; फसल की ज़रूरत के अनुसार पानी दें।",
        },
        "condition": {
            "Rainy or humid": "नम या बरसाती स्थिति: गीली पत्तियों से रोग फैलने का जोखिम घटाएँ, हवा का प्रवाह और जल निकासी जाँचें।",
            "Hot or dry": "गर्मी या सूखा: मिट्टी की नमी और सिंचाई जाँचें; गर्मी के लक्षण रोग जैसे दिख सकते हैं।",
            "Waterlogged": "जलभराव: सुरक्षित जल निकासी और जड़ों तथा तनों की जाँच प्राथमिकता से करें।",
        },
        "unverified": "यह फसल भारतीय फसल डेटाबेस में है, लेकिन वर्तमान फोटो AI मॉडल का इसके लिए सत्यापन नहीं हुआ है। फोटो से रोग की पुष्टि नहीं की जा सकती। स्थानीय कृषि विज्ञान केंद्र या कृषि विश्वविद्यालय से सलाह लें।",
        "footer": "ये भारत के लिए सामान्य खेत संबंधी सुझाव हैं; रोग का पक्का निदान या खाद/दवा की मात्रा नहीं। जिला, किस्म और फसल की अवस्था के अनुसार विशेषज्ञ सलाह लें।",
    },
    "mr": {
        "season": {
            "Kharif": "खरीप सूचना: पावसाळ्यात पाने दीर्घकाळ ओली राहू शकतात; पाण्याचा निचरा तपासा आणि पावसानंतर पिकाचे निरीक्षण करा.",
            "Rabi": "रब्बी सूचना: थंड रात्री व सकाळच्या आर्द्रतेदरम्यान पिकावरील ताण आणि लक्षणे पाहा; स्थानिक पीक दिनदर्शिका वापरा.",
            "Zaid": "उन्हाळी हंगामाची सूचना: उष्णता, सिंचन आणि मातीतील ओलावा तपासा; पिकाच्या गरजेनुसार पाणी द्या.",
        },
        "condition": {
            "Rainy or humid": "दमट किंवा पावसाळी हवामान: ओली पाने हाताळणे टाळा, शक्य तिथे हवा खेळती ठेवा आणि निचरा तपासा.",
            "Hot or dry": "उष्ण किंवा कोरडे हवामान: मातीतील ओलावा आणि सिंचन तपासा; उष्णतेचा ताण रोगासारखा दिसू शकतो.",
            "Waterlogged": "पाणी साचले असल्यास: सुरक्षित निचरा करा आणि मुळे व खोडाचा खालचा भाग तपासा.",
        },
        "unverified": "हे पीक भारतीय पीक डेटाबेसमध्ये आहे, परंतु सध्याच्या फोटो AI मॉडेलची या पिकासाठी पडताळणी झालेली नाही. फक्त फोटोवरून रोग निश्चित सांगता येत नाही. स्थानिक कृषी विज्ञान केंद्र किंवा कृषी विद्यापीठाचा सल्ला घ्या.",
        "footer": "हा भारतीय शेतीसाठी सामान्य सल्ला आहे; रोगाचे निश्चित निदान किंवा खत/औषधाचे प्रमाण नाही. जिल्हा, वाण आणि पीक अवस्था महत्त्वाची आहेत.",
    },
}


def indian_field_guidance(crop, season="Unspecified", field_conditions="Unspecified",
                         language="en", model_unverified=False):
    """Fixed localization; never invent diagnostic certainty or chemical doses."""
    lang = language if language in CONTEXT_TEXT else "en"
    content = CONTEXT_TEXT[lang]
    parts = []
    if model_unverified:
        parts.append(content["unverified"])
    if season in SEASONS:
        note = content["season"].get(season)
        if note:
            parts.append(note)
    if field_conditions in FIELD_CONDITIONS:
        note = content["condition"].get(field_conditions)
        if note:
            parts.append(note)
    if parts:
        parts.append(content["footer"])
    return " ".join(parts)
