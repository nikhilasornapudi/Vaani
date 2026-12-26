"""Save and load recorded samples.

A sample holds hand and upper-body points only, never video. Samples live in
recordings/<phrase>/, which Git ignores.
"""

import json
import re
import time
import uuid
from pathlib import Path

from data.phrases import OTHER, PHRASES, ROOT

RECORDINGS = ROOT / "recordings"
_SIGNER = re.compile(r"[A-Za-z0-9_-]{1,30}")


def save(phrase, signer, frames, root=None):
    if phrase not in PHRASES and phrase != OTHER:
        raise ValueError("Unknown phrase.")
    if not _SIGNER.fullmatch(signer or ""):
        raise ValueError("Signer must be 1 to 30 letters, numbers, - or _.")
    folder = Path(root or RECORDINGS) / phrase
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{signer}-{time.time_ns()}-{uuid.uuid4().hex[:6]}.json"
    path.write_text(json.dumps({"phrase": phrase, "signer": signer, "frames": frames}))
    return path


def load(root=None):
    samples = []
    for path in sorted(Path(root or RECORDINGS).glob("*/*.json")):
        sample = json.loads(path.read_text())
        if sample["phrase"] in PHRASES or sample["phrase"] == OTHER:
            samples.append(sample)
    return samples


def counts(root=None):
    base = Path(root or RECORDINGS)
    return {p: len(list((base / p).glob("*.json"))) for p in [*PHRASES, OTHER]}
