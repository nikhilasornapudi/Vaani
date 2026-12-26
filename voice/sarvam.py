"""Translation, speech and transcription through the Sarvam API.

The TTS model and speaker come from .env and must never be written in code.
Results are cached in artifacts/, so a repeated phrase plays without a request.
"""

import base64
import hashlib
import json
import logging
import os
import threading

from dotenv import load_dotenv
from sarvamai import SarvamAI

from data.phrases import ROOT

load_dotenv(ROOT / ".env")
log = logging.getLogger(__name__)
AUDIO = ROOT / "artifacts" / "audio"
TRANSLATIONS = ROOT / "artifacts" / "translations.json"
_lock = threading.Lock()


class VoiceError(RuntimeError):
    """A problem that is safe to show on screen."""


def _setting(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise VoiceError(f"Set {name} in .env, then restart Vaani.")
    return value


def missing_settings():
    names = ("SARVAM_API_KEY", "TTS_MODEL", "TTS_SPEAKER")
    return [n for n in names if not os.environ.get(n, "").strip()]


def _call(what, request):
    client = SarvamAI(api_subscription_key=_setting("SARVAM_API_KEY"), timeout=30)
    try:
        return request(client)
    except Exception as error:
        # API errors can name the model, so the details go to the terminal only.
        log.error("%s failed: %s", what, error)
        raise VoiceError(f"{what} failed. The terminal has the details.") from None


def translate(text, language):
    if language == "en-IN":
        return text
    with _lock:
        saved = json.loads(TRANSLATIONS.read_text("utf-8")) if TRANSLATIONS.exists() else {}
        key = f"{language}|{text}"
        if key not in saved:
            result = _call("Translation", lambda c: c.text.translate(
                input=text,
                source_language_code="en-IN",
                target_language_code=language,
                model="mayura:v1",
                mode="modern-colloquial",
            ))
            saved[key] = result.translated_text
            TRANSLATIONS.parent.mkdir(parents=True, exist_ok=True)
            TRANSLATIONS.write_text(json.dumps(saved, ensure_ascii=False, indent=2), "utf-8")
        return saved[key]


def speak(text, language):
    """Return the path of a WAV file that says text."""
    model, speaker = _setting("TTS_MODEL"), _setting("TTS_SPEAKER")
    name = hashlib.sha256("|".join((text, language, model, speaker)).encode()).hexdigest()
    path = AUDIO / f"{name[:32]}.wav"
    if not path.exists():
        result = _call("Speech", lambda c: c.text_to_speech.convert(
            text=text, language_code=language, model=model, speaker=speaker
        ))
        AUDIO.mkdir(parents=True, exist_ok=True)
        path.write_bytes(base64.b64decode(result.audios[0]))
    return path


def transcribe(audio, mime, language):
    kind = mime.split(";")[0] or "audio/webm"
    name = "reply." + kind.split("/")[-1]
    result = _call("Transcription", lambda c: c.speech_to_text.transcribe(
        file=(name, audio, kind), model="saaras:v4", mode="transcribe", language_code=language
    ))
    return result.transcript
