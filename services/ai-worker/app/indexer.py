"""Index stored clips into visual attribute hits. Local only; not identity."""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

import httpx
from PIL import Image

from app.attributes import analyze_frame, load_rgb

API_URL = os.environ.get("API_INTERNAL_URL", "http://localhost:3001")
WORKER_KEY = os.environ.get("WORKER_API_KEY", "dev-worker-key-change-me")
SAMPLE_FPS = float(os.environ.get("INDEX_SAMPLE_FPS", "2"))


def extract_frames(video: str, dest: Path) -> list[tuple[int, Path]]:
    dest.mkdir(parents=True, exist_ok=True)
    pattern = str(dest / "frame_%04d.jpg")
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            video,
            "-vf",
            f"fps={SAMPLE_FPS}",
            pattern,
        ],
        check=True,
    )
    frames = sorted(dest.glob("frame_*.jpg"))
    step_ms = int(1000 / SAMPLE_FPS)
    return [(i * step_ms, path) for i, path in enumerate(frames)]


def save_thumbnail(src: Path, dest: Path, bbox: tuple[int, int, int, int]) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    image = Image.open(src).convert("RGB")
    x0, y0, x1, y1 = bbox
    pad = 8
    crop = image.crop(
        (
            max(0, x0 - pad),
            max(0, y0 - pad),
            min(image.width, x1 + pad),
            min(image.height, y1 + pad),
        )
    )
    crop = crop.resize((max(96, crop.width * 3), max(160, crop.height * 3)), Image.NEAREST)
    crop.save(dest, "JPEG", quality=85)


def index_clip(clip: dict) -> dict:
    video = clip["filePath"]
    camera_id = clip["cameraId"]
    clip_id = clip["id"]
    recordings = Path(os.environ.get("RECORDINGS_DIR", "data/recordings"))
    hits = []
    with tempfile.TemporaryDirectory() as tmp:
        frames = extract_frames(video, Path(tmp))
        duration_ms = frames[-1][0] + int(1000 / SAMPLE_FPS) if frames else 0
        last_sig = None
        last_offset = -10_000
        for offset_ms, frame_path in frames:
            figures = analyze_frame(load_rgb(str(frame_path)))
            for figure in figures:
                sig = (figure.upper_color, figure.has_hat, figure.hat_color)
                if sig == last_sig and offset_ms - last_offset < 8000:
                    continue
                last_sig = sig
                last_offset = offset_ms
                thumb = recordings / camera_id / "thumbs" / f"{clip_id}-{offset_ms}.jpg"
                save_thumbnail(frame_path, thumb, figure.bbox)
                hits.append(
                    {
                        "offsetMs": offset_ms,
                        "upperColor": figure.upper_color,
                        "lowerColor": figure.lower_color,
                        "hasHat": figure.has_hat,
                        "hatColor": figure.hat_color,
                        "markings": figure.markings,
                        "thumbnailPath": str(thumb),
                        "bbox": {
                            "x0": figure.bbox[0],
                            "y0": figure.bbox[1],
                            "x1": figure.bbox[2],
                            "y1": figure.bbox[3],
                        },
                    }
                )
    return {"hits": hits, "durationMs": duration_ms}


async def poll_and_index(client: httpx.AsyncClient) -> None:
    headers = {"X-Worker-Key": WORKER_KEY}
    try:
        res = await client.get(f"{API_URL}/worker/clips/pending", headers=headers, timeout=15)
        res.raise_for_status()
        clips = res.json()
    except Exception as exc:
        print(f"[indexer] pending fetch failed: {exc}")
        return
    for clip in clips:
        try:
            payload = index_clip(clip)
            posted = await client.post(
                f"{API_URL}/worker/clips/{clip['id']}/index",
                headers=headers,
                json=payload,
                timeout=30,
            )
            posted.raise_for_status()
            print(f"[indexer] {clip['id']}: {len(payload['hits'])} visual hits")
        except Exception as exc:
            print(f"[indexer] clip {clip.get('id')} failed: {exc}")
