import * as T from "./three.js";

// the same afternoon light drives the road shadows, car highlights and sun path.
export const sun = new T.Vector3(-0.68, 0.49, -0.52).normalize();

export function daylight(scene, texture, density = 0.00255) {
  const light = new T.DirectionalLight(0xffead0, 3.1);
  light.position.copy(sun);
  scene.add(light, new T.HemisphereLight(0xc9e2fc, 0xb1a08a, 1.34));
  scene.fog = new T.FogExp2(0xc6d2d9, density);

  const clouds = texture("clouds");
  clouds.mapping = T.EquirectangularReflectionMapping;
  scene.environment = clouds;
  scene.environmentIntensity = 0.66;
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      uniforms: {
        clouds: { value: texture("alpine") },
        sun: { value: sun },
        hills: { value: density < 0.00255 ? 1 : 0 },
      },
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
      uniform float hills;
      uniform sampler2D clouds;
      void main() {
        vec3 d = normalize(ray);
        float y = max(0., d.y);
        float u = .205 - atan(d.z, d.x) / 6.283185;
        float v = .533 + asin(d.y) * .375;
        v = mix(v, .651 + asin(y) * .24, hills);
        vec2 uv=vec2(u,clamp(v*2.-1.,.018,.992));
        // unwrap the equirectangular seam before choosing the mip level.
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        dx.x-=floor(dx.x+.5);
        dy.x-=floor(dy.x+.5);
        vec3 photo = textureGrad(clouds,uv,dx,dy).rgb;
        float warmth = pow(max(dot(d,sun),0.),5.);
        vec3 sky = mix(photo * vec3(1.05,1.,.94),vec3(.82,.81,.77),.085*exp(-y*5.));
        sky += vec3(1.,.71,.40) * (.14*warmth + .88*pow(warmth,45.));
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
}

export function coast(scene, { mesh, box, stone, random, texture }) {
  daylight(scene, texture);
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
        gl_FragColor = vec4(mix(sea,vec3(.39,.482,.50), smoothstep(65.,1320.,length(view))),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(180, -2.8, 0);
  scene.add(sea);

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
    const x = east ? 614 + rise : -30 + random() * 590;
    const z = east ? -244 + random() * 470 : -390 - rise;
    const h = rise * 0.11 + 4 + random() * 9;
    const w = 7 + random() * 9,
      depth = 6 + random() * 6;
    const paint = new T.Color([0xc69e87, 0xd5cabc, 0xe5ccaa, 0xb6afa4, 0xe6dbc1][i % 5]);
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
    red = 0xa03c2d;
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
