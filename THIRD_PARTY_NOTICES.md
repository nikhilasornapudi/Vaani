# Third-party notices

Vaani's own code is under the [MIT License](LICENSE). Everything below belongs
to its authors and keeps its own license. Each license was read at the linked
source on 31 December 2026.

## In this repository

| What | Where | Author | License | Source |
| --- | --- | --- | --- | --- |
| Ishara, the ISL word model and its feature code | `classifier/vendor/ishara/` | Hardik Pajiala, Khushi Dangi and Geetika Parakh | MIT ([text](classifier/vendor/ishara/LICENSE)) | [pajiala99/ishara](https://github.com/pajiala99/ishara) |
| MediaPipe Tasks Vision, with its hand and pose models | `capture/vendor/` | Google | Apache 2.0 ([text](capture/vendor/LICENSE)) | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) |
| ONNX Runtime Web | `classifier/vendor/ort/` | Microsoft | MIT ([text](classifier/vendor/ort/LICENSE)), with its own [third-party notices](https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt) | [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime) |
| INCLUDE dataset clips | `media/signing.mp4`, `media/signing.jpg`, `media/vaani-demo.mp4`, `media/poster.jpg`, and the signing in `media/readme/hero.jpg` and `media/readme/moves.jpg` | Advaith Sridhar, Rohith Gandhi Ganesan, Pratyush Kumar and Mitesh Khapra (AI4Bharat) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [Zenodo record 4010759](https://zenodo.org/records/4010759) |
| Indian Sign Language Video Dataset clips | `media/sample.mp4`, `media/thank-you.mp4`, `media/checkpoint-2.mp4` | Prasad Shet | MIT, as stated on Kaggle | [Kaggle](https://www.kaggle.com/datasets/prasadshet/indian-sign-language-video-dataset) |

**Changes made.** The INCLUDE clips were cropped, trimmed and made smaller. In
the demo video and its pictures they were also played to the live site as its
camera, and shown with captions, effects and color changes. The Kaggle clips
were trimmed, joined and converted. Neither dataset's authors endorse Vaani.

## Used, but not copied here

| What | Used for | Author | License | Source |
| --- | --- | --- | --- | --- |
| Anek font family | Text on the site, from Google Fonts, and in the demo video | The Anek Project Authors | SIL Open Font License 1.1 | [EkType/Anek](https://github.com/EkType/Anek) |
| INCLUDE and Indian Sign Language Video Dataset | Training the Ishara model, done by its authors | As above | As above | [Ishara README](https://github.com/pajiala99/ishara#readme) |
| Python packages | The server | Their authors | See each package | [requirements.txt](requirements.txt) |

## Sound in the demo video

- **Music and sound effects:** made for Vaani with a script that builds every
  sound from synthesized tones and noise. No recordings, samples or third-party
  music were used, so there is nobody else to credit.
- **Voices:** generated with Sarvam's latest TTS model, through Vaani.

## Reference

Advaith Sridhar, Rohith Gandhi Ganesan, Pratyush Kumar and Mitesh Khapra.
"INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition." 2020.
[doi:10.1145/3394171.3413528](https://doi.org/10.1145/3394171.3413528)
