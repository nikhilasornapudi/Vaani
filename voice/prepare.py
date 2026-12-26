"""Translate and voice every phrase ahead of time, so a demo survives bad wifi.

    python -m voice.prepare hi-IN te-IN

Ask someone fluent to check the translations it prints. To correct one, edit
artifacts/translations.json and run this again.
"""

import sys

from data.phrases import LANGUAGES, PHRASES
from voice.sarvam import VoiceError, speak, translate


def main():
    chosen = sys.argv[1:]
    unknown = [code for code in chosen if code not in LANGUAGES]
    if not chosen or unknown:
        raise SystemExit("Give one or more of: " + " ".join(LANGUAGES))
    try:
        for code in chosen:
            print(f"\n{LANGUAGES[code]}")
            for phrase in PHRASES.values():
                text = translate(phrase["text"], code)
                speak(text, code)
                print(f"  {phrase['text']}  ->  {text}")
    except VoiceError as error:
        raise SystemExit(str(error))


if __name__ == "__main__":
    main()
