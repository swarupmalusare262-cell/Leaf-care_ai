"""Optional neural audio. Secrets remain on the server; no audio is saved."""
import io
import json
import os
import re
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor
from xml.sax.saxutils import escape

AZURE_VOICES = {"en": ("en-IN", "en-IN-NeerjaNeural"),
                "hi": ("hi-IN", "hi-IN-SwaraNeural"),
                "mr": ("mr-IN", "mr-IN-AarohiNeural")}
MAX_AUDIO = 8 * 1024 * 1024


def configured_engine(language):
    region = os.environ.get("AZURE_SPEECH_REGION", "").strip().lower()
    if os.environ.get("AZURE_SPEECH_KEY", "").strip() and re.fullmatch(r"[a-z][a-z0-9]{1,30}", region):
        return "azure"
    if language == "en" and os.environ.get("GROQ_API_KEY", "").strip():
        return "groq"
    return None


def chunks(text, limit=200):
    # Preserve every word; prefer a sentence boundary near the end.
    output = []
    while len(text) > limit:
        cut = text.rfind(" ", 0, limit + 1)
        for match in reversed(list(re.finditer(r"[.!?]\s", text[:limit+1]))):
            if match.end() >= limit // 2:
                cut = match.end()
                break
        if cut <= 0:
            cut = limit
        output.append(text[:cut].strip())
        text = text[cut:].strip()
    if text:
        output.append(text)
    return output


def request_audio(url, body, headers):
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=12) as response:
        audio = response.read(MAX_AUDIO + 1)
    if not audio or len(audio) > MAX_AUDIO:
        raise ValueError("Invalid audio size")
    return audio


def join_wav(parts):
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        expected = None
        for part in parts:
            with wave.open(io.BytesIO(part), "rb") as reader:
                fmt = (reader.getnchannels(), reader.getsampwidth(), reader.getframerate())
                if expected is None:
                    expected = fmt
                    writer.setnchannels(fmt[0])
                    writer.setsampwidth(fmt[1])
                    writer.setframerate(fmt[2])
                if fmt != expected:
                    raise ValueError("Mismatched audio format")
                writer.writeframes(reader.readframes(reader.getnframes()))
    audio = output.getvalue()
    if len(audio) > MAX_AUDIO:
        raise ValueError("Combined audio too large")
    return audio


def synthesize(text, language, engine):
    if engine == "azure":
        locale, voice = AZURE_VOICES[language]
        region = os.environ["AZURE_SPEECH_REGION"].strip().lower()
        clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
        ssml = (f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{locale}">'
                f'<voice name="{voice}"><prosody rate="-5%">{escape(clean)}</prosody></voice></speak>')
        audio = request_audio(
            f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
            ssml.encode("utf-8"),
            {"Ocp-Apim-Subscription-Key": os.environ["AZURE_SPEECH_KEY"].strip(),
             "Content-Type": "application/ssml+xml",
             "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
             "User-Agent": "LeafCareAI"})
        return audio, "audio/mpeg"
    if engine != "groq" or language != "en":
        raise ValueError("Unsupported speech engine")
    # Do not let arbitrary vocal directions from user/model text control the voice.
    text = re.sub(r"\[[^\]]{0,80}\]", "", text).strip()
    pieces = chunks(text)
    if not pieces or len(pieces) > 8:
        raise ValueError("Speech input too long")
    def fetch_piece(piece):
        return request_audio("https://api.groq.com/openai/v1/audio/speech",
            json.dumps({"model": "canopylabs/orpheus-v1-english", "voice": "hannah",
                        "input": piece, "response_format": "wav"}).encode(),
            {"Authorization": "Bearer " + os.environ["GROQ_API_KEY"].strip(),
             "Content-Type": "application/json", "User-Agent": "LeafCareAI/1.0"})
    with ThreadPoolExecutor(max_workers=2) as pool:
        parts = list(pool.map(fetch_piece, pieces))
    return join_wav(parts), "audio/wav"
