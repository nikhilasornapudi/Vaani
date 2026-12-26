import base64
from types import SimpleNamespace

import pytest

from voice import sarvam


@pytest.fixture
def calls(monkeypatch):
    made = []

    def translate(**k):
        made.append(("translate", k))
        return SimpleNamespace(translated_text="अनुवाद")

    def convert(**k):
        made.append(("speech", k))
        return SimpleNamespace(audios=[base64.b64encode(b"RIFFtest").decode()])

    def transcribe(**k):
        made.append(("transcribe", k))
        return SimpleNamespace(transcript="ठीक है")

    fake = SimpleNamespace(
        text=SimpleNamespace(translate=translate),
        text_to_speech=SimpleNamespace(convert=convert),
        speech_to_text=SimpleNamespace(transcribe=transcribe),
    )
    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: fake)
    for name in ("SARVAM_API_KEY", "TTS_MODEL", "TTS_SPEAKER"):
        monkeypatch.setenv(name, "test-value")
    return made


def test_speak_translates_and_caches(client, calls):
    for _ in range(2):
        result = client.post("/api/speak", json={"phrase": "help", "language": "hi-IN"}).get_json()
    assert result["text"] == "अनुवाद"
    assert client.get(result["audio"]).data == b"RIFFtest"
    assert [name for name, _ in calls] == ["translate", "speech"]
    assert calls[1][1]["model"] == calls[1][1]["speaker"] == "test-value"


def test_reply(client, calls):
    response = client.post(
        "/api/reply?language=hi-IN", data=b"audio", headers={"Content-Type": "audio/webm;codecs=opus"}
    )
    assert response.get_json()["text"] == "ठीक है"
    assert calls[0][1]["file"] == ("reply.webm", b"audio", "audio/webm")


def test_missing_setting_is_explained(client, calls, monkeypatch):
    monkeypatch.setenv("TTS_MODEL", "")
    response = client.post("/api/speak", json={"phrase": "help", "language": "en-IN"})
    assert response.status_code == 502
    assert "TTS_MODEL" in response.get_json()["error"]


def test_api_errors_do_not_reach_the_screen(client, calls, monkeypatch):
    def broken(**_):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: SimpleNamespace(
        text_to_speech=SimpleNamespace(convert=broken)))
    response = client.post("/api/speak", json={"phrase": "help", "language": "en-IN"})
    assert "secret detail" not in response.get_data(as_text=True)
