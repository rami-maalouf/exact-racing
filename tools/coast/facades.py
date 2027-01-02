# runs in blender: a sheet of house fronts, stone and roof tiles for the old town.
#   blender -b -P tools/coast/facades.py -- <COAST_DATA> [pixels per cell] [samples] [one cell alone]
# every cell is one bay of one storey, 2.8 metres wide and 3.1 high. it repeats beside itself.
# five pictures: the bay under an open sky, three with the sun from one side each, and what may be painted.
import math, pathlib, random, sys, time
import bpy, numpy as np

folder, size, samples, alone = pathlib.Path(sys.argv[sys.argv.index("--") + 1]), *(int(v) for v in (sys.argv[sys.argv.index("--") + 2:] + ["256", "128", "-1"][len(sys.argv) - sys.argv.index("--") - 2:]))
W, H, COLS, ROWS, GAP = 2.8, 3.1, 8, 8, 9.6
# the sun stands 16 degrees high. these are its sides as seen from the wall, positive from the left of the picture.
suns = {"left": 68, "front": -12, "right": -58}
start = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

paints = {
    # colour in linear light, and what the game may do with it: 1 = the paint of the wall, .66 = the paint of the shutters, .33 = stays, 0 = glass.
    "wall": ((0.80, 0.80, 0.80), 1.0), "shutter": ((0.80, 0.80, 0.80), 0.66), "frame": ((0.70, 0.66, 0.58), 0.33), "glass": ((0.022, 0.028, 0.034), 0.0),
    "curtain": ((0.42, 0.40, 0.36), 0.33), "stone": ((0.50, 0.41, 0.30), 0.33), "iron": ((0.030, 0.034, 0.040), 0.33), "wood": ((0.17, 0.085, 0.04), 0.33), "teal": ((0.045, 0.13, 0.12), 0.33),
    "dark": ((0.018, 0.016, 0.014), 0.33), "clay": ((0.40, 0.17, 0.09), 0.33), "leaf": ((0.045, 0.085, 0.022), 0.33), "bloom": ((0.55, 0.05, 0.11), 0.33), "white": ((0.78, 0.77, 0.74), 0.33),
    "red": ((0.55, 0.06, 0.04), 0.33), "blue": ((0.05, 0.12, 0.30), 0.33), "yellow": ((0.75, 0.46, 0.09), 0.33), "metal": ((0.32, 0.33, 0.33), 0.33), "lavender": ((0.25, 0.165, 0.33), 1.0), "tip": ((0.42, 0.32, 0.50), 1.0), "sage": ((0.125, 0.15, 0.085), 0.33), "vine": ((0.29, 0.38, 0.12), 1.0), "lamp": ((0.9, 0.62, 0.30), 0.33),
}
# one mesh for each paint. a stone or a tile also gets a tone of its own.
solids = {name: ([], []) for name in paints}

def solid(paint, corners, tone=1.0):
    points, tones = solids[paint]
    points.append(corners); tones.append(tone)

def block(paint, x, y, z, w, h, d, tone=1.0, tip=0.0, swing=0.0):
    """a box around its centre. x runs along the wall, y up, z out of it. `tip` leans it out, `swing` turns it on its upright."""
    c = np.array([[a * w / 2, b * h / 2, e * d / 2] for a in (-1, 1) for b in (-1, 1) for e in (-1, 1)])
    if tip: c = np.stack([c[:, 0], c[:, 1] * math.cos(tip) - c[:, 2] * math.sin(tip), c[:, 1] * math.sin(tip) + c[:, 2] * math.cos(tip)], 1)
    if swing: c = np.stack([c[:, 0] * math.cos(swing) + c[:, 2] * math.sin(swing), c[:, 1], -c[:, 0] * math.sin(swing) + c[:, 2] * math.cos(swing)], 1)
    solid(paint, c + (x, y, z), tone)

class Bay:
    """one cell. everything is drawn three times side by side, so shadows run on into the next bay."""
    def __init__(self, col, row, sides=3, storeys=1):
        self.x, self.y = col * GAP, -row * GAP
        self.offsets = [(i * W, j * H) for i in range(-(sides // 2), sides // 2 + 1) for j in range(-(storeys // 2), storeys // 2 + 1)]
        self.random = random.Random(row * 97 + col * 13)
    def block(self, paint, x, y, z, w, h, d, **more):
        for i, j in self.offsets: block(paint, self.x + x + i, self.y + y + j, z, w, h, d, **more)
    def wall(self, *holes):
        """plaster with openings: (centre, foot, width, height, rise of the arch)."""
        edges = sorted({0.0, W, *(v for c, _, w, _, rise in holes for v in np.linspace(c - w / 2, c + w / 2, 33 if rise else 2))})
        for a, b in zip(edges, edges[1:]):
            middle, spans = (a + b) / 2, [(0.0, H)]
            for c, foot, w, h, rise in holes:
                if abs(middle - c) >= w / 2: continue
                top = foot + h - rise + rise * math.sqrt(max(0, 1 - ((middle - c) / (w / 2)) ** 2))
                spans = [s for lo, hi in spans for s in ((lo, min(hi, foot)), (max(lo, top), hi)) if s[1] - s[0] > 1e-3]
            for lo, hi in spans: self.block("wall", middle, (lo + hi) / 2, -0.2, b - a, hi - lo, 0.4)
    def back(self, paint, z=-0.26): self.block(paint, W / 2, H / 2, z - 0.05, W, H, 0.1)
    def leafs(self, x, y, w, h, z, swing=0.0):
        """one louvred shutter around its centre. `swing` pushes its foot out, as if it hung from its top."""
        def part(dx, dy, dz, pw, ph, pd, tone=1.0, tip=0.0):
            down = h / 2 - dy
            self.block("shutter", x + dx, y + h / 2 - down * math.cos(swing) , z + dz + down * math.sin(swing), pw, ph, pd, tone=tone, tip=tip - swing)
        for side in (-1, 1): part(side * (w / 2 - 0.025), 0, 0, 0.05, h, 0.045)
        for at in (-1, 0, 1) if h > 1 else (-1, 1): part(0, at * (h / 2 - 0.035), 0, w, 0.07, 0.045)
        part(0, 0, -0.02, w, h, 0.006, tone=0.5)
        n = round(h / 0.075)
        for i in range(n): part(0, -h / 2 + (i + 0.5) * h / n, 0.002, w - 0.1, 0.062, 0.012, tip=-0.62)
    def glazing(self, x, foot, w, h, z=-0.2, bars=2, veil=0.0):
        self.block("frame", x, foot + h / 2, z, 0.055, h, 0.05)
        for side in (-1, 1): self.block("frame", x + side * (w / 2 - 0.035), foot + h / 2, z, 0.07, h, 0.06)
        for at in np.linspace(0, h, bars + 2): self.block("frame", x, foot + min(max(at, 0.035), h - 0.035), z, w, 0.045 if 0 < at < h else 0.07, 0.045)
        if veil:
            for side in (-1, 1): self.block("curtain", x + side * (w / 2 - veil * w / 4), foot + h / 2, z - 0.035, veil * w / 2, h, 0.01)
    def rail(self, x, foot, w, h=0.95, z=0.1, step=0.1):
        for y in (foot + 0.06, foot + h): self.block("iron", x, y, z, w, 0.03, 0.03)
        for at in np.arange(-w / 2 + 0.02, w / 2, step): self.block("iron", x + at, foot + h / 2, z, 0.014, h, 0.014)
    def window(self, x=W / 2, foot=0.75, w=1.0, h=1.75, shutters="open", trim="sill", rise=0.0, veil=0.5):
        self.wall((x, foot, w, h, rise)); self.back("glass")
        self.glazing(x, foot, w, h, veil=veil)
        if trim in ("sill", "band"): self.block("stone", x, foot - 0.035, 0.0, w + 0.24, 0.07, 0.2)
        if trim == "band":
            for side in (-1, 1): self.block("white", x + side * (w / 2 + 0.07), foot + h / 2, 0.008, 0.14, h, 0.016)
            self.block("white", x, foot + h + 0.08, 0.02, w + 0.3, 0.16, 0.05); self.block("white", x, foot + h + 0.19, 0.05, w + 0.42, 0.06, 0.12)
        left, right = {"open": (1, 1), "closed": (0, 0), "half": (0, 1), "flap": (2, 2), "none": (3, 3)}[shutters]
        for side, how in ((-1, left), (1, right)):
            if how == 1: self.leafs(x + side * (w * 0.75 + 0.03), foot + h / 2, w / 2, h, 0.05)
            if how == 0: self.leafs(x + side * w / 4, foot + h / 2, w / 2 - 0.01, h, -0.05)
            if how == 2:
                self.leafs(x + side * w / 4, foot + h * 0.71, w / 2 - 0.01, h * 0.58, -0.05)
                self.leafs(x + side * w / 4, foot + h * 0.21, w / 2 - 0.03, h * 0.40, -0.03, swing=0.6)
    def washing(self, y=0.62):
        self.block("iron", W / 2, y, 0.32, 1.9, 0.012, 0.012)
        x = 0.55
        while x < W - 0.7:
            w, h = self.random.uniform(0.24, 0.6), self.random.uniform(0.38, 0.85)
            self.block(self.random.choice(["white", "white", "blue", "red", "yellow", "curtain"]), x + w / 2, y - h / 2, 0.32, w, h, 0.015, tone=self.random.uniform(0.8, 1.1), swing=self.random.uniform(-0.12, 0.12))
            x += w + self.random.uniform(0.02, 0.12)
    def flowers(self, y=0.80, w=1.0):
        self.block("clay", W / 2, y + 0.02, 0.16, w, 0.17, 0.18)
        for _ in range(60):
            s = self.random.uniform(0.05, 0.12)
            self.block("bloom" if self.random.random() < 0.38 else "leaf", W / 2 + self.random.uniform(-w / 2, w / 2), y + self.random.uniform(0.02, 0.26), self.random.uniform(0.12, 0.3), s, s, s, tone=self.random.uniform(0.6, 1.5), tip=self.random.random() * 3, swing=self.random.random() * 3)
    def awning(self, one, two, y=2.72):
        n = 14
        for i in range(n): self.block(one if i % 2 else two, 0.14 + (i + 0.5) * (W - 0.28) / n, y - 0.2, 0.2, (W - 0.28) / n, 0.5, 0.012, tip=0.78)
        for i in range(n): self.block(one if i % 2 else two, 0.14 + (i + 0.5) * (W - 0.28) / n, y - 0.47, 0.385, (W - 0.28) / n, 0.19, 0.01)
    def stones(self, courses, long, joint=0.018, rough=0.05, paint="stone", spread=0.35, depth=0.0):
        """a wall of courses that meets itself on every side."""
        heights = np.array([self.random.uniform(0.7, 1.3) for _ in range(courses)]); heights *= H / heights.sum()
        y = 0.0
        for h in heights:
            n = max(2, round(W / (long * h / heights.mean())))
            cuts = np.array([self.random.uniform(0.6, 1.4) for _ in range(n)]); cuts *= W / cuts.sum()
            x = self.random.uniform(0, W)
            for w in cuts:
                out, tone = self.random.uniform(-rough, rough) - 0.1 + depth, self.random.uniform(1 - spread, 1 + spread)
                tilt = self.random.uniform(-rough, rough) * 0.9
                self.block(paint, x + w / 2, y + h / 2, out, w - joint, h - joint, 0.2, tone=tone, tip=tilt)
                x = (x + w) % W
            y += h
        self.back("dark", -0.12)
    def leaves(self, bloom, many=1500, leaf="leaf"):
        """a wall under climbing plants."""
        self.back("leaf", -0.12)
        for _ in range(many):
            s = self.random.uniform(0.07, 0.17)
            self.block("bloom" if self.random.random() < bloom else leaf, self.random.uniform(0, W), self.random.uniform(0, H), self.random.uniform(-0.12, 0.1), s, s * 0.8, 0.012, tone=self.random.uniform(0.5, 1.7), tip=self.random.uniform(-1.1, 0.3), swing=self.random.uniform(-1, 1))
    def lavender(self):
        """a row of lavender with three round plants in each bay. the lowest 62 centimetres are its side with stems and flowers, above them are flowers as seen from the sky."""
        self.back("sage", -0.10)
        dice, ends = self.random, (0, 0.78, 1.9, W)
        flower = lambda: "tip" if dice.random() < 0.28 else "lavender"
        def dome(x):
            """1 in the middle of a plant and 0 where two of them meet. no two plants are equally wide."""
            k = 0 if x < ends[1] else 1 if x < ends[2] else 2
            return math.sqrt(max(0.0, 1 - ((x - ends[k]) / (ends[k + 1] - ends[k]) * 2 - 1) ** 2))
        for _ in range(1000):
            x = dice.uniform(0, W)
            self.block("sage", x, dice.uniform(0, 0.2 + 0.16 * dome(x)), dice.uniform(-0.1, 0.02), 0.022, dice.uniform(0.12, 0.26), 0.012, tone=dice.uniform(0.4, 1.4), swing=dice.uniform(-0.35, 0.35))
        for _ in range(1900):
            x = dice.uniform(0, W); round_ = dome(x)
            self.block(flower(), x, (0.36 + 0.24 * round_) * (1 - abs(dice.gauss(0, 0.2))), -0.07 + 0.16 * round_ * dice.random(), 0.03, dice.uniform(0.07, 0.15), 0.02, tone=(0.42 + 0.62 * round_) * dice.uniform(0.6, 1.5), swing=dice.uniform(-0.3, 0.3))
        for _ in range(7600):
            x, y = dice.uniform(0, W), dice.uniform(0.64, H)
            round_ = dome(x) * math.sqrt(max(0.0, 1 - min(1.0, abs(y - 1.41) / 0.46) ** 2)) if 0.95 < y < 1.87 else dome(x)
            self.block(flower() if dice.random() < 0.55 + 0.4 * round_ else "sage", x, y, -0.09 + 0.18 * round_ * dice.uniform(0.6, 1), dice.uniform(0.03, 0.05), dice.uniform(0.04, 0.09), 0.02, tone=(0.44 + 0.62 * round_) * dice.uniform(0.6, 1.5), swing=dice.uniform(-0.5, 0.5))
    def boards(self, across=14):
        """old boards side by side, each bleached and bent in its own way, with one joint in each storey."""
        self.back("dark", -0.06)
        step = W / across
        for i in range(across):
            x, tone, joint = (i + 0.5) * step, self.random.uniform(0.62, 1.12), self.random.uniform(0.3, H - 0.3)
            for foot, top, shade in ((0, joint, 1), (joint + 0.012, H, self.random.uniform(0.85, 1.15))):
                out, swing = self.random.uniform(-0.012, 0.012), self.random.uniform(-0.05, 0.05)
                # three strips of one board: the grain is darker in one of them.
                for k, grain in enumerate(self.random.sample((0.82, 1.0, 1.06), 3)):
                    self.block("wall", x + (k - 1) * step * 0.31, (foot + top) / 2, out - 0.02, step * 0.32, top - foot, 0.03, tone=tone * shade * grain, swing=swing)
                for y in (foot + 0.09, top - 0.09): self.block("dark", x, y, out - 0.003, 0.016, 0.016, 0.006)
    def tiles(self, rows=9, across=14, spread=0.4):
        """roman tiles, seen square to the roof. the next roof pitch is the shader's work."""
        step, long = W / across, H / rows
        for i in range(across):
            for j in range(rows):
                tone, hang = self.random.uniform(1 - spread, 1 + spread), self.random.uniform(-0.012, 0.012)
                for k in range(6):
                    a = math.pi * (k + 0.5) / 6
                    r = step * 0.40
                    self.block("clay", (i + 0.5) * step - math.cos(a) * r, (j + 0.5) * long + hang, math.sin(a) * r + (0.5 if k in (0, 5) else 1) * 0.004, step * 0.23, long * 1.16, 0.014, tone=tone, tip=0.05, swing=a - math.pi / 2)
        self.back("dark", -0.02)

def cells():
    b = lambda col, row, **more: Bay(col, row, **more)
    # rows 0 and 1: plain old houses. rows 2 and 3: houses with a painted band around the window.
    for row, trim, h, w, foot in ((0, "sill", 1.7, 0.98, 0.78), (1, "sill", 1.5, 0.86, 0.92), (2, "band", 1.9, 1.02, 0.62), (3, "band", 1.6, 0.9, 0.85)):
        o = dict(foot=foot, w=w, h=h, trim=trim)
        b(0, row).window(shutters="open", **o)
        b(1, row).window(shutters="closed", **o)
        b(2, row).window(shutters="half", **o)
        b(3, row).window(shutters="flap", **o)
        c = b(4, row); c.window(shutters="open", veil=0.0, **o); c.washing(foot - 0.18)
        c = b(5, row); c.window(shutters="open", veil=0.3, **o); c.flowers(foot + 0.02, w)
        c = b(6, row); c.window(shutters="open", foot=0.12, w=w, h=foot + h - 0.12, trim=trim); c.rail(W / 2, 0.1, w + 0.12)
        b(7, row).window(shutters="closed" if row % 2 else "flap", foot=foot, w=w, h=h, trim=trim, veil=0)
    # row 4: walls without a full window, for the sides and the top of a house.
    c = b(0, 4); c.wall()
    c = b(1, 4); c.wall(); c.block("metal", 0.42, H / 2, 0.07, 0.1, H, 0.1); c.block("metal", 0.42, 1.4, 0.07, 0.15, 0.05, 0.14)
    c = b(2, 4); c.wall(); c.block("white", 1.7, 1.1, 0.2, 0.8, 0.56, 0.3); c.block("dark", 1.6, 1.1, 0.355, 0.44, 0.44, 0.01); c.block("iron", 1.2, H / 2, 0.02, 0.02, H, 0.03)
    c = b(3, 4); c.window(w=0.55, h=0.75, foot=1.35, shutters="none", veil=0)
    c = b(4, 4); c.window(w=0.78, h=0.8, foot=1.2, shutters="open", veil=0.4)
    c = b(5, 4); c.window(w=0.9, h=1.5, foot=0.8, shutters="none", rise=0.45, veil=0.5)
    c = b(6, 4); c.wall((W / 2, 0.95, 2.0, 1.75, 0.9)); c.back("dark", -0.9); c.block("stone", W / 2, 0.9, 0.0, 2.2, 0.09, 0.3); c.rail(W / 2, 0.95, 2.0, 0.5, -0.1)
    c = b(7, 4); c.window(w=0.5, h=0.5, foot=1.5, shutters="none", rise=0.25, veil=0)
    # row 5: the street.
    for col, one, two in ((0, "red", "white"), (1, "white", "blue"), (2, "yellow", "white")):
        c = b(col, 5); c.wall((W / 2, 0.0, 2.3, 2.62, 0)); c.back("glass"); c.glazing(0.9, 0.45, 1.2, 1.9, bars=0); c.glazing(2.0, 0.05, 0.85, 2.3, bars=0); c.block("wood" if col else "teal", 0.9, 0.22, -0.14, 1.25, 0.45, 0.1)
        c.block("lamp", 0.9, 2.0, -0.24, 0.9, 0.3, 0.02); c.block("lamp", 0.8, 1.0, -0.24, 0.5, 0.35, 0.02, tone=0.35); c.awning(one, two); c.block("frame", W / 2, 2.82, 0.03, 2.5, 0.22, 0.06)
    c = b(3, 5); c.wall((W / 2, 0.0, 1.5, 2.6, 0.75)); c.back("dark", -0.34); c.block("wood", W / 2, 1.2, -0.2, 1.4, 2.4, 0.08); c.block("dark", W / 2, 1.2, -0.155, 0.02, 2.4, 0.01)
    for side in (-1, 1):
        c.block("stone", W / 2 + side * 0.86, 0.95, 0.02, 0.2, 1.9, 0.08)
        for y in (0.6, 1.5): c.block("wood", W / 2 + side * 0.35, y, -0.15, 0.45, 0.62, 0.04, tone=0.7)
    for k in range(9):
        a = math.pi * (k + 0.5) / 9; c.block("stone", W / 2 - math.cos(a) * 0.86, 1.86 + math.sin(a) * 0.86, 0.02, 0.26, 0.2, 0.08, tone=1 + 0.15 * (-1) ** k)
    c = b(4, 5); c.wall((W / 2, 0.0, 1.05, 2.25, 0)); c.back("dark", -0.34); c.block("teal", W / 2, 1.1, -0.18, 1.0, 2.2, 0.06); c.block("stone", W / 2, 0.07, 0.12, 1.5, 0.14, 0.34); c.block("stone", W / 2, 2.33, 0.03, 1.4, 0.16, 0.1); c.block("iron", 2.45, 2.0, 0.12, 0.16, 0.28, 0.16); c.block("lamp", 2.45, 1.98, 0.12, 0.1, 0.16, 0.18)
    c = b(5, 5); c.wall((W / 2, 0.0, 2.3, 2.3, 0)); c.back("dark", -0.34)
    for i in range(23): c.block("metal", W / 2, 0.05 + i * 0.1, -0.16, 2.3, 0.085, 0.03, tip=-0.2)
    c = b(6, 5); c.wall((W / 2, 0.0, 2.1, 2.75, 1.05)); c.back("dark", -1.6); c.block("stone", 0.17, 0.12, 0.02, 0.36, 0.24, 0.1); c.block("stone", W - 0.17, 0.12, 0.02, 0.36, 0.24, 0.1)
    c = b(7, 5); c.window(shutters="none", w=0.8, h=1.0, foot=1.3, veil=0); [c.block("iron", W / 2 + at, 1.8, -0.06, 0.02, 1.0, 0.02) for at in np.arange(-0.35, 0.36, 0.14)]
    # row 6: stone and paving. row 7: roofs and modern houses.
    b(0, 6, storeys=3).stones(9, 0.55, rough=0.045)
    b(1, 6, storeys=3).stones(7, 0.95, joint=0.012, rough=0.012, spread=0.16)
    b(2, 6, storeys=3).stones(15, 0.34, joint=0.03, rough=0.07, spread=0.42)
    b(3, 6, storeys=3).stones(5, 1.0, joint=0.012, rough=0.004, spread=0.12, paint="white")
    b(4, 6, storeys=3).stones(26, 0.13, joint=0.012, rough=0.006, spread=0.2)
    b(5, 6, storeys=3).leaves(0.62)
    b(6, 6, storeys=3).leaves(0.0, leaf="vine")
    b(7, 6, storeys=3).stones(3, 1.4, joint=0.01, rough=0.004, spread=0.1)
    b(0, 7, storeys=3).tiles(spread=0.30)
    b(1, 7, storeys=3).tiles(spread=0.55)
    c = b(2, 7); c.window(w=1.9, h=2.1, foot=0.15, shutters="none", trim="none", veil=0.35); c.rail(W / 2, 0.1, W, 0.95, 0.2, step=0.14)
    c = b(3, 7); c.window(w=2.0, h=1.35, foot=0.95, shutters="none", trim="sill", veil=0.4)
    b(4, 7, storeys=3).lavender()
    b(5, 7, storeys=3).boards()
cells()

def material(name):
    """the paint as a surface, or as a plain mark for the mask."""
    colour, mark = paints[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    end, matt, flat = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeEmission")
    flat.name, matt.name, end.name = "mark", "matt", "end"
    flat.inputs[0].default_value = (mark, mark, mark, 1)
    tone = nodes.new("ShaderNodeAttribute"); tone.attribute_name = "tone"
    paint = nodes.new("ShaderNodeVectorMath"); paint.operation = "SCALE"; paint.inputs[0].default_value = colour
    links.new(tone.outputs["Fac"], paint.inputs["Scale"])
    out = paint.outputs[0]
    if name in ("wall", "stone", "clay", "white"):
        # weather: soft stains, and a fine grain that the low sun catches.
        place = nodes.new("ShaderNodeNewGeometry")
        def noise(scale, detail):
            n = nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail; links.new(place.outputs["Position"], n.inputs["Vector"]); return n.outputs[0]
        ramp = nodes.new("ShaderNodeMapRange"); ramp.inputs[1].default_value = 0.3; ramp.inputs[2].default_value = 0.7; ramp.inputs[3].default_value = 0.86 if name == "wall" else 0.7; ramp.inputs[4].default_value = 1.05 if name == "wall" else 1.2
        links.new(noise(9.0 if name == "wall" else 5.0, 6), ramp.inputs[0])
        stain = nodes.new("ShaderNodeVectorMath"); stain.operation = "SCALE"; links.new(out, stain.inputs[0]); links.new(ramp.outputs[0], stain.inputs["Scale"]); out = stain.outputs[0]
        bump = nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.5; bump.inputs["Distance"].default_value = 0.010 if name == "wall" else 0.03
        links.new(noise(14.0, 5), bump.inputs["Height"]); links.new(bump.outputs[0], matt.inputs["Normal"])
    paint_of[name] = (matt, out)
    links.new(out, matt.inputs[0]); links.new(matt.outputs[0], end.inputs[0])
    return m

paint_of = {}
cube = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])
for name, (corners, tones) in solids.items():
    if not corners: continue
    place = np.concatenate(corners).astype(np.float32)
    faces = (cube[None] + np.arange(len(corners))[:, None, None] * 8).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(place)); mesh.vertices.foreach_set("co", place.ravel())
    mesh.loops.add(faces.size); mesh.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    mesh.polygons.add(len(faces)); mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype=np.int32)); mesh.polygons.foreach_set("loop_total", np.full(len(faces), 4, np.int32))
    layer = mesh.attributes.new("tone", "FLOAT", "POINT"); layer.data.foreach_set("value", np.repeat(np.array(tones, np.float32), 8))
    mesh.update(); mesh.shade_flat(); mesh.materials.append(material(name))
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))

lamp = bpy.data.lights.new("sun", "SUN"); lamp.angle = math.radians(1.2)
sun = bpy.data.objects.new("sun", lamp); scene.collection.objects.link(sun)
world = bpy.data.worlds.new("sky"); scene.world = world; world.use_nodes = True
sky = world.node_tree.nodes["Background"]; sky.inputs[0].default_value = (1, 1, 1, 1)
lens = bpy.data.cameras.new("eye"); lens.type = "ORTHO"; camera = bpy.data.objects.new("eye", lens); scene.collection.objects.link(camera); scene.camera = camera
# the picture holds every cell with the gaps between them. the packer cuts the cells out.
wide, high = COLS * GAP, ROWS * GAP
lens.ortho_scale = max(wide, high)
camera.location = (wide / 2 - (GAP - W) / 2, -(ROWS - 1) * GAP + high / 2 - (GAP - H) / 2, 20)
scene.render.resolution_x, scene.render.resolution_y = round(wide * size / W), round(high * size / W)
if alone >= 0:
    # a quick look at one cell. the others stay black.
    left, top = (alone % COLS * GAP) / wide, (alone // COLS * GAP) / high
    scene.render.use_border = True
    scene.render.border_min_x, scene.render.border_max_x = left, left + GAP / wide
    scene.render.border_max_y, scene.render.border_min_y = 1 - top, 1 - top - GAP / high
scene.render.engine = "CYCLES"
devices = bpy.context.preferences.addons["cycles"].preferences
devices.compute_device_type = "METAL"; devices.get_devices()
for d in devices.devices: d.use = d.type == "METAL"
scene.cycles.device = "GPU"; scene.cycles.use_denoising = False
scene.render.image_settings.file_format = "OPEN_EXR"; scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Raw"

def draw(name, count, bounces):
    scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces = count, bounces, bounces
    scene.render.filepath = str(folder / f"facade-{name}.exr")
    bpy.ops.render.render(write_still=True)
    print(f"{time.time() - start:6.1f}s drew {name}", flush=True)

lamp.energy, sky.inputs[1].default_value = 0, 1
draw("sky", samples, 3)
# only the shade and the angle of each surface count for the sun, so everything is white.
for matt, out in paint_of.values():
    for link in list(matt.inputs[0].links): matt.id_data.links.remove(link)
    matt.inputs[0].default_value = (1, 1, 1, 1)
sky.inputs[1].default_value = 0; lamp.energy = math.pi
for name, side in suns.items():
    # the lamp shines along its own -z. it comes from `side` around the wall, 16 degrees up.
    a, e = math.radians(side), math.radians(16)
    away = np.array([-math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
    from mathutils import Vector
    sun.rotation_euler = Vector(away).to_track_quat("Z", "Y").to_euler()
    draw(name, samples // 2, 0)
for m in bpy.data.materials:
    if not m.use_nodes or "mark" not in m.node_tree.nodes: continue
    nodes = m.node_tree.nodes
    m.node_tree.links.new(nodes["mark"].outputs[0], nodes["end"].inputs[0])
lamp.energy = 0
draw("mark", 32, 0)
