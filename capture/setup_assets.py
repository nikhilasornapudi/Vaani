"""Download the hand and body tracking files the browser needs.

    python -m capture.setup_assets

Files go in app/static/vendor, which Git ignores. After this, tracking works
without internet access.
"""

import hashlib
import io
import tarfile
from pathlib import Path

import httpx

VENDOR = Path(__file__).resolve().parent.parent / "app" / "static" / "vendor"
MODELS = "https://storage.googleapis.com/mediapipe-models"
BUNDLE = (
    "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.5.0.tgz",
    "a7c5ae711487d0d68b30d8d725d8fd468f89b3573a80d37d22879cab57db1350",
)
MODEL_FILES = {
    "hand_landmarker.task": (
        f"{MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
    ),
    "pose_landmarker_lite.task": (
        f"{MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
    ),
}


def ready():
    names = ["vision_bundle.mjs", "wasm/vision_wasm_internal.wasm", *MODEL_FILES]
    return all((VENDOR / name).exists() for name in names)


def _download(url, sha256):
    print("Downloading", url.rsplit("/", 1)[-1])
    response = httpx.get(url, timeout=180, follow_redirects=True)
    response.raise_for_status()
    if hashlib.sha256(response.content).hexdigest() != sha256:
        raise SystemExit(f"{url} is not the file we expected, so it was not saved.")
    return response.content


def main():
    if ready():
        print("Tracking files are already in place.")
        return
    (VENDOR / "wasm").mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(_download(*BUNDLE))) as archive:
        for member in archive:
            name = member.name.removeprefix("package/")
            if member.isfile() and (
                name in ("vision_bundle.mjs", "LICENSE")
                or name.startswith("wasm/vision_wasm") and name.count("/") == 1
            ):
                (VENDOR / name).write_bytes(archive.extractfile(member).read())
    for name, source in MODEL_FILES.items():
        (VENDOR / name).write_bytes(_download(*source))
    print("Done.")


if __name__ == "__main__":
    main()
