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

    def decide(**k):
        made.append(("decide", k))
        if "clear" in k["questions"]:
            return SimpleNamespace(answers={"clear": SimpleNamespace(noul=0.9)})
        options = k["questions"]["pick"]["criteria"]
        likely = next((o for o in ("tea", "yes") if o in options), None)
        rest = 0.1 / max(1, len(options) - 1)
        return SimpleNamespace(answers={
            "pick": SimpleNamespace(probabilities={o: 0.9 if o == likely else rest for o in options}),
            "also": SimpleNamespace(noul=0.9)})

    states = iter(["running", "completed"])
    blocks = [SimpleNamespace(text="<table><tr><td>Paracetamol</td><td>500 mg</td></tr></table>", reading_order=2),
              SimpleNamespace(text="City Clinic", reading_order=1)]
    fake = SimpleNamespace(
        decisions=SimpleNamespace(create=decide),
        doc_ai=SimpleNamespace(
            parse=record("parse", job_id="20260707_6eb74174-e2c3-490d-afe5-d2e7e9e2b6c7"),
            get_status=lambda job: SimpleNamespace(status=next(states)),
            get_results=lambda job, format: SimpleNamespace(
                documents=[SimpleNamespace(pages=[SimpleNamespace(blocks=blocks)])])),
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
    sarvam._in_language.cache_clear()
    sarvam._client.cache_clear()
    server._recent.clear()
    return made


@pytest.fixture
def client(calls):
    return server.app.test_client()


def test_a_ready_phrase_is_spoken_as_checked(client, calls):
    for _ in range(2):
        response = client.get("/api/speak/hi-IN/phrase/help")
    assert response.get_json() == {
        "english": "I need help.", "text": "मुझे मदद चाहिए।", "audio": "UklGRg=="}
    assert "s-maxage" in response.headers["Cache-Control"]
    assert [name for name, _ in calls] == ["speech"]  # ready phrases never go through a model
    assert calls[0][1]["model"] == calls[0][1]["speaker"] == "test-value"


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


def test_every_ready_phrase_has_a_fixed_translation():
    for text in sarvam.PHRASES.values():
        assert set(sarvam.FIXED[text]) == set(sarvam.LANGUAGES) - {"en-IN"}


def test_every_word_has_a_checked_translation(client, calls):
    for sign in sarvam.WORDS:
        texts = sarvam.WORD_LINES.get(sarvam.list_words([sign])) or sarvam.FIXED[sarvam.list_words([sign])]
        assert set(texts) == set(sarvam.LANGUAGES) - {"en-IN"}, sign
    assert client.get("/api/speak/hi-IN/signs/cat").get_json()["text"] == "बिल्ली।"
    assert {name for name, _ in calls} == {"speech"}


def test_typed_words_are_spoken(client, calls):
    path = "/api/type/hi-IN/en-IN"
    result = client.post(path, headers=HOME, json={"text": "  My bus  is late "})
    assert result.get_json() == {"english": "My bus is late", "text": "अनुवाद", "audio": "UklGRg=="}
    assert "s-maxage" not in result.headers.get("Cache-Control", "")
    for text in ("", " ", "a" * 201, 5, None):
        assert client.post(path, headers=HOME, json={"text": text}).status_code == 400
    assert client.post(path, headers={"Origin": "https://other.example"}, json={"text": "Hi"}).status_code == 403
    assert client.post("/api/type/xx/en-IN", headers=HOME, json={"text": "Hi"}).status_code == 404
    codes = [client.post(path, headers=HOME, json={"text": "Hi"}).status_code for _ in range(server.PER_MINUTE + 1)]
    assert codes[-1] == 429


def test_emergency_lines_are_not_suggested_as_answers():
    assert "em_fire" in sarvam.PHRASES and "em_fire" not in sarvam.ANSWERS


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
    for path in ("/", "/record", "/demo", "/sw.js", "/data/phrases.json", "/capture/tracker.js"):
        assert client.get(path).status_code == 200
    for path in ("/app/server.py", "/voice/sarvam.py", "/app/../.env", "/.env"):
        assert client.get(path).status_code == 404


# ---- Choices and papers

HOME = {"Origin": "http://localhost"}
TALK = [{"who": "hearing", "said": "Do you want tea?"}]


def test_unclear_sign_is_settled_by_the_conversation(client, calls):
    # The camera slightly preferred "deer", but only "tea" answers the question.
    response = client.post("/api/guess", headers=HOME, json={
        "seen": {"deer": 0.4, "tea": 0.35}, "signed": [], "conversation": TALK})
    words = response.get_json()["words"]
    assert [w["id"] for w in words] == ["tea", "deer"]
    assert words[0]["chance"] > 0.8 and abs(sum(w["chance"] for w in words) - 1) < 0.01
    name, sent = calls[-1]
    assert name == "decide" and sent["model"] == "sarvam-prism"
    assert sent["state"]["conversation"][0]["said"] == "Do you want tea?"


@pytest.mark.parametrize("body", [
    {}, {"seen": {"tea": 0.5}, "conversation": []}, {"seen": {"tea": 0.5, "nope": 0.4}, "conversation": []},
    {"seen": {"tea": 0.5, "deer": 9}, "conversation": []}, {"seen": {"tea": 0.5, "deer": 0.4}}])
def test_bad_guesses_are_refused(client, calls, body):
    assert client.post("/api/guess", headers=HOME, json=body).status_code == 400
    assert calls == []


def test_answers_come_from_the_ready_phrases(client, calls):
    response = client.post("/api/answers/hi-IN", headers=HOME, json={"conversation": TALK})
    found = response.get_json()["answers"]
    assert [a["id"] for a in found] == ["yes", "no"]
    assert client.get(f"/api/speak/hi-IN/phrase/{found[0]['id']}").status_code == 200


def test_paper(client, calls):
    job = client.post("/api/paper", headers=HOME, data=b"photo", content_type="image/jpeg").get_json()["job"]
    assert client.post(f"/api/paper/{job}/hi-IN", headers=HOME).get_json() == {"reading": True}
    done = client.post(f"/api/paper/{job}/hi-IN", headers=HOME).get_json()
    assert done["text"] == "अनुवाद" and done["english"].endswith(" The medicines are listed below.")
    assert done["paper"] == "City Clinic\nParacetamol 500 mg"
    assert done["medicines"] == [{"written": "Paracetamol 500 mg", "when": ""}]
    # No model is ever asked to explain or translate a medicine.
    assert not any("Paracetamol" in str(k) for name, k in calls if name in ("chat", "translate"))


@pytest.mark.parametrize("written, when", [
    ("1. Tab. Paracetamol 500 mg, 1-0-1 after food", "Morning 1 · Night 1"),
    ("Cap. Omez 1 - 1 - 1", "Morning 1 · Midday 1 · Night 1"),
    ("Tab. Cetirizine 0-0-1", "Night 1"),
    ("Syrup 5 ml twice a day", ""),
    ("Tab. A on 1-2-2026", ""),
])
def test_dose_shorthand_is_read_by_code(written, when):
    assert sarvam._medicine(written, "en-IN") == {"written": written, "when": when}


def test_every_language_has_dose_times():
    assert set(sarvam.DOSE_TIMES) == set(sarvam.LANGUAGES)
    assert all(len(set(times)) == 3 for times in sarvam.DOSE_TIMES.values())


@pytest.mark.parametrize("line, medicine", [
    ("Tab. Paracetamol 500 mg", True), ("पैरासिटामोल 500 मि. ग्रा.", True), ("ORS, 1 packet in 1 litre of water", True),
    ("Come back on 30 Dec at 10:30 AM", False), ("Patient: Ravi Kumar, 34", False), ("Phone 080-2-3-4", False),
    ("Please bring a table", False)])
def test_medicine_lines_are_spotted(line, medicine):
    assert bool(sarvam.MEDICINE.search(line)) == medicine


def test_garbled_papers_are_not_explained(client, calls, monkeypatch):
    monkeypatch.setattr(sarvam, "CLEAR_ENOUGH", 0.95)
    path = "/api/paper/" + "a" * 30 + "/hi-IN"
    client.post(path, headers=HOME)
    response = client.post(path, headers=HOME)
    assert response.status_code == 502 and "sharper" in response.get_json()["error"]
    assert not any(name == "chat" for name, _ in calls)


def test_new_calls_need_our_own_page(client, calls):
    for path in ("/api/guess", "/api/answers/hi-IN", "/api/paper", "/api/paper/" + "a" * 30 + "/hi-IN"):
        assert client.post(path, headers={"Origin": "https://other.example"}).status_code == 403
    assert client.post("/api/paper", headers=HOME, data=b"x", content_type="text/html").status_code == 400
    assert client.post("/api/paper/short/hi-IN", headers=HOME).status_code == 404
    assert calls == []


TABLE = """<table>
<tr>\n<th>No.</th>\n<th>Medicine</th>\n<th>Dose</th>\n<th>When</th>\n</tr>
<tr>\n<td>1</td>\n<td>TAB. PARACETAMOL 650 mg</td>\n<td>1 tablet</td>\n<td>1-1-1</td>\n</tr>
<tr>\n<td>2</td>\n<td>TAB. A &amp; B 10 mg</td>\n<td>1 tablet</td>\n<td>0-0-1</td>\n</tr>
</table>"""


def test_a_table_keeps_each_dose_beside_its_medicine():
    lines = sarvam._plain(TABLE).split("\n")
    assert lines == ["1. TAB. PARACETAMOL 650 mg · Dose: 1 tablet · When: 1-1-1",
                     "2. TAB. A & B 10 mg · Dose: 1 tablet · When: 0-0-1"]
    assert [sarvam._medicine(line, "en-IN")["when"] for line in lines] == ["Morning 1 · Midday 1 · Night 1", "Night 1"]
    assert sarvam._plain(TABLE.replace("th>", "td>")).split("\n") == lines


def test_a_table_that_came_apart_is_joined_only_when_it_is_safe():
    a, b = "TAB. A 650 mg", "TAB. B 10 mg"
    assert sarvam._join_amounts([a, "1 tablet", "1-1-1", b, "1 tablet", "0-0-1"]) == [
        f"{a} · 1 tablet · 1-1-1", f"{b} · 1 tablet · 0-0-1"]
    for unsafe in ([a, b, "1-1-1", "0-0-1"], [a, "1-1-1", b], ["1-1-1", a, "0-0-1", b]):
        assert sarvam._join_amounts(unsafe) == unsafe


@pytest.mark.parametrize("line", ["Dr. S. Rao, MBBS, MD (General Medicine)", "Medicine", "Dose", "DOSAGE:"])
def test_titles_and_headings_are_not_medicines(line):
    assert not sarvam._is_medicine(line)
