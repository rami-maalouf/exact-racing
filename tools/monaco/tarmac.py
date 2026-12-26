# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow", "scipy>=1.14,<2"]
# ///
"""The wear of the streets of Monaco, for the road shader: uv run tools/monaco/tarmac.py

The air photograph shows these streets under traffic, trees and shade, so the rubber and the dust come from the way that
the cars drive, as for Costa Aurelia. On top of them lie the cuts of a town: trenches of pipes along and across the road,
each filled with younger asphalt."""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tarmac import ALONG, D, driven, save, stations  # noqa: E402

tone = driven(stations("monaco"))
s = np.arange(len(tone)) / ALONG
dice = np.random.default_rng(29)
for start in dice.uniform(0, s[-1], 46):
    long, across, wide = dice.uniform(12, 90), dice.uniform(-4, 4), dice.uniform(0.35, 0.6)
    on = ((s - start) % s[-1] < long)[:, None] & (abs(D - across) < wide)
    tone[on] *= dice.uniform(0.7, 0.86)
for start in dice.uniform(0, s[-1], 60):
    tone[(s - start) % s[-1] < dice.uniform(0.4, 1.1)] *= dice.uniform(0.74, 0.9)
save("monaco", tone)
