#!/usr/bin/env python3
"""Generate stored fixture clips, index them with the local attribute model."""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.attributes import analyze_frame  # noqa: E402
from app.indexer import save_thumbnail  # noqa: E402

RECORDINGS = Path(os.environ.get("RECORDINGS_DIR", ROOT.parents[1] / "data" / "recordings"))
W, H, FPS, SECONDS = 240, 180, 8, 8

BG = (42, 46, 50)
SKIN = (196, 148, 112)
RED = (196, 28, 36)
BLACK = (18, 18, 20)
BLUE = (36, 72, 180)
HAT_GREEN = (28, 92, 48)
HAT_WHITE = (240, 240, 240)
LEGS = (30, 32, 40)

SCENES = [
    {
        "name": "Lobby East",
        "site": "HQ",
        "shirt": RED,
        "hat": True,
        "hat_color": HAT_WHITE,
        "start": datetime(2026, 12, 27, 1, 0, 4, tzinfo=timezone.utc),
        "appear_at": 1.0,
    },
    {
        "name": "Gate North",
        "site": "HQ",
        "shirt": BLACK,
        "hat": True,
        "hat_color": HAT_WHITE,
        "start": datetime(2026, 12, 27, 1, 0, 1, tzinfo=timezone.utc),
        "appear_at": 1.0,
    },
    {
        "name": "Yard West",
        "site": "HQ",
        "shirt": RED,
        "hat": False,
        "hat_color": None,
        "start": datetime(2026, 12, 27, 1, 0, 8, tzinfo=timezone.utc),
        "appear_at": 1.0,
    },
    {
        "name": "Dock South",
        "site": "HQ",
        "shirt": BLUE,
        "hat": True,
        "hat_color": HAT_GREEN,
        "start": datetime(2026, 12, 27, 1, 0, 12, tzinfo=timezone.utc),
        "appear_at": 1.0,
    },
]


def draw_person(frame: np.ndarray, x: int, shirt, hat: bool, hat_color=HAT_GREEN, y: int = 36) -> None:
    frame[y + 70 : y + 112, x + 12 : x + 32] = LEGS
    frame[y + 30 : y + 74, x + 8 : x + 36] = shirt
    frame[y + 12 : y + 30, x + 12 : x + 32] = SKIN
    if hat:
        frame[y : y + 16, x + 8 : x + 36] = hat_color or HAT_GREEN


def write_clip(path: Path, shirt, hat: bool, appear_at: float, hat_color=HAT_GREEN) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    frames_dir = path.parent / f".frames-{path.stem}"
    frames_dir.mkdir(exist_ok=True)
    total = FPS * SECONDS
    for i in range(total):
        t = i / FPS
        frame = np.zeros((H, W, 3), dtype=np.uint8)
        frame[:, :] = BG
        if t >= appear_at:
            x = 40 + int((t - appear_at) * 8)
            draw_person(frame, min(x, W - 50), shirt, hat, hat_color)
        Image.fromarray(frame).save(frames_dir / f"f{i:04d}.png")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-framerate",
            str(FPS),
            "-i",
            str(frames_dir / "f%04d.png"),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ],
        check=True,
    )
    for leftover in frames_dir.glob("*"):
        leftover.unlink()
    frames_dir.rmdir()


def sql_escape(value: str) -> str:
    return value.replace("'", "''")


def main() -> None:
    RECORDINGS.mkdir(parents=True, exist_ok=True)
    statements = [
        "DELETE FROM \"VisualHit\";",
        "DELETE FROM \"RecordingClip\";",
        "DELETE FROM \"Camera\" WHERE tags = 'smart-search-fixture';",
    ]
    for scene in SCENES:
        camera_id = str(uuid.uuid4())
        clip_id = str(uuid.uuid4())
        mtx = f"cam-{camera_id[:8]}"
        clip_path = RECORDINGS / camera_id / f"{clip_id}.mp4"
        write_clip(
            clip_path,
            scene["shirt"],
            scene["hat"],
            scene["appear_at"],
            scene.get("hat_color"),
        )
        statements.append(
            "INSERT INTO \"Camera\" (id, name, \"rtspUrl\", \"aiEnabled\", \"scoreThreshold\", "
            "\"mtxPath\", status, \"sourceRevision\", \"recordEnabled\", site, tags, \"createdAt\", \"updatedAt\") "
            f"VALUES ('{camera_id}', '{sql_escape(scene['name'])}', 'rtsp://127.0.0.1:8554/{mtx}', "
            f"false, 0.65, '{mtx}', 'UNKNOWN', 0, true, '{scene['site']}', 'smart-search-fixture', NOW(), NOW());"
        )
        started = scene["start"]
        ended = started + timedelta(seconds=SECONDS)
        statements.append(
            "INSERT INTO \"RecordingClip\" (id, \"cameraId\", \"startedAt\", \"endedAt\", \"durationMs\", "
            "\"filePath\", status, \"indexedAt\", \"createdAt\") VALUES ("
            f"'{clip_id}', '{camera_id}', '{started.isoformat()}', '{ended.isoformat()}', {SECONDS * 1000}, "
            f"'{sql_escape(str(clip_path))}', 'INDEXED', NOW(), NOW());"
        )
        # Sample at 2 fps using extracted frames via ffmpeg for the real model path.
        sample_dir = RECORDINGS / camera_id / f".idx-{clip_id}"
        sample_dir.mkdir(exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(clip_path),
                "-vf",
                "fps=2",
                str(sample_dir / "frame_%04d.jpg"),
            ],
            check=True,
        )
        last_sig = None
        last_offset = -10_000
        for i, frame_path in enumerate(sorted(sample_dir.glob("frame_*.jpg"))):
            offset_ms = i * 500
            rgb = np.asarray(Image.open(frame_path).convert("RGB"))
            for figure in analyze_frame(rgb):
                sig = (figure.upper_color, figure.has_hat, figure.hat_color)
                if sig == last_sig and offset_ms - last_offset < 8000:
                    continue
                last_sig = sig
                last_offset = offset_ms
                hit_id = str(uuid.uuid4())
                thumb = RECORDINGS / camera_id / "thumbs" / f"{hit_id}.jpg"
                save_thumbnail(frame_path, thumb, figure.bbox)
                observed = started + timedelta(milliseconds=offset_ms)
                markings = ",".join(figure.markings)
                statements.append(
                    "INSERT INTO \"VisualHit\" (id, \"clipId\", \"cameraId\", \"observedAt\", \"offsetMs\", "
                    "\"upperColor\", \"lowerColor\", \"hasHat\", \"hatColor\", markings, \"thumbnailPath\", \"createdAt\") VALUES ("
                    f"'{hit_id}', '{clip_id}', '{camera_id}', '{observed.isoformat()}', {offset_ms}, "
                    f"'{figure.upper_color}', {('NULL' if not figure.lower_color else repr(figure.lower_color))}, "
                    f"{'true' if figure.has_hat else 'false'}, "
                    f"{('NULL' if not figure.hat_color else repr(figure.hat_color))}, "
                    f"ARRAY[{', '.join(repr(m) for m in figure.markings)}]::text[], "
                    f"'{sql_escape(str(thumb))}', NOW());"
                )
                print(
                    f"{scene['name']}: {figure.upper_color} hat={figure.has_hat} hatColor={figure.hat_color} @{offset_ms}ms marks={markings}"
                )
        for leftover in sample_dir.glob("*"):
            leftover.unlink()
        sample_dir.rmdir()

    sql_path = RECORDINGS / "seed.sql"
    sql_path.write_text("\n".join(statements) + "\n")
    print(f"wrote {sql_path}")


if __name__ == "__main__":
    main()
