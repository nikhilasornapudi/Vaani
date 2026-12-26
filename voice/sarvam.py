"""Translation, speech and transcription through the Sarvam API.

The TTS model and speaker come from the environment (.env on your computer,
project settings on Vercel) and must never be written in code.
"""

import json
import logging
import os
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
WORDS = json.loads((ROOT / "data" / "words.json").read_text(encoding="utf-8"))
# Short words that translation gets wrong: it takes "No." for "number".
FIXED = json.loads((ROOT / "data" / "fixed.json").read_text(encoding="utf-8"))
SETTINGS = ("SARVAM_API_KEY", "TTS_MODEL", "TTS_SPEAKER")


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


@lru_cache(maxsize=1)
def _client(key):
    # Kept between calls, so each one reuses the open connection.
    return SarvamAI(api_subscription_key=key, timeout=25)


def _call(what, request):
    client = _client(_setting("SARVAM_API_KEY"))
    try:
        return request(client)
    except Exception as error:
        # API errors can name the model, so the details go to the logs only.
        log.error("%s failed: %s", what, error)
        raise VoiceError(f"{what} failed. Please try again.") from None


def translate(text, source, target):
    if source == target:
        return text
    if source == "en-IN" and target in FIXED.get(text, {}):
        return FIXED[text][target]
    return _call("Translation", lambda c: c.text.translate(
        input=text,
        source_language_code=source,
        target_language_code=target,
        model="mayura:v1",
        mode="formal",
    )).translated_text


SENTENCE_RULES = """You turn Indian Sign Language words into one short, natural English sentence.
The words are in the order they were signed, and ISL grammar differs from English.
Speak as the signer, in the first person where it fits.
Add only the small words that grammar needs. Never add facts, names, places, feelings or requests that were not signed.
Do not use verbs such as like, want, need or love unless they were signed. For example "I, tea, hot" becomes "My tea is hot."
If the words do not fit together, reply with just the words separated by commas.
Reply with the sentence only."""


def list_words(signs):
    text = ", ".join(WORDS[sign] for sign in signs)
    return text[0].upper() + text[1:] + ("" if text[-1] in "?." else ".")


def make_sentence(signs):
    """Turn sign ids into English. One sign is spoken as it is."""
    if len(signs) > 1:
        reply = _call("Making a sentence", lambda c: c.chat.completions(
            model="sarvam-105b-conversations",
            messages=[
                {"role": "system", "content": SENTENCE_RULES},
                {"role": "user", "content": ", ".join(WORDS[s] for s in signs)},
            ],
            temperature=0,
            max_tokens=80,
        ))
        sentence = " ".join((reply.choices[0].message.content or "").split()).strip('"')
        if 0 < len(sentence) <= 250:
            return sentence
    return list_words(signs)


@lru_cache(maxsize=2000)
def say(english, language):
    """Return a sentence in a language, with base64 WAV audio of it."""
    model, speaker = _setting("TTS_MODEL"), _setting("TTS_SPEAKER")
    text = translate(english, "en-IN", language)
    audio = _call("Speech", lambda c: c.text_to_speech.convert(
        text=text, language_code=language, model=model, speaker=speaker
    )).audios[0]
    return {"english": english, "text": text, "audio": audio}


def transcribe(audio, mime, language):
    kind = mime.split(";")[0] or "audio/webm"
    name = "reply." + kind.split("/")[-1]
    return _call("Transcription", lambda c: c.speech_to_text.transcribe(
        file=(name, audio, kind), model="saaras:v4", mode="transcribe", language_code=language
    )).transcript
