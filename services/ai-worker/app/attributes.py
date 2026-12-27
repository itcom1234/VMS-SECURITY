"""Local visual attributes from a stored frame. Not identity or biometrics."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import numpy as np
from PIL import Image

UPPER_COLORS = (
    "black",
    "white",
    "gray",
    "red",
    "orange",
    "yellow",
    "green",
    "blue",
    "brown",
)


@dataclass
class FigureHit:
    upper_color: str
    lower_color: str | None
    has_hat: bool
    markings: list[str]
    bbox: tuple[int, int, int, int]
    hat_color: str | None = None
    identity_claim: bool = False


def load_rgb(path: str) -> np.ndarray:
    image = Image.open(path).convert("RGB")
    return np.asarray(image, dtype=np.uint8)


def rgb_to_hsv(rgb: np.ndarray) -> tuple[float, float, float]:
    r, g, b = [float(x) / 255.0 for x in rgb]
    mx = max(r, g, b)
    mn = min(r, g, b)
    diff = mx - mn
    if diff == 0:
        h = 0.0
    elif mx == r:
        h = (60 * ((g - b) / diff) + 360) % 360
    elif mx == g:
        h = (60 * ((b - r) / diff) + 120) % 360
    else:
        h = (60 * ((r - g) / diff) + 240) % 360
    s = 0.0 if mx == 0 else diff / mx
    return h, s, mx


def classify_rgb(rgb: Iterable[float]) -> str:
    h, s, v = rgb_to_hsv(np.asarray(list(rgb), dtype=np.float32))
    if v < 0.18:
        return "black"
    if s < 0.16:
        if v > 0.82:
            return "white"
        return "gray"
    if h < 18 or h >= 345:
        return "red" if v > 0.28 else "brown"
    if h < 40:
        return "orange" if v > 0.45 else "brown"
    if h < 70:
        return "yellow"
    if h < 160:
        return "green"
    if h < 260:
        return "blue"
    if h < 345:
        return "red"
    return "gray"


def _median_color(pixels: np.ndarray) -> np.ndarray:
    if pixels.size == 0:
        return np.array([0, 0, 0], dtype=np.float32)
    return np.median(pixels.reshape(-1, 3), axis=0)


def _border_background(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    band = max(2, min(h, w) // 20)
    parts = [
        rgb[:band, :, :],
        rgb[-band:, :, :],
        rgb[:, :band, :],
        rgb[:, -band:, :],
    ]
    stacked = np.concatenate([p.reshape(-1, 3) for p in parts], axis=0)
    return np.median(stacked, axis=0)


def _foreground_mask(rgb: np.ndarray, background: np.ndarray, thresh: float = 38.0) -> np.ndarray:
    delta = np.linalg.norm(rgb.astype(np.float32) - background.astype(np.float32), axis=2)
    return delta >= thresh


def _connected_boxes(mask: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    boxes: list[tuple[int, int, int, int, int]] = []
    neighbors = ((1, 0), (-1, 0), (0, 1), (0, -1))
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            minx = maxx = x
            miny = maxy = y
            area = 0
            while stack:
                cy, cx = stack.pop()
                area += 1
                minx = min(minx, cx)
                maxx = max(maxx, cx)
                miny = min(miny, cy)
                maxy = max(maxy, cy)
                for dy, dx in neighbors:
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            boxes.append((minx, miny, maxx + 1, maxy + 1, area))
    return boxes


def _region(rgb: np.ndarray, box: tuple[int, int, int, int], y0: float, y1: float) -> np.ndarray:
    x0, top, x1, bot = box
    height = max(1, bot - top)
    ya = top + int(height * y0)
    yb = top + int(height * y1)
    ya = max(top, min(bot - 1, ya))
    yb = max(ya + 1, min(bot, yb))
    return rgb[ya:yb, x0:x1, :]


def _is_skin(rgb: np.ndarray) -> bool:
    h, s, v = rgb_to_hsv(rgb)
    return 5 <= h <= 40 and 0.18 <= s <= 0.72 and 0.28 <= v <= 0.95


def detect_hat(rgb: np.ndarray, box: tuple[int, int, int, int]) -> bool:
    head = _region(rgb, box, 0.0, 0.22)
    face = _region(rgb, box, 0.18, 0.36)
    if head.size == 0 or face.size == 0:
        return False
    head_color = _median_color(head)
    face_color = _median_color(face)
    if _is_skin(head_color):
        return False
    head_class = classify_rgb(head_color)
    face_class = classify_rgb(face_color)
    if head_class != face_class:
        return True
    head_v = rgb_to_hsv(head_color)[2]
    face_v = rgb_to_hsv(face_color)[2]
    return abs(head_v - face_v) > 0.18


def detect_hat_color(rgb: np.ndarray, box: tuple[int, int, int, int], has_hat: bool) -> str | None:
    if not has_hat:
        return None
    head = _region(rgb, box, 0.0, 0.22)
    if head.size == 0:
        return None
    return classify_rgb(_median_color(head))


def markings_for(upper_color: str, has_hat: bool, torso: np.ndarray) -> list[str]:
    marks: list[str] = []
    if has_hat:
        marks.append("hat")
    if upper_color in {"black", "gray", "blue", "brown"}:
        marks.append("dark_upper")
    if upper_color in {"white", "yellow", "orange"}:
        marks.append("light_upper")
    if torso.size:
        color = _median_color(torso)
        h, s, v = rgb_to_hsv(color)
        if upper_color in {"yellow", "orange"} and s > 0.45 and v > 0.45:
            marks.append("hi_vis")
    return marks


def analyze_frame(rgb: np.ndarray) -> list[FigureHit]:
    if rgb.ndim != 3 or rgb.shape[2] != 3:
        raise ValueError("expected HxWx3 RGB frame")
    background = _border_background(rgb)
    mask = _foreground_mask(rgb, background)
    h, w = mask.shape
    min_area = max(40, int(h * w * 0.012))
    hits: list[FigureHit] = []
    for x0, y0, x1, y1, area in _connected_boxes(mask):
        bw, bh = x1 - x0, y1 - y0
        if area < min_area or bh < 16 or bw < 6:
            continue
        aspect = bh / max(1, bw)
        if aspect < 1.05 or aspect > 5.0:
            continue
        box = (x0, y0, x1, y1)
        torso = _region(rgb, box, 0.32, 0.62)
        legs = _region(rgb, box, 0.68, 0.95)
        upper = classify_rgb(_median_color(torso))
        lower = classify_rgb(_median_color(legs)) if legs.size else None
        has_hat = detect_hat(rgb, box)
        hits.append(
            FigureHit(
                upper_color=upper,
                lower_color=lower,
                has_hat=has_hat,
                hat_color=detect_hat_color(rgb, box, has_hat),
                markings=markings_for(upper, has_hat, torso),
                bbox=box,
                identity_claim=False,
            )
        )
    hits.sort(key=lambda item: item.bbox[0])
    return hits


def analyze_image(path: str) -> list[FigureHit]:
    return analyze_frame(load_rgb(path))
