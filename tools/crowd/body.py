# turns a body of the rocketbox library into one closed skin with few triangles and
# a small picture. every triangle can be seen: no mouth, no second layer of cloth.
import numpy as np
import fast_simplification
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage import measure

BONES = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"]
BONES += [f"{s} {b}" for s in "LR" for b in ("Clavicle", "UpperArm", "Forearm", "Hand")]
BONES += [f"{s} {b}" for s in "LR" for b in ("Thigh", "Calf", "Foot")]
VOXEL = 0.007  # metres
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
linear = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def shaded(at, faces, out, points=None, reach=0.9, rays=96):
    """the share of the sky that a body itself leaves open at its points."""
    scene = rtcore_scene.EmbreeScene(); TriangleMesh(scene, at[faces].astype(np.float32))
    points = at if points is None else points
    k = (np.arange(rays) + 0.5) / rays; a = np.pi * (1 + 5**0.5) * np.arange(rays)
    ways = np.c_[np.sqrt(k) * np.cos(a), np.sqrt(k) * np.sin(a), np.sqrt(1 - k)]
    side = unit(np.cross(out, np.where(abs(out[:, 1:2]) < 0.9, (0, 1, 0), (1, 0, 0))))
    way = np.einsum("rk,nkd->nrd", ways, np.stack((side, np.cross(out, side), out), 1)).reshape(-1, 3)
    start = np.repeat(points + out * 0.006, rays, 0)
    hit = scene.run(start.astype(np.float32), way.astype(np.float32), query="INTERSECT", output=True)
    return ((hit["primID"] < 0) | (hit["tfar"] > reach)).reshape(-1, rays).mean(1)

class Body:
    def __init__(self, library, folder, name):
        a = np.load(folder / f"{name}.npz")
        self.name = name
        self.at, self.out, self.weights = a["at"], a["out"], a["weights"]
        self.faces, self.uv, self.part = a["faces"], a["uv"], a["part"]
        self.turn, self.joint = a["rest"][:, :4], a["rest"][:, 4:]  # w, x, y, z
        self.open = shaded(self.at, self.faces, self.out, reach=0.3, rays=48)
        where = next(library.glob(f"Assets/Avatars/*/{name}/Textures"))
        self.pictures = []
        for file in a["files"]:
            picture = Image.open(where / f"{file}_color.tga").convert("RGBA").resize((1024, 1024), Image.BOX)
            p = np.asarray(picture, np.float32) / 255
            solid = not file.endswith("opacity")
            self.pictures.append(np.dstack([linear(p[..., :3]), np.ones_like(p[..., 3]) if solid else p[..., 3]]))

    def sample(self, face, share):
        """colour and cover at a point of a face."""
        uv = np.einsum("nk,nkd->nd", share, self.uv[face])
        found = np.zeros((len(face), 4))
        for i, picture in enumerate(self.pictures):
            mine = self.part[face] == i
            at = [(1 - uv[mine, 1]) % 1 * 1024 - 0.5, uv[mine, 0] % 1 * 1024 - 0.5]
            found[mine] = np.stack([nd.map_coordinates(picture[..., c], at, order=1, mode="wrap") for c in range(4)], 1)
        return found

    def shell(self, triangles):
        """what stays when the outside air has filled everything that it can reach."""
        dice = np.random.default_rng(3)
        a, b, c = (self.at[self.faces[:, k]] for k in range(3))
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        face = dice.choice(len(area), 1_600_000, p=area / area.sum())
        u, v = dice.random((2, len(face))); over = u + v > 1; u[over], v[over] = 1 - u[over], 1 - v[over]
        share = np.stack([1 - u - v, u, v], 1)
        thin = self.part[face] == 2
        keep = np.ones(len(face), bool); keep[thin] = self.sample(face[thin], share[thin])[:, 3] > 0.45
        points = np.einsum("nk,nkd->nd", share[keep], self.at[self.faces[face[keep]]])
        low = points.min(0) - 6 * VOXEL
        cell = np.floor((points - low) / VOXEL).astype(int)
        full = np.zeros(cell.max(0) + 7, bool); full[tuple(cell.T)] = True
        air, _ = nd.label(~nd.binary_dilation(full, iterations=2))
        solid = nd.binary_erosion(air != air[0, 0, 0], iterations=2)
        lumps, _ = nd.label(solid); solid = lumps == np.bincount(lumps.ravel())[1:].argmax() + 1
        at, faces, _, _ = measure.marching_cubes(nd.gaussian_filter(solid.astype(np.float32), 0.9), 0.5)
        at = (at + 0.5) * VOXEL + low
        if np.einsum("ij,ij->i", *(lambda p: (p[:, 0], np.cross(p[:, 1], p[:, 2])))(at[faces])).sum() < 0: faces = faces[:, ::-1]
        fine, how = (at.astype(np.float32), faces.astype(np.int32)), 4
        while len(faces) > triangles: (at, faces), how = fast_simplification.simplify(*fine, target_count=triangles, agg=how), how + 1
        far, near = cKDTree(self.at).query(at, 6)
        share = 1 / np.maximum(far, 0.002) ** 2; share /= share.sum(1, keepdims=True)
        out = unit(np.einsum("nk,nkd->nd", share, self.out[near]))
        # a point between two layers can find the wrong side. then the shape itself decides.
        flat = np.zeros_like(at); n = np.cross(at[faces[:, 1]] - at[faces[:, 0]], at[faces[:, 2]] - at[faces[:, 0]])
        for k in range(3): np.add.at(flat, faces[:, k], n)
        flat = unit(flat); wrong = np.einsum("nd,nd->n", flat, out) < 0.4; out[wrong] = flat[wrong]
        out[np.linalg.norm(out, axis=1) < 0.5] = [0, 1, 0]
        return at, faces, out, np.einsum("nk,nkb->nb", share, self.weights[near])

    def paint(self, at, out):
        """the colour that somebody sees who looks at these points from outside."""
        scene = rtcore_scene.EmbreeScene()
        TriangleMesh(scene, self.at[self.faces].astype(np.float32))
        start, way = at + out * 0.03, -out
        colour, done = np.zeros((len(at), 3)), np.zeros(len(at), bool)
        face_of = np.zeros(len(at), int)
        for _ in range(8):
            hit = scene.run(start.astype(np.float32), way.astype(np.float32), query="INTERSECT", output=True)
            face, far = hit["primID"], hit["tfar"]
            found = (face >= 0) & ~done & (far < 0.12)
            share = np.stack([1 - hit["u"] - hit["v"], hit["u"], hit["v"]], 1)
            got = np.zeros((len(at), 4)); got[found] = self.sample(face[found], share[found])
            sky = np.einsum("nk,nk->n", share, self.open[self.faces[np.maximum(face, 0)]])
            solid = found & (got[:, 3] > 0.45)
            colour[solid] = got[solid, :3] * (0.35 + 0.65 * sky[solid])[:, None]; face_of[solid] = face[solid]; done |= solid
            start = np.where(found[:, None] & ~solid[:, None], start + way * (np.where(found, far, 0) + 1e-3)[:, None], start)
        left = np.nonzero(~done)[0]
        if len(left):
            _, near = cKDTree(at[done]).query(at[left]); colour[left] = colour[done][near]; face_of[left] = face_of[done][near]
        return colour, face_of
