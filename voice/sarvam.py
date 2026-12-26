"""Translation, speech and transcription through the Sarvam API.

The TTS model and speaker come from the environment (.env on your computer,
project settings on Vercel) and must never be written in code.
"""

import json
import logging
import os
import threading
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sarvamai import SarvamAI

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
log = logging.getLogger(__name__)
_config = json.loads((ROOT / "data" / "phrases.json").read_text(encoding="utf-8"))
PHRASES = {p["id"]: p["text"] for p in _config["phrases"]}
LANGUAGES = _config["languages"]
SETTINGS = ("SARVAM_API_KEY", "TTS_MODEL", "TTS_SPEAKER")
_lock = threading.Lock()


class VoiceError(RuntimeError):
    """A problem that is safe to show on screen."""


def missing_settings():
    return [name for name in SETTINGS if not os.environ.get(name, "").strip()]


def _setting(name):
    value = os.environ.get(name, "").strip()
    if not value:
        log.error("%s is not set.", name)
        raise VoiceError("Speech is not set up on this site yet.")
    return value


def _call(what, request):
    client = SarvamAI(api_subscription_key=_setting("SARVAM_API_KEY"), timeout=25)
    try:
        return request(client)
    except Exception as error:
        # API errors can name the model, so the details go to the logs only.
        log.error("%s failed: %s", what, error)
        raise VoiceError(f"{what} failed. Please try again.") from None


@lru_cache(maxsize=None)
def _say(phrase, language):
    model, speaker = _setting("TTS_MODEL"), _setting("TTS_SPEAKER")
    text = PHRASES[phrase]
    if language != "en-IN":
        text = _call("Translation", lambda c: c.text.translate(
            input=text,
            source_language_code="en-IN",
            target_language_code=language,
            model="mayura:v1",
            mode="modern-colloquial",
        )).translated_text
    audio = _call("Speech", lambda c: c.text_to_speech.convert(
        text=text, language_code=language, model=model, speaker=speaker
    )).audios[0]
    return {"text": text, "audio": audio}


def say(phrase, language):
    """Return a phrase in a language, with base64 WAV audio of it."""
    with _lock:
        return _say(phrase, language)


def transcribe(audio, mime, language):
    kind = mime.split(";")[0] or "audio/webm"
    name = "reply." + kind.split("/")[-1]
    return _call("Transcription", lambda c: c.speech_to_text.transcribe(
        file=(name, audio, kind), model="saaras:v4", mode="transcribe", language_code=language
    )).transcript
