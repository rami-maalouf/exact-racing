import * as T from "../../three.js";

// a value between measured ones.
export function table(...rows) {
  return (s) => {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < s) i++;
    const [[a, from], [b, to]] = [rows[i - 1], rows[i]];
    return T.MathUtils.lerp(from, to, T.MathUtils.clamp((s - a) / (b - a), 0, 1));
  };
}

// a place on a line of corners: metres along it, metres to its right and the height.
export function route(...corners) {
  const legs = corners.slice(1).map(([x, z], i) => {
    const [a, b] = corners[i],
      long = Math.hypot(x - a, z - b);
    return { a, b, long, u: (x - a) / long, v: (z - b) / long };
  });
  return (s, side, y) => {
    let k = 0;
    while (k < legs.length - 1 && s > legs[k].long) s -= legs[k++].long;
    const { a, b, u, v } = legs[k];
    return new T.Vector3(a + u * s - v * side, y, b + v * s + u * side);
  };
}

// bars and blocks that come and go together are one draw.
export function frame(ctx) {
  const parts = [],
    up = new T.Vector3(0, 1, 0);
  const put = (right, top, back, middle, color) =>
    parts.push([new T.Matrix4().makeBasis(right, top, back).setPosition(middle), color]);
  // a bar from one place to the other, w wide and t thick.
  function bar(a, b, w, t, color) {
    const way = new T.Vector3().subVectors(b, a),
      long = way.length();
    way.divideScalar(long);
    const right = new T.Vector3().crossVectors(way, Math.abs(way.y) > 0.99 ? new T.Vector3(1, 0, 0) : up).normalize(),
      top = new T.Vector3().crossVectors(right, way);
    put(right.multiplyScalar(w), top.multiplyScalar(t), way.multiplyScalar(-long), a.clone().lerp(b, 0.5), color);
  }
  // something upright on a line, w across it and d along it.
  function post(at, s, side, foot, top, w, d, color) {
    const right = at(s, side + 1, 0).sub(at(s, side, 0));
    const back = new T.Vector3().crossVectors(right, up);
    put(right.multiplyScalar(w), new T.Vector3(0, top - foot, 0), back.multiplyScalar(d), at(s, side, (foot + top) / 2), color);
  }
  // steel triangles between a lower and an upper line. the road hides one of the two lines.
  function lattice(at, from, to, panel, sides, low, high, w, color, lines = [low, high]) {
    const count = Math.max(2, Math.round((to - from) / panel)),
      step = (to - from) / count;
    for (const side of sides)
      for (let i = 0; i < count; i++) {
        const [s, e] = [from + i * step, from + (i + 1) * step];
        for (const y of lines) bar(at(s, side, y(s)), at(e, side, y(e)), w, w, color);
        if (i % 2) bar(at(s, side, high(s)), at(e, side, low(e)), w * 0.8, w * 0.8, color);
        else bar(at(s, side, low(s)), at(e, side, high(e)), w * 0.8, w * 0.8, color);
        if (i) bar(at(s, side, low(s)), at(s, side, high(s)), w * 0.6, w * 0.6, color);
      }
  }
  function finish(name, range = 1e5) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), parts.length);
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new T.Color(color));
    });
    mesh.name = name;
    ctx.structure(mesh, range);
  }
  return { bar, post, lattice, finish };
}

export const pairs = (row) => row.slice(1).map((v, i) => [row[i], v]);
export const steps = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
