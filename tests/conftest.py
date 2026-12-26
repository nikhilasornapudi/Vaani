import numpy as np
import pytest


def fake_sign(kind, rng, frames=30):
    """A made-up moving hand. For checking the code only, never for scores."""
    pose = np.array([
        [0.67, 0.25, 0], [0.70, 0.30, 0], [0.64, 0.30, 0], [0.85, 0.5, 0], [0.49, 0.5, 0],
        [0.95, 0.75, 0], [0.39, 0.75, 0], [0.95, 0.95, 0], [0.45, 0.5, 0],
    ])
    shape = np.random.default_rng(kind).normal(0, 0.03, (21, 3))
    shape[0] = 0
    out = []
    for i in range(frames):
        angle = 2 * np.pi * i / frames
        path = [0.1 * np.cos(angle * kind), 0.1 * np.sin(angle), 0]
        body = pose + rng.normal(0, 0.003, pose.shape)
        body[8] += path
        hand = body[8] + shape + rng.normal(0, 0.003, shape.shape)
        out.append({"t": i * 33, "hands": [hand.tolist()], "pose": body.tolist()})
    return out


@pytest.fixture
def sign():
    return fake_sign


@pytest.fixture
def client(tmp_path, monkeypatch):
    from app import server
    from classifier import predict, train
    from data import store
    from voice import sarvam

    monkeypatch.setattr(store, "RECORDINGS", tmp_path / "recordings")
    monkeypatch.setattr(train, "ARTIFACTS", tmp_path / "artifacts")
    monkeypatch.setattr(predict, "ARTIFACTS", tmp_path / "artifacts")
    monkeypatch.setattr(sarvam, "AUDIO", tmp_path / "audio")
    monkeypatch.setattr(sarvam, "TRANSLATIONS", tmp_path / "translations.json")
    server._saved.clear()
    return server.app.test_client()
