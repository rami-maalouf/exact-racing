import * as T from "./three.js";

// the same afternoon light drives the road shadows, car highlights and sun path.
export const sun = new T.Vector3(-0.68, 0.49, -0.52).normalize();

export function coast(scene, { mesh, box, stone, random, texture }) {
  const light = new T.DirectionalLight(0xffe0b0, 2.3);
  light.position.copy(sun);
  scene.add(light, new T.HemisphereLight(0xd4e7ff, 0xe4b790, 1.72));
  scene.fog = new T.FogExp2(0xefe1cf, 0.00153);

  const clouds = texture("clouds");
  clouds.mapping = T.EquirectangularReflectionMapping;
  scene.environment = clouds;
  scene.environmentIntensity = 0.66;
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      uniforms: { clouds: { value: clouds }, sun: { value: sun } },
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.)).xyww;
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform vec3 sun;
      uniform sampler2D clouds;
      void main() {
        vec3 d = normalize(ray);
        float y = max(0., d.y);
        float u = atan(d.z, d.x) / 6.283185 + .97;
        vec3 photo = texture2D(clouds, vec2(u, .5 + atan(y * 1.72) * .35)).rgb;
        float brightness = clamp(photo.g - .35 * photo.b, .0, .8);
        vec3 sky = mix(vec3(.58,.77,.9),vec3(.034,.22,.51),smoothstep(.0,.68,y));
        sky = mix(sky, vec3(1.,.96,.9),brightness);
        float horizon = exp(-y * 9.);
        float facing = max(0., dot(d,sun));
        sky = mix(sky,vec3(1.,.74,.54), horizon * .88);
        sky += vec3(.20,.085,.01) * exp(-y * 4.) * smoothstep(.25, .92, -d.x);
        sky += vec3(1.,.62,.31) * (.26 * pow(facing,7.) + pow(facing, 240.) + 2. * pow(facing,3400.));
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  const sea = new T.Mesh(
    new T.PlaneGeometry(3800, 3800),
    new T.ShaderMaterial({
      uniforms: {
        sun: { value: sun },
        waves: { value: texture("concrete_wall_004_Diffuse") },
        time: { value: 0 },
      },
      vertexShader: `
      varying vec3 p;
      void main(){
        p = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
      fragmentShader: `
      varying vec3 p;
      uniform vec3 sun;
      uniform sampler2D waves;
      uniform float time;
      void main() {
        vec3 view = cameraPosition - p;
        vec3 d = normalize(view);
        vec2 q = p.xz * vec2(.047,.16);
        float n = texture2D(waves, q + vec2(.0,time*.018)).r
                + texture2D(waves, q.yx * .36 - time*.011).r;
        float line = clamp(.41 + (n-.65) * 1.25 + sin(p.z*.7+time+n*16.)*.16,0.,1.);
        vec3 sea = mix(vec3(.009,.15,.23),vec3(.035,.47,.54),line);
        float shine = pow(max(0., dot(reflect(-d,vec3(0.,1.,0.)),sun)),16.);
        sea += vec3(1.,.86,.61) * shine * smoothstep(.79,1.,line);
        gl_FragColor = vec4(mix(sea,vec3(.86,.8,.72), smoothstep(110.,1450.,length(view))),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(180, -2.8, 0);
  scene.add(sea);

  // layered, eroded limestone ridges. leave an opening to the southwest for the bay.
  const colour = new T.Color();
  for (let layer = 0; layer < 3; layer++) {
    const pos = [],
      cols = [],
      uv = [],
      ids = [];
    const rows = 13,
      steps = 354;
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * 5.8 - 2.84;
      const peak =
        84 +
        layer * 63 +
        39 * Math.sin(angle * 4 + layer) +
        28 * Math.cos(angle * 13 + layer * 7) +
        12 * Math.cos(angle * 32) +
        random() * 20;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const coast = Math.max(0, -angle - 1.45);
        const distance =
          437 + layer * 235 + t * 235 + Math.sin(17 * angle + layer) * 31 + random() * 10 + coast * 241;
        const crest = Math.pow(Math.sin(t * Math.PI), 1.4);
        const h = Math.max(0, peak) * crest * Math.min(1, i / 33, (steps - i) / 46) - 12;
        pos.push(250 + Math.sin(angle) * distance, h, -Math.cos(angle) * distance);
        uv.push(i / 11 + t * 1.17, t * 3.6 + i * 0.027);
        colour.set(h < 52 && layer === 0 ? 0x415b44 : h < 88 ? 0x6e6a66 : 0x777b87);
        colour.multiplyScalar(1.28 + random() * 0.91);
        cols.push(colour.r, colour.g, colour.b);
        const k = i * (rows + 1) + j;
        if (i && j) ids.push(k - rows - 2, k - 1, k, k - rows - 2, k, k - rows - 1);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    geo.setIndex(ids);
    mesh(
      geo,
      new T.MeshLambertMaterial({
        map: texture("concrete_wall_004_Diffuse"),
        vertexColors: true,
        flatShading: true,
        side: T.DoubleSide,
      }),
    );
  }

  // walls use a repeating window bay so every storey gets shutters, a sill and a balcony.
  const windows = document.createElement("canvas");
  windows.width = windows.height = 128;
  const c = windows.getContext("2d");
  function paint(x, y, w, h, colour) {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  }
  paint(0, 0, 128, 128, "#fffbed");
  paint(29, 16, 74, 81, "#bda38c");
  paint(40, 21, 48, 74, "#38454b");
  paint(42, 27, 44, 43, "#70818a");
  paint(63, 21, 3, 73, "#e9dece");
  paint(19, 21, 19, 74, "#345350");
  paint(90, 21, 19, 74, "#345350");
  paint(15, 101, 94, 15, "#90785f");
  for (let i = 0; i < 14; i++) paint(21 + i * 6, 73, 2, 25, "#292d31");
  paint(20, 72, 87, 4, "#34404d");
  paint(16, 97, 96, 6, "#fffbed");
  const map = new T.CanvasTexture(windows);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  const walls = [],
    faces = [],
    wallUV = [],
    tints = [];
  for (let i = 0; i < 190; i++) {
    const east = random() < 0.5;
    const rise = 88 * random();
    const x = east ? 566 + rise : -30 + random() * 590;
    const z = east ? -244 + random() * 470 : -345 - rise;
    const h = rise * 0.24 + 5 + random() * 9;
    const w = 7 + random() * 9,
      depth = 6 + random() * 6;
    const paint = new T.Color([0xeeb999, 0xffeed7, 0xf1c189, 0xd3ccbb, 0xf7eccb][i % 5]);
    const corners = [
      [x - w / 2, z - depth / 2],
      [x - w / 2, z + depth / 2],
      [x + w / 2, z + depth / 2],
      [x + w / 2, z - depth / 2],
    ];
    for (let j = 0; j < 4; j++) {
      const a = corners[j],
        b = corners[(j + 1) % 4],
        k = walls.length / 3;
      walls.push(a[0], -1, a[1], b[0], -1, b[1], b[0], h, b[1], a[0], h, a[1]);
      const bays = Math.round((j % 2 ? w : depth) / 3),
        storeys = Math.ceil(h / 3.3);
      wallUV.push(0, 0, bays, 0, bays, storeys, 0, storeys);
      faces.push(k, k + 1, k + 2, k, k + 2, k + 3);
      for (let v = 0; v < 4; v++) tints.push(paint.r, paint.g, paint.b);
    }
    box(x, h + 0.42, z, w + 0.5, 0.84, depth + 0.5, i % 5 ? 0xa75438 : 0xe0c1a2);
    if (i % 2) box(x + 2, h + 1, z, 1, 2, 1, 0xffeace);
  }
  const villas = new T.BufferGeometry();
  villas.setAttribute("position", new T.Float32BufferAttribute(walls, 3));
  villas.setAttribute("uv", new T.Float32BufferAttribute(wallUV, 2));
  villas.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  villas.setIndex(faces);
  villas.computeVertexNormals();
  mesh(villas, new T.MeshLambertMaterial({ map, vertexColors: true }));

  // a lighthouse just offshore is visible as the cars rejoin the main straight.
  const white = 0xfff0d4,
    red = 0xe84127;
  for (let i = 0; i < 24; i++) {
    const a = i * 2.399;
    stone(-156 + 16 * Math.cos(a), -2.35, 192 + 13 * Math.sin(a), 22, 11, 18, 0x907e68);
  }
  for (let i = 0; i < 5; i++) {
    const band = mesh(
      new T.CylinderGeometry(5.2 - i * 0.43, 5.63 - i * 0.43, 6, 20),
      new T.MeshLambertMaterial({ color: i % 2 ? red : white }),
    );
    band.position.set(-156, 3 + i * 6, 192);
  }
  box(-156, 30, 192, 9, 0.66, 9, 0x333539);
  box(-156, 31.8, 192, 5, 3, 5, 0xffce74);
  box(-156, 33.5, 192, 6, 0.58, 6, 0x333539);
  box(-156, 35.1, 192, 0.19, 4.2, 0.19, white);
  for (const a of [-1, 1]) {
    box(-156 + a * 4.38, 31.25, 192, 0.16, 0.15, 8.9, 0x343239);
    box(-156, 31.25, 192 + a * 4.38, 8.9, 0.15, 0.16, 0x343239);
    for (let i = -2; i <= 2; i++) {
      box(-156 + a * 4.38, 30.7, 192 + i * 2.14, 0.12, 1.2, 0.12, 0x343239);
      box(-156 + i * 2.14, 30.7, 192 + a * 4.38, 0.12, 1.2, 0.12, 0x343239);
      box(-156 + a * 2.5, 31.8, 192 + i * 1.25, 0.14, 3, 0.13, 0x312d2e);
      box(-156 + i * 1.25, 31.8, 192 + a * 2.5, 0.13, 3, 0.14, 0x312d2e);
    }
  }
  for (let i = 0; i < 5; i++) {
    box(
      -156 + (5.54 - i * 0.43) * 0.71,
      3 + i * 6,
      192 - (5.54 - i * 0.43) * 0.7,
      0.86,
      1.74,
      0.37,
      0x293339,
      0.79,
    );
  }

  // the waterline is studded with rocks, breakwaters and moored sloops.
  for (let i = 0; i < 390; i++) {
    const width = 4 + random() * 10;
    const west = i < 225;
    stone(
      west ? -33 - random() * 9 : random() * 710 - 35,
      -2.8,
      west ? random() * 765 - 378 : 393 + random() * 7,
      width,
      2 + random() * 2.3,
      width * 0.88,
      random() < 0.5 ? 0x9f8873 : 0xbaaa8e,
    );
  }
  const sails = [];
  for (let i = 0; i < 40; i++) {
    const west = i % 2;
    const x = west ? -66 - random() * 300 : random() * 620;
    const z = west ? random() * 720 - 326 : 461 + random() * 192;
    const h = 10 + random() * 13;
    box(x, -2.26, z, 10, 1.4, 3, 0xeee9d6);
    box(x, -1.65, z, 6, 1, 3, 0x39505c);
    box(x, h / 2 - 2, z, 0.13, h, 0.13, 0xddd8c6);
    sails.push(
      x,
      -0.3,
      z,
      x + 5.7,
      -0.3,
      z,
      x,
      h - 2,
      z,
      x - 0.3,
      -0.3,
      z,
      x - 4,
      -0.3,
      z,
      x - 0.3,
      h - 5,
      z,
    );
  }
  const sail = new T.BufferGeometry();
  sail.setAttribute("position", new T.Float32BufferAttribute(sails, 3));
  mesh(sail, new T.MeshBasicMaterial({ color: 0xfff9ed, side: T.DoubleSide }));
  return (time) => {
    sea.material.uniforms.time.value = time;
  };
}
