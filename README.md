# Vaani

Vaani is a two-way conversation between Indian Sign Language (ISL) and spoken
Indian languages. Sign to a webcam and Vaani says it aloud. The other person
talks back, and Vaani shows their words as text in the language you read.

It knows over 300 ISL words from the start, so nobody has to train it.

Built for the Sarvam Year-End Hackathon.

[Watch the demo in 4K](https://vaani-sign.vercel.app/demo).

## The heart of it: Sarvam

*Vaani* (वाणी) means voice, and that voice is Sarvam.

Reading a sign gives you a word on a screen. That is not a conversation yet.
Someone still has to say it, in the language of the person standing there, and
then listen to the answer. Sarvam does all of that.

| Sarvam model | Its part in Vaani | What happens |
| --- | --- | --- |
| **Sarvam 105B** | The words | Turns several signs into one natural sentence, and is told never to add anything that was not signed. "I, tea, hot" becomes "My tea is hot." |
| **Mayura** | The bridge | Carries each sentence between the signer's language and the listener's, in both directions. |
| **Sarvam's latest TTS model** | The voice | Says it aloud in 11 languages. When someone signs *thank you*, the person beside them hears "धन्यवाद". |
| **Saaras** | The ears | Listens to the spoken reply and writes it down, so the signer can read it. |
| **Sarvam Prism** | The judgement | When two signs look alike, it weighs them against the conversation. After "Would you like something to drink?" it leans to *tea*; after "Which animal did you see?" it leans to *deer*. It also picks answers the signer can tap. |
| **Document AI** | The eyes for paper | Reads a photo of a notice, bill or prescription, so Sarvam 105B can explain it in plain words. |

```
Signer    signs → Sarvam 105B → Mayura → Sarvam's latest TTS model → heard aloud
          (unclear sign → Sarvam Prism → the likelier word, or "Did you mean?")
Listener  speaks → Saaras → Mayura → read as text → Sarvam Prism → answers to tap
Paper     photo → Document AI → Sarvam 105B → Mayura → read as text
```

These models are made for Indian languages, and so are the conversations Vaani
is for: at a clinic, in a shop, across the dinner table. Take Sarvam away and
Vaani can still see hands. It just has nothing to say.

## How it works

1. Your browser finds hand and upper-body points in the webcam picture. Video
   never leaves your device.
2. A sign model running in the browser reads each ISL word while you are
   still signing it. A held thumbs up or thumbs down also counts
   as yes or no. Those are everyday gestures, not ISL signs.
3. Each word appears on screen. Tap a wrong one to remove it. Lower your hands
   and Vaani shows you the sentence for a moment, so you can cancel it before
   it is spoken.
4. If you signed several words, Sarvam 105B turns them into one sentence.
5. Mayura translates the sentence, and Sarvam's latest TTS model speaks it.
6. For the reply, Saaras writes down what was said, and Mayura translates it
   into your language. Sarvam Prism then offers up to four ready answers.
   Tap one and Vaani says it.
7. If a sign is unclear, Prism weighs what it looked like against the
   conversation. If it still is not sure, Vaani asks "Did you mean one of
   these?"
8. **Show a paper** takes a photo of a notice, bill or prescription and explains
   it. Medicines are never explained or translated by a model: they are shown as
   written, and plain code turns "1-0-1" into "Morning 1 · Night 1". In our tests,
   translation lost a dose in some languages, so we took that job away from it.

Without a camera, you can type a sentence, or tap a phrase or a word, and Vaani
says it. The ready phrases use fixed translations, because in our tests a model
once turned "I am hungry" into "I am thirsty". No webcam, or
no signing yet? Press **Watch a sample**: a recorded clip goes through the same
sign reader and the same Sarvam voice as a live camera.

**Emergency** is one tap away on every screen of the conversation. Tap a line
such as "Please call an ambulance." and Vaani says it and fills the screen with
it, in the listener's language. After the first visit, these lines and the ready
phrases also work without internet. A line whose voice was not saved is shown
as text, or read by the device's own voice if it has one.

The main page and its buttons follow the language you read. The Demo and Teach a
sign pages are in English.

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

The API key stays on the server. Visitors can speak known phrases
and signs, whose results are cached, and sentences they type, which are not.
Sentences, typed text, replies and photos are limited per visitor, but only roughly, so watch your Sarvam usage while the site is public.
To turn replies off, set `REPLIES` to `off` and redeploy.

## Teach it a sign

If Vaani misses your version of a sign, teach it one of the 15 phrases in
[phrases.md](phrases.md). Signs you teach win over the built-in model.

1. Open [the teaching page](https://vaani-sign.vercel.app/record) and record at least 5 samples of two or more phrases.
   About 20 of each, plus "Other movement", works better.
2. Press **Train Vaani**, then go back and sign.

Samples and training stay in your browser. A team can share samples with
**Download samples** and **Add samples from files**. Get each signer's agreement
first. Keep a record of scores in [results.md](results.md).

## Layout

| Path | Contents |
| --- | --- |
| `capture/` | Hand and body tracking, and the numbers taken from each sign |
| `data/` | Word and phrase lists, and sample storage |
| `classifier/` | The ISL word model, everyday gestures and taught signs |
| `voice/` | Sarvam sentences, translation, speech, transcription, choices and papers |
| `app/` | Pages and server |
| `media/` | Demo video and sample clips |
| `api/` | Entry point for Vercel |
| `tests/` | Automated tests |

## Built on

- **ISL word model:** [Ishara](https://github.com/pajiala99/ishara) by Hardik
  Pajiala, Khushi Dangi and Geetika Parakh, MIT license. We did not train it. It
  was trained partly on AI4Bharat's INCLUDE dataset.
- **Hand and body tracking:** [MediaPipe](https://github.com/google-ai-edge/mediapipe)
  from Google, Apache 2.0 license.
- **Running the model in the browser:**
  [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) from Microsoft,
  MIT license.
- **The "You sign it" clip:** from the [INCLUDE dataset](https://zenodo.org/records/4010759)
  by AI4Bharat, CC BY 4.0, cropped and made smaller.
- **Demo video and sample clips:** the signing comes from the MIT-licensed Indian Sign Language
  Video Dataset, by way of Ishara. In the demo
  video, two of those clips are joined and played to the live site as its
  camera. The spoken reply is a recorded Sarvam voice, the prescription is made
  up, and the sound was added afterwards from the same Sarvam voices.

The licenses are next to the files, in `capture/vendor/` and
`classifier/vendor/`.

## Tests

```bash
pip install pytest
python -m pytest
node --test tests/*.test.mjs
```

## Limits

- It reads one word at a time, not full ISL grammar, and it makes mistakes,
  especially with people it has not seen before. Check the words on screen.
  On 240 test clips it read 186 right, 12 wrong, asked about 39 and missed 3
  (see `results.md`). Those signers were also in the model's training, in other
  clips, so expect less with new people.
- It does not use facial expressions, which carry meaning in ISL.
- Sentences made from several signs are a best guess at what was meant.
- Explanations of papers can be wrong, and a medicine that Vaani does not
  recognise as one could be missed. Check medicines, dates and amounts with a
  person.
- Your video stays on your device, but a photo you choose to show is sent to
  Sarvam to be read.
- The fixed translations and the page's own words still need to be checked by
  native speakers of each language.
- It has not been tested in a real emergency. The emergency screen can help
  someone ask for help, but it does not call anyone by itself, and 112 answers
  with a voice call. Do not rely on Vaani alone.
- Reading new signs, typing, spoken replies and papers need internet.
