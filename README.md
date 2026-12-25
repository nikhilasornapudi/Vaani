# Vaani

A hackathon project. Speech output uses Sarvam's latest TTS model.

## Layout

| Path | Contents |
| --- | --- |
| `capture/` | Capturing input |
| `data/` | Datasets and data preparation |
| `classifier/` | Training and running the classifier |
| `voice/` | Speech output |
| `app/` | The demo app |
| `phrases.md` | Phrase list |
| `results.md` | Test results |

## Install

You need Python 3, Git and a Sarvam API key.

1. Clone the repo, then open its folder in a terminal.

2. Create and activate a virtual environment:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```

   On Windows, activate it with `.venv\Scripts\activate`.

3. Install the dependencies:

   ```bash
   pip install -r requirements.txt
   ```

4. Create your local settings file:

   ```bash
   cp .env.example .env
   ```

5. Open `.env` and fill in `SARVAM_API_KEY`, `TTS_MODEL` and `TTS_SPEAKER`.

`.env`, recordings, artifacts and audio files are ignored by Git. Keep keys and
the TTS settings in `.env` only.
