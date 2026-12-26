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

PAGE_FOLDERS = ("app", "capture", "classifier", "data")
REPLIES_PER_MINUTE = 6
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
_recent = defaultdict(deque)


@app.errorhandler(sarvam.VoiceError)
def voice_problem(error):
    return jsonify(error=str(error)), 502


def replies_on():
    return os.environ.get("REPLIES", "on").strip().lower() != "off"


def check_language(code):
    if code not in sarvam.LANGUAGES:
        abort(404)


@app.get("/api/config")
def config():
    ready = not sarvam.missing_settings()
    return jsonify(speech=ready, replies=ready and replies_on())


@app.get("/api/speak/<language>/<phrase>")
def speak(language, phrase):
    """Only fixed phrases, and cacheable, so visitors cannot run up the bill."""
    check_language(language)
    if phrase not in sarvam.PHRASES or request.query_string:
        abort(404)
    response = jsonify(sarvam.say(phrase, language))
    response.headers["Cache-Control"] = "public, max-age=3600, s-maxage=2592000"
    return response


@app.post("/api/reply/<language>")
def reply(language):
    check_language(language)
    if not replies_on():
        return jsonify(error="Spoken replies are turned off."), 403
    if urlsplit(request.headers.get("Origin", "")).netloc != request.host:
        return jsonify(error="Requests from other sites are not allowed."), 403
    # A brake, not a wall: each server instance counts separately.
    visitor = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0]
    times, now = _recent[visitor], time.monotonic()
    while times and now - times[0] > 60:
        times.popleft()
    if len(times) >= REPLIES_PER_MINUTE:
        return jsonify(error="Too many replies. Wait a minute and try again."), 429
    times.append(now)
    return jsonify(text=sarvam.transcribe(request.get_data(), request.mimetype, language))


# The routes below are for running on your own computer.


@app.get("/")
def home():
    return send_from_directory(sarvam.ROOT / "app", "index.html")


@app.get("/record")
def record():
    return send_from_directory(sarvam.ROOT / "app", "record.html")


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
