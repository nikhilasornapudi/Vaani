"""Load the trained model and read a sign."""

import joblib

from capture.features import features
from classifier.train import ARTIFACTS
from data.phrases import OTHER, PHRASES

# Below this, Vaani asks the person to sign again instead of guessing.
THRESHOLD = 0.6

_cache = {}


def model_path():
    return ARTIFACTS / "model.joblib"


def _model():
    path = model_path()
    changed = path.stat().st_mtime_ns
    if _cache.get("key") != (path, changed):
        _cache.update(key=(path, changed), model=joblib.load(path))
    return _cache["model"]


def predict(frames):
    model = _model()
    scores = model.predict_proba([features(frames)])[0]
    ranked = sorted(zip(model.classes_, scores), key=lambda pair: -pair[1])
    best, score = ranked[0]
    return {
        "accepted": bool(best != OTHER and score >= THRESHOLD),
        "top": [
            {"id": str(p), "text": PHRASES[p]["text"], "score": round(float(s), 3)}
            for p, s in ranked
            if p != OTHER
        ][:3],
    }
