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
        chat=SimpleNamespace(completions=record("chat", choices=[
            SimpleNamespace(message=SimpleNamespace(content='"My mother is sick."'))])),
        speech_to_text=SimpleNamespace(transcribe=record("transcribe", transcript="ठीक है")),
    )
    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: fake)
    for name in sarvam.SETTINGS:
        monkeypatch.setenv(name, "test-value")
    monkeypatch.delenv("REPLIES", raising=False)
    sarvam.say.cache_clear()
    sarvam._client.cache_clear()
    server._recent.clear()
    return made


@pytest.fixture
def client(calls):
    return server.app.test_client()


def test_speak_translates_once(client, calls):
    for _ in range(2):
        response = client.get("/api/speak/hi-IN/phrase/help")
    assert response.get_json() == {
        "english": "I need help.", "text": "अनुवाद", "audio": "UklGRg=="}
    assert "s-maxage" in response.headers["Cache-Control"]
    assert [name for name, _ in calls] == ["translate", "speech"]
    assert calls[1][1]["model"] == calls[1][1]["speaker"] == "test-value"


def test_english_is_not_translated(client, calls):
    assert client.get("/api/speak/en-IN/phrase/help").get_json()["text"] == "I need help."
    assert [name for name, _ in calls] == ["speech"]


@pytest.mark.parametrize("path", [
    "hi-IN/phrase/nope", "xx/phrase/help", "hi-IN/phrase/help?x=1", "hi-IN/signs/nope",
    "hi-IN/signs/mother~nope", "hi-IN/signs/" + "~".join(["mother"] * 7)])
def test_only_known_phrases_are_spoken(client, calls, path):
    assert client.get(f"/api/speak/{path}").status_code == 404
    assert not calls


def test_one_sign_is_spoken_as_it_is(client, calls):
    assert client.get("/api/speak/en-IN/signs/mother").get_json()["text"] == "Mother."
    assert client.get("/api/speak/en-IN/signs/how_are_you").get_json()["text"] == "How are you?"
    assert {name for name, _ in calls} == {"speech"}


def test_no_is_not_translated_as_number(client, calls):
    for path in ("phrase/no", "signs/no"):
        assert client.get(f"/api/speak/hi-IN/{path}").get_json()["text"] == "नहीं।"
    for texts in sarvam.FIXED.values():
        assert set(texts) == set(sarvam.LANGUAGES) - {"en-IN"}


def test_several_signs_become_a_sentence(client, calls):
    result = client.get("/api/speak/hi-IN/signs/mother~sick").get_json()
    assert result["english"] == "My mother is sick."
    assert calls[0][1]["messages"][1]["content"] == "mother, sick"


def test_signs_are_still_spoken_without_a_sentence(client, monkeypatch):
    def fail(signs):
        raise sarvam.VoiceError("down")
    monkeypatch.setattr(sarvam, "make_sentence", fail)
    response = client.get("/api/speak/en-IN/signs/mother~sick")
    assert response.get_json()["text"] == "Mother, sick."
    assert "s-maxage" not in response.headers.get("Cache-Control", "")


def post_reply(client, read="hi-IN", **headers):
    return client.post(f"/api/reply/hi-IN/{read}", data=b"audio", headers={
        "Content-Type": "audio/webm;codecs=opus", "Origin": "http://localhost", **headers})


def test_reply(client, calls):
    assert post_reply(client).get_json()["text"] == "ठीक है"
    assert post_reply(client, read="en-IN").get_json()["translation"] == "अनुवाद"
    assert calls[0][1]["file"] == ("reply.webm", b"audio", "audio/webm")


def test_reply_limits(client, calls, monkeypatch):
    assert post_reply(client, Origin="https://example.com").status_code == 403
    codes = [post_reply(client).status_code for _ in range(server.PER_MINUTE + 1)]
    assert codes[-2:] == [200, 429]
    monkeypatch.setenv("REPLIES", "off")
    assert post_reply(client).status_code == 403
    assert client.get("/api/config").get_json() == {"speech": True, "replies": False}


def test_problems_are_not_leaked_or_cached(client, monkeypatch):
    def broken(**_):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(sarvam, "SarvamAI", lambda **k: SimpleNamespace(
        text_to_speech=SimpleNamespace(convert=broken)))
    response = client.get("/api/speak/en-IN/phrase/help")
    assert response.status_code == 502
    assert "secret detail" not in response.get_data(as_text=True)
    assert "s-maxage" not in response.headers.get("Cache-Control", "")


def test_files(client):
    for path in ("/", "/record", "/demo", "/data/phrases.json", "/capture/tracker.js"):
        assert client.get(path).status_code == 200
    for path in ("/app/server.py", "/voice/sarvam.py", "/app/../.env", "/.env"):
        assert client.get(path).status_code == 404
