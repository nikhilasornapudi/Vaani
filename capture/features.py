"""Turn a recorded sign into a fixed-length list of numbers.

A frame is {"t": ms, "hands": [21 points, ...], "pose": 9 points or null}.
Points are [x, y, z], with x already multiplied by the video's aspect ratio.
Pose order: nose, mouth left, mouth right, shoulder L, shoulder R, elbow L,
elbow R, wrist L, wrist R.
"""

import numpy as np

STEPS = 12
HAND_SIZE = 1 + 2 + 63  # visible, wrist position, hand shape
FRAME_SIZE = 2 * HAND_SIZE + 4  # two hands and two elbows
SIZE = STEPS * FRAME_SIZE


def to_arrays(frames):
    """Return times (n), hands (n, 2, 21, 3) and pose (n, 9, 3); NaN = not seen."""
    n = len(frames)
    if not 2 <= n <= 600:
        raise ValueError("The sign was too short or too long.")
    times = np.array([f["t"] for f in frames], dtype=float)
    hands = np.full((n, 2, 21, 3), np.nan)
    pose = np.full((n, 9, 3), np.nan)
    for i, frame in enumerate(frames):
        if frame.get("pose"):
            pose[i] = np.asarray(frame["pose"], dtype=float).reshape(9, 3)
    if np.isnan(pose[:, 0, 0]).all():
        raise ValueError("Your shoulders need to be in view.")
    middle = np.nanmedian(pose, axis=0)

    for i, frame in enumerate(frames):
        seen = [np.asarray(h, dtype=float).reshape(21, 3) for h in frame.get("hands", [])[:2]]
        if not seen:
            continue
        wrists = (middle if np.isnan(pose[i, 0, 0]) else pose[i])[7:9, :2]
        # Match hands to arms by position: left/right labels flicker.
        cost = [[np.linalg.norm(h[0, :2] - w) for w in wrists] for h in seen]
        if len(seen) == 1:
            hands[i, int(np.argmin(cost[0]))] = seen[0]
        else:
            straight = cost[0][0] + cost[1][1] <= cost[0][1] + cost[1][0]
            hands[i] = seen if straight else seen[::-1]
    if not (np.isfinite(times).all() and (np.diff(times) >= 0).all()):
        raise ValueError("Bad frame times.")
    return times, hands, pose


def _resample(times, values, targets):
    """Interpolate over time, skipping frames where the value is missing."""
    ok = ~np.isnan(values[:, 0])
    if not ok.any():
        return np.zeros((len(targets), values.shape[1]))
    return np.stack(
        [np.interp(targets, times[ok], column) for column in values[ok].T], axis=1
    )


def from_arrays(times, hands, pose):
    middle = np.nanmedian(pose, axis=0)
    origin = middle[3:5, :2].mean(axis=0)
    scale = np.linalg.norm(middle[3, :2] - middle[4, :2])
    if scale < 1e-3:
        raise ValueError("Face the camera so both shoulders are in view.")
    targets = np.linspace(times[0], times[-1], STEPS)

    parts = []
    for side in range(2):
        hand = hands[:, side]
        visible = (~np.isnan(hand[:, 0, 0])).astype(float)[:, None]
        wrist = (hand[:, 0, :2] - origin) / scale
        size = np.linalg.norm(hand[:, 9] - hand[:, 0], axis=1)
        size = np.where(size < 1e-6, np.nan, size)[:, None, None]
        shape = ((hand - hand[:, :1]) / size).reshape(len(hand), -1)
        parts += [_resample(times, v, targets) for v in (visible, wrist, shape)]
    elbows = ((pose[:, 5:7, :2] - origin) / scale).reshape(len(pose), -1)
    parts.append(_resample(times, elbows, targets))
    return np.nan_to_num(np.concatenate(parts, axis=1)).ravel()


def features(frames):
    return from_arrays(*to_arrays(frames))
