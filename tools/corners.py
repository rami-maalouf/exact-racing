"""Replay public steering and pedal recordings on a dry, level skidpad."""

import argparse
import csv
import io
import json
import math
import subprocess
import sys
from itertools import pairwise
from pathlib import Path
from statistics import median
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://pyfytelemetryf1.github.io/demo/sample-data/csv/"


def rows(name, folder):
    if folder:
        data = (folder / name).read_bytes()
    else:
        with urlopen(SOURCE + name, timeout=30) as response:
            data = response.read()
    return csv.DictReader(io.StringIO(data.decode("utf-8-sig")))


def direction_change(positions):
    points = [tuple(map(float, p.split(";"))) for p in positions.split("|")]
    bearings = [math.atan2(z1 - z, x1 - x) for (x, z), (x1, z1) in pairwise(points)]
    return math.degrees(
        sum(math.remainder(b - a, math.tau) for a, b in pairwise(bearings))
    )


def corners(track, assists, folder):
    laps = set()
    for lap in rows(f"{track}_laps.csv", folder):
        skip = (
            "is_first_lap",
            "is_inlap",
            "is_outlap",
            "is_safety_car",
            "flashback_occurred",
            "damage_any",
        )
        if any(lap[k] != "False" for k in skip):
            continue
        if lap["is_complete"] == lap["lap_valid"] == "True":
            assert lap["car_reg_year"] == "2025"
            assert (lap["assists_tc"], lap["assists_abs"]) == assists
            laps.add(lap["lap_id"])

    for turn in rows(f"{track}_turns.csv", folder):
        if turn["lap_id"] not in laps or turn["turn_number"] == "RaceStart":
            continue
        if any(
            int(turn[k])
            for k in (
                "collision_events",
                "corner_cutting_events",
                "time_penalties_received_sec",
            )
        ):
            continue
        fields = (
            "series_times",
            "speeds",
            "gears",
            "wheel_angles",
            "brakes",
            "throttles",
        )
        series = [list(map(float, turn["turn_" + f].split("|"))) for f in fields]
        if any(len(s) != 20 or not all(map(math.isfinite, s)) for s in series):
            continue
        times, speeds, gears, wheels, brakes, gas = series
        if not all(10 <= b - a <= 500 for a, b in pairwise(times)):
            continue
        # a nearly straight entry avoids guessing existing yaw and tyre slip.
        if speeds[0] < 120 or abs(wheels[0]) > 0.012 or max(brakes) < 40:
            continue
        if max(gas[brakes.index(max(brakes)) :]) < 20:
            continue
        angle = direction_change(turn["turn_positions"])
        if abs(angle) < 30:
            continue
        samples = ["formula", speeds[0], gears[0]]
        for t, wheel, brake, throttle in zip(times, wheels, brakes, gas, strict=True):
            samples.extend(((t - times[0]) / 1000, wheel, (throttle - brake) / 100))
        yield " ".join(map(str, samples)), min(speeds), angle


def gt_inputs(folder):
    # this prototype and vector gt have different performance. use its input
    # changes as a stress test, without using its speeds as tuning targets.
    import pyarrow.parquet as pq

    surfaces = ["surface_" + wheel for wheel in ("fl", "fr", "rl", "rr")]
    fields = [
        "packet_id",
        "speed_kmh",
        "steer_angle_l",
        "steer_angle_r",
        "throttle",
        "brake",
        *surfaces,
    ]
    for lap in range(1, 16):
        data = pq.read_table(
            folder / f"lap_{lap:03d}.parquet", columns=fields
        ).to_pylist()
        for frame in data:
            # interpret the two front angles as radians, positive to the left.
            frame["angle"] = -(frame["steer_angle_l"] + frame["steer_angle_r"]) / 2
        next_start = 30
        for i in range(30, len(data) - 360):
            frame = data[i]
            if (
                i < next_start
                or frame["speed_kmh"] < 120
                or abs(frame["angle"]) > 0.015
            ):
                continue
            # first 20% brake crossing after half a second below it.
            if frame["brake"] < 51 or any(f["brake"] >= 51 for f in data[i - 30 : i]):
                continue
            window = data[i : i + 361]
            if any(
                f["packet_id"] != frame["packet_id"] + j for j, f in enumerate(window)
            ):
                continue
            if any(f[k] not in ("tarmac", "curb") for f in window for k in surfaces):
                continue
            if (
                max(f["brake"] for f in window[:60]) < 128
                or max(f["throttle"] for f in window[60:]) < 51
            ):
                continue
            if max(abs(f["angle"]) for f in window) < 0.05:
                continue
            samples = [frame["speed_kmh"]]
            for j, f in enumerate(window):
                samples.extend((j / 60, f["angle"], (f["throttle"] - f["brake"]) / 255))
            next_start = i + len(window)
            yield frame["speed_kmh"], " ".join(map(str, samples))


def replay_gt(folder):
    cases = list(gt_inputs(folder))
    replay("Vector GT", [f"vector {data}" for _, data in cases])
    # use the garage limits and drop impossible entries instead of slowing
    # the recording or changing the timing of the steering and pedals.
    cars = subprocess.check_output(
        [
            "bun",
            "-e",
            'import {roadCars} from "./deck/models.js"; console.log(JSON.stringify(roadCars))',
        ],
        cwd=ROOT,
    )
    for car in json.loads(cars):
        replay(
            car["label"],
            [f"{car['id']} {data}" for speed, data in cases if speed <= car["top"]],
        )


def replay(label, commands):
    if not commands:
        raise ValueError(f"no usable {label} corners")
    result = subprocess.run(
        [
            "cargo",
            "test",
            "--offline",
            "--locked",
            "-p",
            "exact-racing-logic",
            "--lib",
            "vehicle::tests::replay_recorded_corners",
            "--",
            "--ignored",
            "--exact",
            "--nocapture",
        ],
        cwd=ROOT / ".shells",
        input="\n".join(commands) + "\n",
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    )
    runs = [
        tuple(map(float, s.split()[1:]))
        for s in result.stdout.splitlines()
        if s.startswith("corner ")
    ]
    if len(runs) != len(commands):
        raise RuntimeError(f"{len(runs)} results for {len(commands)} inputs")
    print(f"{label} ({len(runs)} sequences)")
    print(f"  peak sideslip                   {max(r[2] for r in runs):.2f} degrees")
    print(f"  median steering demand clipped  {median(r[3] for r in runs):.1f}%")
    return runs


def compare(track, assists, folder):
    cases = list(corners(track, assists, folder))
    runs = replay(track, [row for row, _, _ in cases])
    differences, deviations = [], []
    for (_, speed, turn), (minimum, angle, _, _) in zip(cases, runs, strict=True):
        differences.append(minimum - speed)
        deviations.append(abs(angle - turn))
    print(f"  median minimum speed difference {median(differences):+.2f} km/h")
    print(f"  median absolute speed error     {median(map(abs, differences)):.2f} km/h")
    print(f"  median absolute turn error      {median(deviations):.2f} degrees")


if __name__ == "__main__":
    if not (ROOT / ".shells" / "logic" / "Cargo.toml").exists():
        sys.exit("Run bun run test once to prepare the SDK workspace.")
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--pyfy", type=Path, help="read the four sample CSVs locally")
    mode.add_argument(
        "--gt7", type=Path, help="use the 962 C data/laps directory instead"
    )
    args = parser.parse_args()
    if args.gt7:
        replay_gt(args.gt7)
    else:
        compare("baku", ("1", "1"), args.pyfy)
        compare("abudhabi", ("0", "0"), args.pyfy)
