# Vaani

Vaani turns essential Indian Sign Language (ISL) phrases into speech in Indian
languages. You sign to a webcam, Vaani shows what it understood, and it speaks
only after you confirm. The other person can reply by voice and Vaani shows
their words as text.

Built for the Sarvam Year-End Hackathon.

## How it works

1. The browser finds hand and upper-body points in the webcam picture. Video
   never leaves the browser.
2. A sign runs from hands going up to hands coming down.
3. A classifier trained on your own recordings picks one of 15 phrases. If it
   is unsure, it asks you to sign again.
4. You confirm with a button, the Enter key, or by signing "yes".
5. Sarvam translates the phrase, and Sarvam's latest TTS model speaks it.
6. For replies, Sarvam's speech-to-text turns the spoken answer into text.

Speech languages: Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali,
Gujarati, Punjabi, Odia and English.

## Install

You need Python 3.12 or newer, Git, a webcam and a Sarvam API key.

1. Clone the repo and open its folder:

   ```bash
   git clone https://github.com/nikhilasornapudi/Vaani.git
   cd Vaani
   ```

2. Create and activate a virtual environment:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```

   On Windows, activate it with `.venv\Scripts\activate`.

3. Install the dependencies and the tracking files (about 45 MB):

   ```bash
   pip install -r requirements.txt
   python -m capture.setup_assets
   ```

4. Create your settings file, then fill in `SARVAM_API_KEY`, `TTS_MODEL` and
   `TTS_SPEAKER`:

   ```bash
   cp .env.example .env
   ```

   Keep these values in `.env` only. Git ignores it.

## Use

Start the app and open <http://localhost:5050>:

```bash
python -m app.server
```

1. **Record.** Open "Record signs", type a signer name and record about 20
   samples of each phrase, plus "Other movement". Check the signs first; see
   [phrases.md](phrases.md).
2. **Train.** Press "Train Vaani". It needs at least 5 samples of a phrase to
   include it.
3. **Sign.** Go back to the main page and sign a phrase.

To add a score to [results.md](results.md), run
`python -m classifier.train --log`.

To prepare speech before a demo, run `python -m voice.prepare hi-IN te-IN`. It
prints each translation so that a fluent speaker can check it.

To combine recordings from several people, copy everyone's `recordings/` folders
together on one computer and train there. Each person needs a different signer
name. With two or more signers, the score is for people the model has not seen.

## Layout

| Path | Contents |
| --- | --- |
| `capture/` | Tracking files and the numbers taken from each sign |
| `data/` | Phrase list and saved samples |
| `classifier/` | Training and prediction |
| `voice/` | Sarvam translation, speech and transcription |
| `app/` | Web app |
| `tests/` | Automated tests |

## Tests

```bash
python -m pytest
node --test tests/segmenter.test.mjs
```

## Limits

- It reads 15 separate phrases, not continuous ISL.
- It does not use facial expressions, which carry meaning in ISL.
- Accuracy depends on who recorded the samples. Do not rely on it in an
  emergency.
