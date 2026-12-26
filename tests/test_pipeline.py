import numpy as np
import pytest

from capture.features import SIZE, features


def record(client, sign, samples=8, signers=("one", "two")):
    rng = np.random.default_rng(1)
    for kind, phrase in enumerate(["help", "water", "_other"], start=1):
        for i in range(samples):
            body = {"phrase": phrase, "signer": signers[i % len(signers)], "frames": sign(kind, rng)}
            assert client.post("/api/samples", json=body).status_code == 200


def test_features_ignore_position_and_distance(sign):
    frames = sign(1, np.random.default_rng(0))
    moved = [
        {
            "t": f["t"],
            "hands": (np.array(f["hands"]) * 0.6 + [0.2, 0.1, 0]).tolist(),
            "pose": (np.array(f["pose"]) * 0.6 + [0.2, 0.1, 0]).tolist(),
        }
        for f in frames
    ]
    assert features(frames).shape == (SIZE,)
    np.testing.assert_allclose(features(frames), features(moved), atol=1e-6)


def test_record_train_predict(client, sign):
    assert client.post("/api/predict", json={"frames": []}).status_code == 400
    record(client, sign)
    report = client.post("/api/train").get_json()
    assert report["samples"] == 24
    assert report["method"].startswith("each signer")
    rng = np.random.default_rng(9)
    water = client.post("/api/predict", json={"frames": sign(2, rng)}).get_json()
    assert water["accepted"] and water["top"][0]["id"] == "water"
    other = client.post("/api/predict", json={"frames": sign(3, rng)}).get_json()
    assert not other["accepted"]


def test_undo_and_bad_samples(client, sign):
    record(client, sign, samples=1)
    assert client.delete("/api/samples/last").get_json()["counts"]["_other"] == 0
    frames = sign(1, np.random.default_rng(0))
    for body in (
        {"phrase": "../x", "signer": "a", "frames": frames},
        {"phrase": "help", "signer": "../a", "frames": frames},
        {"phrase": "help", "signer": "a", "frames": [{"t": 0, "hands": [], "pose": None}] * 5},
        {"phrase": "help"},
    ):
        assert client.post("/api/samples", json=body).status_code == 400


def test_training_needs_data(client):
    response = client.post("/api/train")
    assert response.status_code == 400
    assert "at least 5" in response.get_json()["error"]


@pytest.mark.parametrize("path", ["/", "/record", "/api/config"])
def test_pages(client, path):
    assert client.get(path).status_code == 200


def test_other_sites_are_refused(client):
    assert client.post("/api/train", headers={"Origin": "https://example.com"}).status_code == 403
