# Vaani

Vaani turns essential Indian Sign Language (ISL) phrases into speech in Indian
languages. You sign to a webcam, Vaani shows what it understood, and it speaks
only after you confirm. The other person can reply by voice and Vaani shows
their words as text.

Built for the Sarvam Year-End Hackathon.

## How it works

1. Your browser finds hand and upper-body points in the webcam picture. Video
   never leaves your device.
2. A sign runs from hands going up to hands coming down.
3. A classifier in the browser picks one of 15 phrases. If it is unsure, it
   asks you to sign again.
4. You confirm with a button, the Enter key, or by signing "yes".
5. Sarvam translates the phrase, and Sarvam's latest TTS model speaks it.
6. For replies, Sarvam's speech-to-text turns the spoken answer into text.

You can also tap a phrase to speak it without a camera.

Speech languages: Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali,
Gujarati, Punjabi, Odia and English.

## Install

You need Python 3.10 or newer, Git, a webcam and a Sarvam API key.

1. Clone the repo and open its folder:

   ```bash
   git clone https://github.com/nikhilasornapudi/Vaani.git
   cd Vaani
   ```

2. Create and activate a virtual environment, then install the dependencies:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

   On Windows, activate it with `.venv\Scripts\activate`.

3. Create your settings file, then fill in `SARVAM_API_KEY`, `TTS_MODEL` and
   `TTS_SPEAKER`:

   ```bash
   cp .env.example .env
   ```

   Keep these values in `.env` only. Git ignores it.

4. Start Vaani and open <http://localhost:5050>:

   ```bash
   python -m app.server
   ```

## Put it online with Vercel

1. On Vercel, choose **Add New > Project** and import this repo. Leave the build
   settings alone; `vercel.json` has them.
2. Add `SARVAM_API_KEY`, `TTS_MODEL` and `TTS_SPEAKER` as environment variables.
3. Deploy. Each push to `main` then updates the site.

The API key stays on the server. Visitors can only speak the fixed phrases, and
each result is cached. Spoken replies are limited per visitor, but only roughly,
so watch your Sarvam usage while the site is public. To turn replies off, set
`REPLIES` to `off` and redeploy.

## Teach it signs

Check the signs first; see [phrases.md](phrases.md).

1. Open **Teach signs** and type a signer name.
2. Record about 20 samples of each phrase, plus "Other movement". A phrase needs
   at least 5 samples to be used.
3. Press **Train Vaani**, then go back and sign.

Samples and training stay in your browser. To teach the public site for
everyone:

1. Each person records on the site and presses **Download samples**.
2. One person adds all the files with **Add samples from files** and trains.
3. They press **Download trained model** and commit the file as
   `classifier/model.json`.

With two or more signers, the score is for people the model has not seen. Keep
a record of scores in [results.md](results.md). Get each signer's agreement
before sharing their samples.

## Layout

| Path | Contents |
| --- | --- |
| `capture/` | Hand and body tracking, and the numbers taken from each sign |
| `data/` | Phrase list and sample storage |
| `classifier/` | Training and prediction |
| `voice/` | Sarvam translation, speech and transcription |
| `app/` | Pages and server |
| `api/` | Entry point for Vercel |
| `tests/` | Automated tests |

`capture/vendor/` holds [MediaPipe](https://github.com/google-ai-edge/mediapipe)
files from Google, under the Apache 2.0 license included there.

## Tests

```bash
pip install pytest
python -m pytest
node --test tests/*.test.mjs
```

## Limits

- It reads 15 separate phrases, not continuous ISL.
- It does not use facial expressions, which carry meaning in ISL.
- Accuracy depends on who recorded the samples. Do not rely on it in an
  emergency.
