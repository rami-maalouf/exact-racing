# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2"]
# ///
"""Compare the shipped road heights with public 2026 qualifying laps."""

import argparse
import json
import subprocess
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
LAPS = {
    "spa": (
        11330,
        12,
        "2026-07-18T15:08:02.698000+00:00",
        "2026-07-18T15:09:47.059000+00:00",
    ),
    "spielberg": (
        11311,
        63,
        "2026-06-27T14:59:40.658000+00:00",
        "2026-06-27T15:00:46.771000+00:00",
    ),
    "silverstone": (
        11322,
        12,
        "2026-07-04T16:06:28.828000+00:00",
        "2026-07-04T16:07:56.939000+00:00",
    ),
    "suzuka": (
        11249,
        12,
        "2026-03-28T06:49:01.042000+00:00",
        "2026-03-28T06:50:29.820000+00:00",
    ),
    "interlagos": (
        11408,
        1,
        "2026-11-07T20:17:25.586000+00:00",
        "2026-11-07T20:18:53.056000+00:00",
    ),
    "austin": (
        11392,
        12,
        "2026-10-24T21:49:51.657000+00:00",
        "2026-10-24T21:51:25.692000+00:00",
    ),
    "montreal": (
        11287,
        63,
        "2026-05-23T20:59:11.757000+00:00",
        "2026-05-23T21:00:24.335000+00:00",
    ),
    "monza": (
        11357,
        10,
        "2026-09-05T14:59:48.672000+00:00",
        "2026-09-05T15:01:10.458000+00:00",
    ),
    "miami": (
        11276,
        12,
        "2026-05-02T20:55:34.586000+00:00",
        "2026-05-02T20:57:02.384000+00:00",
    ),
}


def positions(key, directory):
    if directory:
        return json.loads((directory / f"{key}.json").read_bytes())
    session, car, start, end = LAPS[key]
    query = urlencode(
        {
            "session_key": session,
            "driver_number": car,
            "date>": start,
            "date<": end,
        }
    )
    with urlopen("https://api.openf1.org/v1/location?" + query, timeout=30) as response:
        return json.load(response)


def match(road, sample):
    # the timing feed has its own origin and orientation. initialise from
    # distance around the lap, then align in plan only. never rescale the lap
    # or use an elevation value to choose where a sample belongs.
    distance = np.linalg.norm(np.diff(sample, axis=0), axis=1)
    progress = np.r_[0, np.cumsum(distance)]
    if progress[-1] < 0.95 * len(road) * 2:
        raise ValueError("incomplete position trace")
    target = road[np.rint(progress * len(road) / progress[-1]).astype(int) % len(road)]
    locations = cKDTree(road)
    centred = sample - sample.mean(axis=0)
    # project onto the local tangent so the two-metre station spacing
    # does not lock a partly aligned lap into a poor fit.
    tangent = np.roll(road, -1, axis=0) - np.roll(road, 1, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    for _ in range(100):
        u, _, vt = np.linalg.svd(centred.T @ (target - target.mean(axis=0)))
        aligned = centred @ (u @ vt) + target.mean(axis=0)
        _, station = locations.query(aligned)
        direction = tangent[station]
        along = np.sum((aligned - road[station]) * direction, axis=1)
        updated = road[station] + along[:, None] * direction
        if np.max(np.abs(updated - target)) < 0.001:
            break
        target = updated
    return station, along


def compare(track, rows):
    if len(rows) < 2:
        raise ValueError(f"missing position trace for {track['key']}")
    samples = np.array([[r["x"], -r["y"], r["z"]] for r in rows]) / 10
    points = track["points"]
    plan = np.array([[p["x"], p["z"]] for p in points])
    height = np.array([p["y"] for p in points])
    grade = np.array([p["grade"] for p in points])
    station, along = match(plan, samples[:, :2])
    measured = samples[:, 2]
    delta = measured - (height[station] + along * grade[station])
    # the feed and survey have different vertical origins, especially in austria.
    median, p95 = np.percentile(abs(delta - np.median(delta)), [50, 95])
    print(
        f"{track['key']}, {len(rows)} samples, game range {np.ptp(height):.1f} m, "
        f"recorded range {np.ptp(measured):.1f} m, "
        f"median absolute difference {median:.2f} m, 95th percentile {p95:.2f} m"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory",
        type=Path,
        nargs="?",
        help="read spa.json, spielberg.json and so on from here",
    )
    folder = parser.parse_args().directory
    survey = subprocess.check_output(["bun", "tools/track.mjs", "--survey"], cwd=ROOT)
    for track in json.loads(survey):
        # not every circuit has a reference lap.
        if folder or track["key"] in LAPS:
            compare(track, positions(track["key"], folder))
