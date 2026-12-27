# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "casadi==3.8.2", "scipy>=1.14,<2"]
# ///
"""Bake dry racing paths. Run uv run tools/apex.py [spa|spielberg|...], then bun tools/track.mjs."""

import json
import subprocess
import sys
from pathlib import Path

import casadi as ca
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as gauss

ROOT = Path(__file__).resolve().parents[1]

# the drivers of these cars cannot brake as hard in a turn as the point mass
# does. with this share of its grip the line keeps braking and turning apart.
TRAIL = {
    "aurelia": {"vector": 0.6, "formula": 0.8, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
    "silverstone": {"vector": 0.6, "g63": 0.6},
    "suzuka": {"vector": 0.6, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
    "austin": {"vector": 0.6, "formula": 0.8, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
    "montreal": {"vector": 0.6, "formula": 0.8, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
    "monza": {"vector": 0.6, "formula": 0.8, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
    "miami": {"vector": 0.6, "formula": 0.8, "gt3": 0.6, "touring": 0.6, "m3": 0.6, "g63": 0.6},
}
# a line that changes its curve more calmly costs a little time and leaves a driver room for an error.
FLOW = {
    # twenty bends in 2.4 km leave no straight that lasts, so the cars turn, brake and turn again all the time.
    "aurelia": 10,
    # maggotts, becketts and chapel turn a car five times in 700 m. it costs 0.3 s a lap.
    "silverstone": 12,
    # at turn 8 and in 130r the cars turn in at speed, without a brake before it.
    "suzuka": 10,
    # turns 3 to 6 change the side four times in 450 m.
    "austin": 10,
    # the chicanes turn a car twice within 60 m.
    "montreal": 12,
    # two chicanes turn a car twice within 50 m.
    "monza": 12,
    # the chicane below the motorway turns a car three times within 130 m.
    "miami": 12,
}
# a tall car rolls before it turns. this many metres more stay free at both edges of the road.
ROOM = {
    # two cars drive side by side through every bend here, so the outer one needs a part of the road beside the line.
    "aurelia": {"vector": 0.5, "formula": 0.5, "gt3": 0.5, "touring": 0.5, "m3": 0.5, "g63": 1},
    "suzuka": {"g63": 1.2},
    # the bump behind turn 5 lifts the car, and it runs 0.1 m wide there.
    "austin": {"formula": 0.3, "g63": 1.2},
    "monza": {"g63": 1.2},
    # the walls stand close behind the lines, so the fast and the tall car keep more of the road free.
    "miami": {"formula": 0.5, "g63": 0.6},
    # an elite driver ran wide here: in the last bend but one, and at a wall after sainte devote.
    "spielberg": {"jackson-storm": 1.6},
    "monaco": {"mcqueen": 0.8},
}
# a part of the road only: from and to along the lap, and how far to the left and to the right.
LANES = {
    "suzuka": [
        # the white line of the pit exit. before it the line passes left of the last place on the grid, where a car can stand.
        (215, 610, -20, -1.6),
        # the exits of turn 8, turn 9 and 130r. gravel or grass begins behind the kerb there, so the line keeps off the kerb.
        (2318, 2400, -3.4, 20),
        (2480, 2560, -3.4, 20),
        (5020, 5175, -20, 3.4),
    ],
    # the line passes left of the last place on the grid, where a car can stand.
    "austin": [(225, 305, -20, -1)],
    "montreal": [(4290, 4346, -20, -1.6)],
    # the exit of turn 5 keeps off the kerb too, because gravel begins behind it.
    "monza": [(240, 312, -20, -1), (2196, 2290, -3.4, 20)],
}
# las vegas brakes in long bends. a path that turns less under the brakes leaves force
# for a car that must slow down behind another one.
SPLIT = {"vegas": 0.06}


def periodic(x, y, u):
    return CubicSpline(np.r_[x, 1], np.r_[y, y[0]], bc_type="periodic")(u)


# the offline solve estimates lap time with a point mass and a friction
# circle. only lateral offsets survive. the game computes actual speeds,
# braking and throttle with its current axle and powertrain model.
def trajectory(raw, model, cars, street=False, trail=1, flow=1, room=0, lanes=(), split=0):
    formula = model == "formula"
    car = cars.get(model)
    # behind the line of a street there is a barrier and no kerb that forgives.
    spacing, apex, margin = 4, 0.65, (1.6 if street else 1.25) + room
    N = len(raw)
    n = round(N * 2 / spacing)
    xs = np.arange(N) / N
    x = np.arange(n) / n

    def sample(a):
        return np.interp(x, xs, a, period=1)

    def road(k):
        return np.array([row[k] for row in raw])

    def param(k):
        return ca.DM(sample(road(k)))

    width = road("half") - margin

    def bound(way):
        side = np.array([row[way]["kerb"] for row in raw])
        # keep the outer ribs and any gravel beyond them clear on a dry lap.
        usable = np.minimum(1, side / 1.25)
        return sample(width + apex * gauss(usable, 3, mode="wrap"))

    lo, hi = -bound("left"), bound("right")
    if street:
        # with the barrier at the edge of the road, the corners of a turning car need room on the outside of each bend.
        swing = 6 * sample(gauss(road("bend"), 6, mode="wrap"))
        lo, hi = lo + np.maximum(swing, 0), hi + np.minimum(swing, 0)
    for start, end, left, right in lanes:
        inside = (x * N * 2 > start) & (x * N * 2 < end)
        lo[inside], hi[inside] = np.maximum(lo[inside], left), np.minimum(hi[inside], right)
    # solve position and kinetic energy together on a closed ring. a change
    # to a single corner can affect braking far back down the previous straight.
    opt = ca.Opti()
    d = opt.variable(n)
    energy = opt.variable(n)
    opt.subject_to(opt.bounded(lo, d, hi))
    maxspeed, grip, aero, brakes, brake_grip, drag, power, drive = (
        (92, 17.9, 0.0058, 46, 0.86, 0.00086, 701.0, 11.3)
        if formula
        else (78, 13.9, 0.0012, 14.7, 0.98, 0.00072, 365.0, 8.4)
    )
    if car:
        maxspeed = car["top"] / 3.6
        grip, aero, brakes = car["grip"], car["aero"], car["brake"]
        drag, power = car["drag"], car["power"]
        # approximate the rear-axle launch limit on a dry, level straight.
        rear = grip * (1 - car["front"]) / (1 - grip / 9.81 * car["height"] / car["axle"])
        drive = min(car["launch"], rear / (1 - car["frontDrive"]))
    opt.subject_to(opt.bounded(0.03, energy, maxspeed**2 / 2500))
    v2 = 2500 * energy
    v = ca.sqrt(v2)
    h = road("h")
    px = param("x") + d * ca.DM(sample(np.cos(h)))
    pz = param("z") + d * ca.DM(sample(np.sin(h)))
    py = param("y") + d * param("bank")

    def ahead(a):
        return ca.vertcat(a[1:], a[0])

    def behind(a):
        return ca.vertcat(a[-1], a[:-1])

    def delta(a):
        return ahead(a) - a

    def mean(a):
        return 0.5 * (a + ahead(a))

    dx, dy, dz = [delta(a) for a in (px, py, pz)]
    length = ca.sqrt(dx**2 + dy**2 + dz**2)
    sx = dx / length
    sz = dz / length
    curve = (behind(sx) * sz - behind(sz) * sx) / (0.5 * (length + behind(length)))
    if street:
        # the hairpin of a street asks for most of the steering of a long car, and at its limit it runs wide.
        axle, lock = (car["axle"], car["lock"]) if car else ((3.42, 0.43) if formula else (2.72, 0.56))
        opt.subject_to(opt.bounded(-1, curve * axle / (0.64 * np.tan(lock)), 1))
    ax = 0.5 * delta(v2) / length + 9.81 * dy / length + 0.19 + drag * mean(v2)
    ay = curve * v2 + 9.81 * param("bank")
    load = grip * (1 - 0.5 * param("grade") ** 2 + param("sag") * v2 / 9.81) + aero * v2
    # let the inside tyre use the kerb where this shortens the path. include
    # the grip loss under that tyre so the solver can also choose to stay off.
    track = car["halfTrack"] if car else (0.824 if formula else 0.938)
    patch = ca.sqrt(d * d + 0.01) + track - param("half")
    kerb = 0.5 + 0.5 * ca.tanh(patch / 0.18)
    load *= 1 - 0.08 * kerb
    # the local normal load changes as the surface crests and compresses.
    opt.subject_to(ax / drive <= 1)
    opt.subject_to(ax * mean(v) / power <= 1)
    opt.subject_to(-ax / brakes <= 1)
    lat = ay / ((0.91 if formula else 0.875) * load)
    # friction circle over a segment including the two ends
    accel = ax / (brake_grip * 0.945 * trail * mean(load))
    opt.subject_to(accel**2 + mean(lat**2) <= 1)
    lap = ca.sum1(length / mean(v))
    # discourage sudden curvature, steering and pedal changes at the limit.
    loss = (
        ca.sumsqr(1e2 * curve) * spacing * 0.00008
        + ca.sumsqr(100 * delta(curve)) * 0.002 * flow * (4 / spacing) ** 2
    )
    loss += ca.sumsqr(delta(lat)) * 0.08 * min(flow, 8) * (4 / spacing) + ca.sumsqr(
        delta(accel)
    ) * 0.022 * (4 / spacing)
    if split:
        loss += split * ca.sumsqr(ca.fmin(accel, 0) * lat) * (spacing / 4)
    opt.minimize(lap + loss)
    opt.set_initial(energy, 0.25 if car else 1.0)
    opt.set_initial(d, 0)
    opt.solver(
        "ipopt",
        {"expand": True, "print_time": False},
        {
            "print_level": 0,
            "sb": "yes",
            "max_iter": 500,
            "tol": 1e-6,
            "acceptable_tol": 1e-4,
            "acceptable_iter": 3,
        },
    )
    result = opt.solve()
    return periodic(x, result.value(d), xs)


def bake():
    data = subprocess.check_output(["bun", "tools/track.mjs", "--survey", "--cars"], cwd=ROOT)
    params = json.loads(data)
    courses = params["survey"]
    cars = {item["id"]: item for item in params["roadCars"]}
    for course in courses:
        name = course["key"]
        if len(sys.argv) > 1 and name not in sys.argv[1:]:
            continue
        print("solving", name, flush=True)
        output = [
            "// generated by uv run tools/apex.py. lateral offsets in metres.",
            "export const lines = {",
            f'  fingerprint: "{course["fingerprint"]}",',
        ]
        for model in ["vector", "formula", *cars]:
            print("  ", model, flush=True)
            car = cars.get(model)
            trail_map = TRAIL.get(name, {})
            room_map = ROOM.get(name, {})
            film = bool(car and car["city"] is None)
            tall = bool(car and car["height"] >= 0.7)
            if film:
                trail = 0.6
                # keep the tested paths on the five circuits with tighter clearances.
                tight = name in {"interlagos", "austin", "montreal", "monza", "miami"}
                if name in {"spa", "silverstone"} and model in {"snot-rod", "jackson-storm", "shu-todoroki"}:
                    extra = 1.6
                elif model in {"snot-rod", "jackson-storm", "shu-todoroki"}:
                    extra = 0.7 if tight else 1.1
                elif model == "leak-less-52" and not tight:
                    extra = 1.1
                elif model in {"doc-hudson", "guido"}:
                    extra = 0.7
                else:
                    extra = 0.45
                room = max(room_map.get("g63", 0) if tall else 0, room_map.get(model, 0), extra)
                flow = max(FLOW.get(name, 1), 14 if extra >= 1.5 else 8) if name == "spa" and extra > 1 else FLOW.get(name, 1)
            else:
                trail = trail_map.get(model, 1)
                room = room_map.get(model, 0)
                flow = FLOW.get(name, 1)
            own = {"trail": trail, "room": room, "flow": flow, "lanes": LANES.get(name, ()), "split": SPLIT.get(name, 0)}
            offset = trajectory(course["points"], model, cars, "room" in course, **own)
            key = model if model.isidentifier() else f'"{model}"'
            output.append(f"  {key}: [")
            for i in range(0, len(offset), 12):
                output.append(
                    "    " + ", ".join(f"{d:.6f}" for d in offset[i : i + 12]) + ","
                )
            output.append("  ],")
        output.append("};")
        (ROOT / f"deck/survey/apex/{name}.js").write_text("\n".join(output) + "\n")


if __name__ == "__main__":
    bake()
