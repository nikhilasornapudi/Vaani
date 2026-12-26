"""The Vaani web app.

    python -m app.server

Runs on this computer only. Video stays in the browser; the server receives
hand and body points, and audio when someone records a spoken reply.
"""

import threading
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, jsonify, request, send_from_directory

from capture.setup_assets import ready
from classifier import predict as reader
from classifier.train import NotEnoughData, train
from data import store
from data.phrases import LANGUAGES, OTHER, PHRASES
from voice import sarvam

STATIC = Path(__file__).parent / "static"
app = Flask(__name__, static_folder=str(STATIC))
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024
app.json.sort_keys = False  # keep the language order from phrases.json
_saved = []
_training = threading.Lock()


@app.before_request
def same_site_only():
    origin = request.headers.get("Origin")
    if origin and urlsplit(origin).netloc != request.host:
        return jsonify(error="Requests from other sites are not allowed."), 403


@app.errorhandler(ValueError)
@app.errorhandler(KeyError)
@app.errorhandler(TypeError)
def bad_input(error):
    app.logger.warning("Bad input: %r", error)
    message = str(error) if type(error) in (ValueError, NotEnoughData) else "Bad request."
    return jsonify(error=message), 400


@app.errorhandler(sarvam.VoiceError)
def voice_problem(error):
    return jsonify(error=str(error)), 502


@app.get("/")
def home():
    return send_from_directory(STATIC, "index.html")


@app.get("/record")
def record():
    return send_from_directory(STATIC, "record.html")


@app.get("/api/config")
def config():
    return jsonify(
        phrases=[*PHRASES.values(), {"id": OTHER, "label": "Other movement", "text": ""}],
        languages=LANGUAGES,
        counts=store.counts(),
        trained=reader.model_path().exists(),
        assets=ready(),
        missing=sarvam.missing_settings(),
    )


@app.post("/api/samples")
def add_sample():
    body = request.get_json()
    reader.features(body["frames"])  # refuse samples that training could not use
    _saved.append(store.save(body["phrase"], body["signer"], body["frames"]))
    return jsonify(counts=store.counts())


@app.delete("/api/samples/last")
def undo_sample():
    if not _saved:
        raise ValueError("Nothing to undo.")
    _saved.pop().unlink(missing_ok=True)
    return jsonify(counts=store.counts())


@app.post("/api/train")
def train_now():
    if not _training.acquire(blocking=False):
        raise ValueError("Training is already running.")
    try:
        return jsonify(train())
    finally:
        _training.release()


@app.post("/api/predict")
def predict():
    if not reader.model_path().exists():
        raise ValueError("Record some signs and train Vaani first.")
    return jsonify(reader.predict(request.get_json()["frames"]))


def _language(code):
    if code not in LANGUAGES:
        raise ValueError("Unknown language.")
    return code


@app.post("/api/speak")
def speak():
    body = request.get_json()
    language = _language(body["language"])
    text = sarvam.translate(PHRASES[body["phrase"]]["text"], language)
    return jsonify(text=text, audio=f"/api/audio/{sarvam.speak(text, language).name}")


@app.get("/api/audio/<name>")
def audio(name):
    return send_from_directory(sarvam.AUDIO, name, mimetype="audio/wav")


@app.post("/api/reply")
def reply():
    language = _language(request.args.get("language"))
    text = sarvam.transcribe(request.get_data(), request.mimetype, language)
    return jsonify(text=text)


if __name__ == "__main__":
    if not ready():
        print("Tracking files are missing. Run: python -m capture.setup_assets")
    print("Open http://localhost:5050")
    app.run(host="127.0.0.1", port=5050, threaded=True)
