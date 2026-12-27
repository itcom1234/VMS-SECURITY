"""Model tests: synthetic frames, not search fixtures."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.attributes import analyze_frame, classify_rgb  # noqa: E402


BG = (42, 46, 50)
SKIN = (196, 148, 112)
RED = (196, 28, 36)
BLACK = (18, 18, 20)
BLUE = (36, 72, 180)
HAT = (28, 92, 48)
WHITE_HAT = (240, 240, 240)


def blank(h=160, w=120) -> np.ndarray:
    frame = np.zeros((h, w, 3), dtype=np.uint8)
    frame[:, :] = BG
    return frame


def draw_person(
    frame: np.ndarray,
    x: int,
    shirt: tuple[int, int, int],
    hat: bool,
    y: int = 28,
) -> None:
    # legs
    frame[y + 70 : y + 108, x + 10 : x + 28] = (30, 32, 40)
    # torso
    frame[y + 28 : y + 72, x + 6 : x + 32] = shirt
    # head
    frame[y + 10 : y + 28, x + 10 : x + 28] = SKIN
    if hat:
        color = hat if isinstance(hat, tuple) else HAT
        frame[y : y + 14, x + 6 : x + 32] = color


class AttributeModelTests(unittest.TestCase):
    def test_classify_named_clothing_colors(self):
        self.assertEqual(classify_rgb(RED), "red")
        self.assertEqual(classify_rgb(BLACK), "black")
        self.assertEqual(classify_rgb(BLUE), "blue")
        self.assertEqual(classify_rgb((240, 240, 240)), "white")

    def test_red_shirt_and_hat(self):
        frame = blank()
        draw_person(frame, 40, RED, hat=True)
        hits = analyze_frame(frame)
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0].upper_color, "red")
        self.assertTrue(hits[0].has_hat)
        self.assertEqual(hits[0].hat_color, "green")
        self.assertIn("hat", hits[0].markings)
        self.assertFalse(hits[0].identity_claim)

    def test_black_shirt_without_hat(self):
        frame = blank()
        draw_person(frame, 40, BLACK, hat=False)
        hits = analyze_frame(frame)
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0].upper_color, "black")
        self.assertFalse(hits[0].has_hat)
        self.assertIsNone(hits[0].hat_color)
        self.assertIn("dark_upper", hits[0].markings)
        self.assertFalse(hits[0].identity_claim)

    def test_white_hat_color(self):
        frame = blank()
        draw_person(frame, 40, RED, hat=WHITE_HAT)
        hits = analyze_frame(frame)
        self.assertEqual(len(hits), 1)
        self.assertTrue(hits[0].has_hat)
        self.assertEqual(hits[0].hat_color, "white")
        self.assertFalse(hits[0].identity_claim)

    def test_two_figures_keep_separate_attributes(self):
        frame = blank(w=180)
        draw_person(frame, 20, RED, hat=True)
        draw_person(frame, 110, BLUE, hat=False)
        hits = analyze_frame(frame)
        colors = sorted(hit.upper_color for hit in hits)
        self.assertEqual(colors, ["blue", "red"])
        hats = {hit.upper_color: hit.has_hat for hit in hits}
        self.assertTrue(hats["red"])
        self.assertFalse(hats["blue"])


if __name__ == "__main__":
    unittest.main()
