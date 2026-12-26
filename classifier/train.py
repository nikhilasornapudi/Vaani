"""Train the phrase classifier on everything in recordings/.

    python -m classifier.train          train and print the score
    python -m classifier.train --log    also add a row to results.md
"""

import argparse
import json
from collections import Counter
from datetime import date

import joblib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import LeaveOneGroupOut, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler

from capture.features import from_arrays, to_arrays
from data import store
from data.phrases import ROOT

ARTIFACTS = ROOT / "artifacts"
MIN_SAMPLES = 5
COPIES = 6


class NotEnoughData(ValueError):
    pass


def _clip(x):
    return np.clip(x, -5, 5)


def new_model():
    return make_pipeline(
        StandardScaler(), FunctionTransformer(_clip), LogisticRegression(alpha=20, max_iter=3000)
    )


def vary(times, hands, pose, rng):
    """Make a slightly different copy: mirrored, tilted, or signed at another pace."""
    hands, pose = hands.copy(), pose.copy()
    if rng.random() < 0.5:  # so left- and right-handed signers both work
        hands[..., 0] *= -1
        pose[..., 0] *= -1
        hands = hands[:, ::-1]
        pose = pose[:, [0, 2, 1, 4, 3, 6, 5, 8, 7]]
    angle = rng.normal(0, 0.08)
    turn = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
    hands[..., :2] = hands[..., :2] @ turn
    pose[..., :2] = pose[..., :2] @ turn
    hands += rng.normal(0, 0.002, hands.shape)
    span = max(times[-1] - times[0], 1)
    warped = ((times - times[0]) / span) ** np.exp(rng.normal(0, 0.15))
    return warped * span, hands, pose


def build(samples, augment, seed=0):
    rng = np.random.default_rng(seed)
    x, y = [], []
    for sample in samples:
        arrays = to_arrays(sample["frames"])
        x.append(from_arrays(*arrays))
        y.append(sample["phrase"])
        for _ in range(COPIES if augment else 0):
            x.append(from_arrays(*vary(*arrays, rng)))
            y.append(sample["phrase"])
    return np.array(x), np.array(y)


def evaluate(samples):
    """Score on held-out samples. Copies are only ever made of training samples."""
    labels = np.array([s["phrase"] for s in samples])
    signers = np.array([s["signer"] for s in samples])
    if len(set(signers)) > 1:
        method = "each signer held out in turn"
        splits = LeaveOneGroupOut().split(labels, labels, signers)
    else:
        method = "5-fold on one signer; expect lower scores for other people"
        splits = StratifiedKFold(5, shuffle=True, random_state=0).split(labels, labels)
    guesses = np.empty(len(labels), dtype=object)
    for train_rows, test_rows in splits:
        x, y = build([samples[i] for i in train_rows], augment=True)
        if len(set(y)) < 2:
            raise NotEnoughData("Each signer needs to record at least two phrases.")
        test_x, _ = build([samples[i] for i in test_rows], augment=False)
        guesses[test_rows] = new_model().fit(x, y).predict(test_x)
    mistakes = Counter((a, b) for a, b in zip(labels, guesses) if a != b)
    return {
        "accuracy": float((guesses == labels).mean()),
        "method": method,
        "samples": len(labels),
        "phrases": len(set(labels)),
        "signers": len(set(signers)),
        "mistakes": [{"sign": a, "read_as": b, "times": n} for (a, b), n in mistakes.most_common(10)],
    }


def train(recordings=None, artifacts=None):
    samples = store.load(recordings)
    totals = Counter(s["phrase"] for s in samples)
    kept = {p for p, n in totals.items() if n >= MIN_SAMPLES}
    if len(kept) < 2:
        raise NotEnoughData(f"Record at least {MIN_SAMPLES} samples each of two phrases first.")
    samples = [s for s in samples if s["phrase"] in kept]
    report = evaluate(samples)
    report["skipped"] = sorted(set(totals) - kept)
    model = new_model().fit(*build(samples, augment=True))
    folder = artifacts or ARTIFACTS
    folder.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, folder / "model.joblib")
    (folder / "report.json").write_text(json.dumps(report, indent=2))
    return report


def main():
    parser = argparse.ArgumentParser(description="Train the phrase classifier.")
    parser.add_argument("--log", action="store_true", help="add a row to results.md")
    args = parser.parse_args()
    try:
        report = train()
    except NotEnoughData as error:
        raise SystemExit(str(error))
    print(json.dumps(report, indent=2))
    if args.log:
        row = (
            f"| {date.today()} | Phrase classifier, {report['phrases']} classes "
            f"| {report['samples']} samples, {report['signers']} signer(s) "
            f"| {report['accuracy']:.1%} accuracy | {report['method']} |\n"
        )
        with open(ROOT / "results.md", "a", encoding="utf-8") as file:
            file.write(row)


if __name__ == "__main__":
    main()
