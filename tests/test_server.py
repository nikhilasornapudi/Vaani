import base64
from types import SimpleNamespace

import pytest

from app import server
from voice import sarvam


@pytest.fixture
def calls(monkeypatch):
    made = []

    def record(name, **result):
        def call(**k):
            made.append((name, k))
            return SimpleNamespace(**result)
        return call

    fake = SimpleNamespace(
        text=SimpleNamespace(translate=record("translate", translated_text="अनुवाद")),
        text_to_speech=SimpleNamespace(
            convert=record("speech", audios=[base64.b64encode(b"RIFF").decode()])),
        speech_to_text=SimpleNamespace(transcribe=record("transcribe", transcript="ठीक है")),
    )
    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: fake)
    for name in sarvam.SETTINGS:
        monkeypatch.setenv(name, "test-value")
    monkeypatch.delenv("REPLIES", raising=False)
    sarvam._say.cache_clear()
    server._recent.clear()
    return made


@pytest.fixture
def client(calls):
    return server.app.test_client()


def test_speak_translates_once(client, calls):
    for _ in range(2):
        response = client.get("/api/speak/hi-IN/help")
    assert response.get_json() == {"text": "अनुवाद", "audio": "UklGRg=="}
    assert "s-maxage" in response.headers["Cache-Control"]
    assert [name for name, _ in calls] == ["translate", "speech"]
    assert calls[1][1]["model"] == calls[1][1]["speaker"] == "test-value"


def test_english_is_not_translated(client, calls):
    assert client.get("/api/speak/en-IN/help").get_json()["text"] == "I need help."
    assert [name for name, _ in calls] == ["speech"]


@pytest.mark.parametrize("path", ["hi-IN/nope", "xx/help", "hi-IN/help?x=1"])
def test_only_known_phrases_are_spoken(client, calls, path):
    assert client.get(f"/api/speak/{path}").status_code == 404
    assert not calls


def post_reply(client, **headers):
    return client.post("/api/reply/hi-IN", data=b"audio", headers={
        "Content-Type": "audio/webm;codecs=opus", "Origin": "http://localhost", **headers})


def test_reply(client, calls):
    assert post_reply(client).get_json()["text"] == "ठीक है"
    assert calls[0][1]["file"] == ("reply.webm", b"audio", "audio/webm")


def test_reply_limits(client, calls, monkeypatch):
    assert post_reply(client, Origin="https://example.com").status_code == 403
    codes = [post_reply(client).status_code for _ in range(server.REPLIES_PER_MINUTE + 1)]
    assert codes[-2:] == [200, 429]
    monkeypatch.setenv("REPLIES", "off")
    assert post_reply(client).status_code == 403
    assert client.get("/api/config").get_json() == {"speech": True, "replies": False}


def test_problems_are_not_leaked_or_cached(client, monkeypatch):
    def broken(**_):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: SimpleNamespace(
        text_to_speech=SimpleNamespace(convert=broken)))
    response = client.get("/api/speak/en-IN/help")
    assert response.status_code == 502
    assert "secret detail" not in response.get_data(as_text=True)
    assert "s-maxage" not in response.headers.get("Cache-Control", "")


def test_files(client):
    for path in ("/", "/record", "/data/phrases.json", "/capture/tracker.js"):
        assert client.get(path).status_code == 200
    for path in ("/app/server.py", "/voice/sarvam.py", "/app/../.env", "/.env"):
        assert client.get(path).status_code == 404
