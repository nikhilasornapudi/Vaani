"""Serves Vaani and makes the Sarvam calls, so the API key stays off the page.

    python -m app.server

On Vercel, api/index.py runs the /api routes and Vercel serves the files.
"""

import mimetypes
import os
import time
from collections import defaultdict, deque
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, request, send_from_directory

from voice import sarvam

PAGE_FOLDERS = ("app", "capture", "classifier", "data", "media")
PER_MINUTE = 15
MAX_SIGNS = 6
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
_recent = defaultdict(deque)


@app.errorhandler(sarvam.VoiceError)
def voice_problem(error):
    return jsonify(error=str(error)), 502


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


@app.post("/api/reply/<language>/<read>")
def reply(language, read):
    """Write down speech in one language and translate it into another."""
    check_language(language)
    check_language(read)
    if not replies_on():
        return jsonify(error="Spoken replies are turned off."), 403
    if urlsplit(request.headers.get("Origin", "")).netloc != request.host:
        return jsonify(error="Requests from other sites are not allowed."), 403
    slow_down()
    text = sarvam.transcribe(request.get_data(), request.mimetype, language).strip()
    translation = sarvam.translate(text, language, read) if text and language != read else ""
    return jsonify(text=text, translation=translation)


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
