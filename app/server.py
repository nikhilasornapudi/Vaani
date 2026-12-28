"""Serves Vaani and makes the Sarvam calls, so the API key stays off the page.

    python -m app.server

On Vercel, api/index.py runs the /api routes and Vercel serves the files.
"""

import mimetypes
import os
import re
import time
from collections import defaultdict, deque
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, make_response, request, send_from_directory

from voice import sarvam

PAGE_FOLDERS = ("app", "capture", "classifier", "data", "media")
PER_MINUTE = 30
MAX_SIGNS = 6
MAX_TYPED = 200
PICTURES = ("image/jpeg", "image/png")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/manifest+json", ".webmanifest")

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
_recent = defaultdict(deque)


@app.errorhandler(sarvam.VoiceError)
def voice_problem(error):
    return jsonify(error=str(error)), 502


@app.errorhandler(413)
def too_large(_):
    return jsonify(error="That file is too large."), 413


@app.errorhandler(429)
def too_many(_):
    return jsonify(error="That's a lot at once. Wait a minute and try again."), 429


def replies_on():
    return os.environ.get("REPLIES", "on").strip().lower() != "off"


def check_language(code):
    if code not in sarvam.LANGUAGES:
        abort(404)


@app.get("/api/config")
def config():
    ready = not sarvam.missing_settings()
    return jsonify(speech=ready, replies=ready and replies_on())


def slow_down():
    """Limit the open-ended calls. A brake, not a wall: each server instance
    counts separately."""
    visitor = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0]
    times, now = _recent[visitor], time.monotonic()
    while times and now - times[0] > 60:
        times.popleft()
    if len(times) >= PER_MINUTE:
        abort(429)
    times.append(now)


def own_page_only():
    if urlsplit(request.headers.get("Origin", "")).netloc != request.host:
        abort(make_response(jsonify(error="Requests from other sites are not allowed."), 403))


def conversation():
    """The last few lines of the conversation, as sent by the page."""
    lines = (request.get_json(silent=True) or {}).get("conversation")
    if not isinstance(lines, list):
        abort(400)
    return [
        {"who": "signer" if line.get("who") == "signer" else "hearing person", "said": str(line.get("said", ""))[:300]}
        for line in lines[-6:] if isinstance(line, dict)
    ]


def cached(result):
    response = jsonify(result)
    response.headers["Cache-Control"] = "public, max-age=3600, s-maxage=2592000"
    return response


@app.get("/api/speak/<language>/phrase/<phrase>")
def speak_phrase(language, phrase):
    check_language(language)
    if phrase not in sarvam.PHRASES or request.query_string:
        abort(404)
    return cached(sarvam.say(sarvam.PHRASES[phrase], language))


@app.get("/api/speak/<language>/signs/<signs>")
def speak_signs(language, signs):
    """Speak signs given as ids joined with ~. Only known signs are accepted."""
    check_language(language)
    signs = signs.split("~")
    if len(signs) > MAX_SIGNS or any(s not in sarvam.WORDS for s in signs) or request.query_string:
        abort(404)
    if len(signs) > 1:
        slow_down()
    try:
        english = sarvam.make_sentence(signs)
    except sarvam.VoiceError:
        # Still speak the words, but don't cache this so the next try can do better.
        return jsonify(sarvam.say(sarvam.list_words(signs), language))
    return cached(sarvam.say(english, language))


@app.post("/api/type/<language>/<read>")
def speak_typed(language, read):
    """Speak what the signer typed in the language they read."""
    check_language(language)
    check_language(read)
    own_page_only()
    slow_down()
    typed = (request.get_json(silent=True) or {}).get("text")
    typed = " ".join(typed.split()) if isinstance(typed, str) else ""
    if not 0 < len(typed) <= MAX_TYPED:
        abort(400)
    return jsonify(sarvam.say_typed(typed, read, language))


@app.post("/api/reply/<language>/<read>")
def reply(language, read):
    """Write down speech in one language and translate it into another."""
    check_language(language)
    check_language(read)
    if not replies_on():
        return jsonify(error="Spoken replies are turned off."), 403
    own_page_only()
    slow_down()
    text = sarvam.transcribe(request.get_data(), request.mimetype, language).strip()
    translation = sarvam.translate(text, language, read) if text and language != read else ""
    return jsonify(text=text, translation=translation)


@app.post("/api/guess")
def guess():
    """Work out an unclear sign from what it looked like and the conversation."""
    own_page_only()
    slow_down()
    body = request.get_json(silent=True) or {}
    seen, signed = body.get("seen"), body.get("signed", [])
    if not isinstance(seen, dict) or not 2 <= len(seen) <= 5 or not isinstance(signed, list) or len(signed) > MAX_SIGNS:
        abort(400)
    if any(s not in sarvam.WORDS for s in [*seen, *map(str, signed)]):
        abort(400)
    if any(not isinstance(look, (int, float)) or not 0 <= look <= 1 for look in seen.values()):
        abort(400)
    return jsonify(words=sarvam.guess_sign(seen, conversation(), signed))


@app.post("/api/answers/<read>")
def answers(read):
    """Ready phrases that would answer the last thing said."""
    check_language(read)
    own_page_only()
    slow_down()
    lines = conversation()
    if not lines:
        abort(400)
    return jsonify(answers=sarvam.suggest_answers(lines, read))


@app.post("/api/paper")
def paper():
    """Start reading a photo of a paper."""
    own_page_only()
    slow_down()
    if request.mimetype not in PICTURES or not request.content_length:
        abort(400)
    return jsonify(job=sarvam.start_paper(request.get_data(), request.mimetype))


@app.post("/api/paper/<job>/<read>")
def paper_result(job, read):
    check_language(read)
    own_page_only()
    if not re.fullmatch(r"[\w-]{20,80}", job):
        abort(404)
    return jsonify(sarvam.read_paper(job, read) or {"reading": True})


# The routes below are for running on your own computer.


@app.get("/")
def home():
    return send_from_directory(sarvam.ROOT / "app", "index.html")


@app.get("/record")
def record():
    return send_from_directory(sarvam.ROOT / "app", "record.html")


@app.get("/demo")
def demo():
    return send_from_directory(sarvam.ROOT / "app", "demo.html")


@app.get("/sw.js")
def offline_worker():
    return send_from_directory(sarvam.ROOT / "app", "sw.js")


@app.get("/<folder>/<path:name>")
def files(folder, name):
    if folder not in PAGE_FOLDERS or name.endswith(".py"):
        abort(404)
    return send_from_directory(sarvam.ROOT / folder, name)


if __name__ == "__main__":
    if sarvam.missing_settings():
        print("For speech, set these in .env:", ", ".join(sarvam.missing_settings()))
    print("Open http://localhost:5050")
    app.run(host="127.0.0.1", port=5050, threaded=True)
