"""The wheel centres, sill height and plate are part of the rig, in metres."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Model:
    name: str
    file: str
    axles: tuple
    track: tuple
    widths: tuple
    radius: float
    plate: tuple
    swatch: tuple

    def build(self, body, mobile):
        if self.name == "formula":
            from formula import single_seater

            single_seater(body, self)
        else:
            from coachwork import coachwork

            coachwork(body, self, mobile)


# the formula camera and contact model already offset the root 196 mm aft.
# axle order is rear, front. track is half the hub-to-hub distance.
models = {
    spec.name: spec
    for spec in [
        Model(
            "formula",
            "formula.glb",
            (-1.71, 1.71),
            (0.824, 0.824),
            (0.39, 0.31),
            0.351,
            (0, 0, 0),
            (0.94, 0.055, 0.009),
        ),
        Model(
            "vector",
            "vector-gt.glb",
            (-1.36, 1.36),
            (0.841, 0.826),
            (0.308, 0.266),
            0.354,
            (0, 0.48, -2.252),
            (0.73, 0.019, 0.038),
        ),
        Model(
            "avenue",
            "realistic-modern-car.glb",
            (-1.295, 1.45),
            (0.76, 0.76),
            (0.24, 0.233),
            0.35,
            (0, 0.637, -2.273),
            (0.12, 0.28, 0.45),
        ),
        Model(
            "highland",
            "red-crossover-suv.glb",
            (-1.308, 1.207),
            (0.81, 0.81),
            (0.236, 0.236),
            0.38,
            (0, 0.858, -2.057),
            (0.79, 0.84, 0.89),
        ),
        Model(
            "pepper",
            "pepper.glb",
            (-1.18, 1.18),
            (0.8, 0.8),
            (0.245, 0.245),
            0.325,
            (0, 0.62, -1.822),
            (0.05, 0.3, 0.09),
        ),
        Model(
            "marlow",
            "marlow.glb",
            (-1.32, 1.32),
            (0.82, 0.82),
            (0.27, 0.27),
            0.34,
            (0, 0.5, -2.05),
            (0.06, 0.28, 0.32),
        ),
        Model(
            "biscuit",
            "biscuit.glb",
            (-0.95, 0.95),
            (0.72, 0.72),
            (0.19, 0.19),
            0.28,
            (0, 0.7, -1.55),
            (0.85, 0.6, 0.1),
        ),
        Model(
            "nightjar",
            "nightjar.glb",
            (-1.5, 1.5),
            (0.82, 0.84),
            (0.3, 0.33),
            0.335,
            (0, 0.45, -2.25),
            (0.16, 0.11, 0.38),
        ),
    ]
}
