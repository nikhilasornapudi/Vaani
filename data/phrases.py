"""The phrase and language lists. Edit phrases.json to change them."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_CONFIG = json.loads((Path(__file__).parent / "phrases.json").read_text(encoding="utf-8"))

PHRASES = {p["id"]: p for p in _CONFIG["phrases"]}
LANGUAGES = _CONFIG["languages"]

# Extra class for fidgeting and other movement that is not one of the phrases.
OTHER = "_other"
