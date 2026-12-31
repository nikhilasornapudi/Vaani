<div align="center">

<img src="media/readme/hero.jpg" alt="Vaani on a laptop, saying a signed &quot;How are you?&quot; aloud in Hindi" width="100%">

# Vaani

**Sign it. They hear it.**

A two-way conversation between Indian Sign Language and 11 spoken languages.<br>
It runs in the browser. No login, no app to install, nothing to train first.

**[Open Vaani](https://vaani-sign.vercel.app)** · **[Watch the demo](https://vaani-sign.vercel.app/demo)**

Built for the Sarvam Year-End Hackathon

</div>

## Why Vaani

You say hello at a clinic, a shop or the dinner table, and nobody understands,
because you said it with your hands. WHO estimates that about 63 million people
in India [live with significant hearing loss](https://www.who.int/india/campaigns/world-hearing-day).
Not all of them sign, but for those who do, an interpreter can't always be there.
A phone can. Vaani does not replace an interpreter. It is for the everyday
moments when there isn't one.

## What it does

You sign to the camera and Vaani says it aloud. The other person talks back, and
you read their words in your language.

<p><img src="media/readme/moves.jpg" alt="Four steps: you sign, you check the sentence, they hear it, you read their reply" width="100%"></p>

| Feature | What you get |
| --- | --- |
| **Sign** | It knows over 300 Indian Sign Language words from the start. |
| **Check** | You see the sentence first, and can cancel it before it is spoken. |
| **Talk back** | They tap the microphone and speak. You get text, and answers to tap. |
| **Show a paper** | Take a photo of a notice, bill or prescription and read what it means. |
| **Emergency** | One tap says "Please call an ambulance." and fills the screen with it. |
| **No camera?** | Type, tap a phrase, or press **Watch a sample**. |

**Languages:** Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali,
Gujarati, Punjabi, Odia and English.

## The heart of it: Sarvam

*Vaani* (वाणी) means voice, and that voice is Sarvam. Reading a sign only gives
you a word on a screen. Someone still has to say it, in the language of the
person standing there, and then listen to the answer. Six Sarvam models do that.

| Sarvam model | Its part | What it does here |
| --- | --- | --- |
| **Sarvam 105B** | The words | Turns several signs into one sentence. "I, tea, hot" becomes "My tea is hot." |
| **Mayura** | The bridge | Translates between your language and theirs, both ways. |
| **Sarvam's latest TTS model** | The voice | Says it aloud in 11 languages. |
| **Saaras** | The ears | Writes down the spoken reply, so you can read it. |
| **Sarvam Prism** | The judgement | When two signs look alike, weighs them against the conversation. It also picks the answers you can tap. |
| **Document AI** | The eyes for paper | Reads the photo, so Sarvam 105B can explain it simply. |

```mermaid
flowchart TB
  subgraph you [You sign]
    A[Camera] --> W[Sign model<br>in your browser]
    W -->|clear| S[Sarvam 105B<br>one sentence]
    W -->|unclear| P[Sarvam Prism<br>picks, or asks you]
    P --> S
    S --> C[You check it]
    C --> M[Mayura<br>translates]
    M --> V[Sarvam's latest<br>TTS model] --> L((They<br>hear it))
  end
  subgraph they [They talk back]
    X[Microphone] --> R[Saaras<br>writes it down]
    R --> N[Mayura<br>translates] --> T((You<br>read it))
    T --> Q[Sarvam Prism<br>answers to tap]
  end
  subgraph paper [They hand you a paper]
    D[Photo] --> O[Document AI<br>reads it]
    O --> E[Sarvam 105B<br>explains it] --> F[Mayura<br>translates] --> G((You<br>read it))
  end
```

Take Sarvam away and Vaani can still see hands. It just has nothing to say.

## Show a paper

<p><img src="media/readme/paper.jpg" alt="A made-up prescription, and Vaani's explanation of it" width="100%"></p>

Medicines are never explained or translated by a model. They are shown as
written, and plain code turns "1-0-1" into "Morning 1 · Night 1". In our tests,
translation lost a dose in some languages, so we took that job away from it.

## Emergency

<p><img src="media/readme/emergency.jpg" alt="The Emergency screen on a phone, and the big card that asks for an ambulance in Hindi" width="100%"></p>

After the first visit, these lines and the ready phrases also work without
internet. If a line's voice was not saved, it is shown as text, or read by the
device's own voice if it has one. The translations are fixed, because in our
tests a model once turned "I am hungry" into "I am thirsty".

## How well it reads signs

On 240 test clips:

| Read right | Asked "Did you mean?" | Read wrong | Missed |
| --- | --- | --- | --- |
| **186** | 39 | 12 | 3 |

The people in those clips were also in the model's training, in other clips, so
expect less with new people. Details are in [results.md](results.md).

## Your privacy

- Camera video never leaves your device. The sign model runs in the browser.
- The words you sign or type, their recorded reply and any photo you choose to show are
  sent to Sarvam to do the work above.

## Run it yourself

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

### Put it online with Vercel

1. On Vercel, choose **Add New > Project** and import this repo. Leave the build
   settings alone; `vercel.json` has them.
2. Add `SARVAM_API_KEY`, `TTS_MODEL` and `TTS_SPEAKER` as environment variables.
3. Deploy. Each push to `main` then updates the site.

The API key stays on the server. Visitors can speak known phrases
and signs, whose results are cached, and sentences they type, which are not.
Sentences, typed text, replies and photos are limited per visitor, but only roughly, so watch your Sarvam usage while the site is public.
To turn replies off, set `REPLIES` to `off` and redeploy.

### Teach it a sign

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
| `media/` | Demo video, pictures and sample clips |
| `api/` | Entry point for Vercel |
| `tests/` | Automated tests |

## Built on

- **ISL word model:** [Ishara](https://github.com/pajiala99/ishara) by Hardik
  Pajiala, Khushi Dangi and Geetika Parakh, MIT license. We did not train it. Its
  authors trained it on two datasets: AI4Bharat's
  [INCLUDE](https://zenodo.org/records/4010759) and the
  [Indian Sign Language Video Dataset](https://www.kaggle.com/datasets/prasadshet/indian-sign-language-video-dataset)
  on Kaggle by Prasad Shet.
- **Hand and body tracking:** [MediaPipe](https://github.com/google-ai-edge/mediapipe)
  from Google, Apache 2.0 license.
- **Running the model in the browser:**
  [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) from Microsoft,
  MIT license.
- **The "You sign it" clip:** from the [INCLUDE dataset](https://zenodo.org/records/4010759)
  by Sridhar et al. / AI4Bharat,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped and trimmed.
- **Demo video and the pictures above:** the signing is from the
  [INCLUDE dataset](https://zenodo.org/records/4010759) by Sridhar et al. /
  AI4Bharat, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped, trimmed and played to the live site as its camera. The app screens are
  real. The waiting between steps is cut. The spoken reply is a recorded Sarvam
  voice, and the prescription is made up. The music and voices were added
  afterwards, the voices from Vaani itself.
- **Demo music:** made for Vaani from synthesized sounds, with no recordings,
  samples or third-party music.
- **Sample clips on the site:** from the
  [Indian Sign Language Video Dataset](https://www.kaggle.com/datasets/prasadshet/indian-sign-language-video-dataset)
  by Prasad Shet, MIT license, by way of Ishara.

Vaani's own code is under the [MIT License](LICENSE). Everything listed here keeps
its own license: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The license
texts are next to the files, in `capture/vendor/` and `classifier/vendor/`.

## Tests

```bash
pip install pytest
python -m pytest
node --test tests/*.test.mjs
```

## Limits

- It reads one word at a time, not full ISL grammar, and it makes mistakes,
  especially with people it has not seen before. Check the words on screen.
- It does not use facial expressions, which carry meaning in ISL.
- Sentences made from several signs are a best guess at what was meant.
- Explanations of papers can be wrong, and a medicine that Vaani does not
  recognise as one could be missed. Check medicines, dates and amounts with a
  person.
- The fixed translations and the page's own words still need to be checked by
  native speakers of each language.
- It has not been tested in a real emergency. The emergency screen can help
  someone ask for help, but it does not call anyone by itself, and 112 answers
  with a voice call. Do not rely on Vaani alone.
- The Demo and Teach a sign pages are in English only.
- Reading new signs, typing, spoken replies and papers need internet.
