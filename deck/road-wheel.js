import * as T from "./three.js";

// the hub turns around x, with the outside face at positive x. both sides
// of the car share these two indexed meshes, including all the small parts.
export function wheel(radius, width, finish, spokes) {
  const face = width / 2;
  const lathe = (profile, segments = 48) =>
    new T.LatheGeometry(profile.map(([r, x]) => new T.Vector2(r * radius, x * face)), segments).rotateZ(-Math.PI / 2);

  // the two grooves break the crown into three ribs. the sidewall stripe is
  // part of the rubber itself, so it follows the tyre under compression.
  const wall = [
    [0.6, -0.9], [0.72, -0.985], [0.81, -1], [0.913, -0.96], [0.975, -0.84], [0.996, -0.73],
    [1, -0.32], [0.98, -0.305], [0.98, -0.26], [1, -0.245],
    [1, 0.245], [0.98, 0.26], [0.98, 0.305], [1, 0.32],
    [0.996, 0.73], [0.975, 0.84], [0.913, 0.96], [0.881, 0.978],
    [0.873, 0.986], [0.795, 1], [0.709, 0.985], [0.7, 0.975], [0.66, 0.965], [0.6, 0.91],
  ];
  const tread = lathe(wall);
  const { uv } = tread.attributes;
  const tint = new Float32Array(3 * uv.count);
  const black = new T.Color(0x24272c), groove = new T.Color(0x11141a), ivory = new T.Color(0xe8e0cb);
  for (let i = 0; i < uv.count; i++) {
    const [r, x] = wall[i % wall.length];
    // the shared tread shader samples across the tyre in u, around it in v.
    uv.setXY(i, 0.5 + 0.5 * x, uv.getX(i));
    const stripe = !spokes && x > 0 && r >= 0.709 && r <= 0.873;
    const color = stripe ? ivory : r === 0.98 ? groove : black;
    color.toArray(tint, 3 * i);
  }
  tread.setAttribute("color", new T.BufferAttribute(tint, 3));
  const rubber = new T.MeshStandardMaterial({ name: "Rubber", vertexColors: true, roughness: 0.81 });

  const pieces = [];
  function add(geometry, hex) {
    const color = new T.Color(hex);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) color.toArray(colors, 3 * i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    geometry.deleteAttribute("uv");
    pieces.push(geometry);
  }
  // a dark barrel, then a rolled bright lip with a recessed inner shoulder.
  add(lathe([[0, -0.93], [0.6, -0.93], [0.615, -0.9], [0.615, 0.91], [0.553, 0.91], [0.553, -0.88], [0, -0.88]]), 0x262932);
  add(lathe([[0.647, 0.939], [0.635, 0.99], [0.615, 1.012], [0.587, 1.012], [0.565, 0.975], [0.55, 0.884]]), 0xc6ced7);
  if (spokes) {
    // the machined rotor sits well back from the spokes, on a darker hat.
    add(lathe([[0.495, 0.32], [0.495, 0.47], [0.478, 0.5], [0.29, 0.5], [0.272, 0.46]], 32), 0x656970);
    add(lathe([[0.29, 0.455], [0.266, 0.545], [0.241, 0.585], [0, 0.585]], 32), 0x34363e);

    // a swept spoke changes width and depth on its way out to the rim.
    // each row is a cross section from the back, over the crown and back.
    const sections = [
      [0.16, 0.845, 0.092, 0], [0.265, 0.9, 0.072, 0.008],
      [0.47, 0.944, 0.055, 0.041], [0.566, 0.924, 0.085, 0.062],
    ];
    const bevel = [[0.85, 0.19], [-0.85, 0.19], [-1, 0.055], [-0.78, 0.012], [0, 0], [0.78, 0.012], [1, 0.055]];
    const points = [], triangles = [];
    for (const [r, x, half, sweep] of sections) {
      const start = points.length / 3;
      for (const [side, depth] of bevel) {
        points.push((x - depth) * face, r * radius, (sweep + side * half * Math.min(1, 6 / spokes)) * radius);
      }
      if (!start) continue;
      for (let i = 0; i < bevel.length; i++) {
        const a = start + i, b = start + ((i + 1) % bevel.length);
        triangles.push(a - bevel.length, a, b, a - bevel.length, b, b - bevel.length);
      }
    }
    const spoke = new T.BufferGeometry().setIndex(triangles);
    spoke.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    spoke.computeVertexNormals();
    for (let i = 0; i < spokes; i++) add(spoke.clone().rotateX(i * 2 * Math.PI / spokes), finish);

    add(lathe([[0.213, 0.55], [0.213, 0.87], [0.185, 0.933], [0.1, 0.933], [0.088, 0.91]], 32), finish);
    for (let i = 0; i < 5; i++) {
      const angle = i * 2 * Math.PI / 5;
      const lug = (profile, segments) => lathe(profile, segments).translate(0, 0.145 * radius, 0).rotateX(angle);
      add(lug([[0.041, 0.927], [0.037, 0.95], [0.018, 0.95]], 10), 0x17191e);
      add(lug([[0.026, 0.94], [0.026, 0.993], [0.021, 1.011], [0, 1.011]], 6), 0xc7cbd0);
    }
  } else {
    // a domed hubcap with a concentric reveal for the whitewall wheels.
    add(lathe([[0.564, 0.71], [0.54, 0.89], [0.48, 0.96], [0.415, 0.986], [0.376, 0.96], [0.335, 0.993], [0.22, 1.059], [0, 1.079]]), finish);
  }
  const cap = spokes ? 0.91 : 1.061;
  add(lathe([[0.104, cap - 0.04], [0.104, cap + 0.043], [0.085, cap + 0.079], [0, cap + 0.09]], 24), 0xb2bac5);
  const alloy = new T.MeshStandardMaterial({ name: "Alloy", vertexColors: true, metalness: 0.62, roughness: 0.32 });
  return [new T.Mesh(tread, rubber), new T.Mesh(T.mergeGeometries(pieces), alloy)];
}
