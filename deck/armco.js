import * as T from "./three.js";
import { brush, forgetPicture } from "./brush.js";
import { light } from "./light.js";
import { tubes } from "./tubes.js";

// a painter makes the picture once, and the page forgets it when the graphics chip has it. without a painter somebody
// paints it again and again.
export function panel(width, height, paint) {
  const image = document.createElement("canvas");
  image.width = width;
  image.height = height;
  const ink = brush(image),
    map = new T.CanvasTexture(image);
  if (paint) {
    paint(ink);
    map.onUpdate = forgetPicture;
  }
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export function zinc(c) {
  // formed steel ribs, lapped seams, washer and fastener heads
  const finish = c.createLinearGradient(0, 0, 0, 48);
  [
    "#adb4b1",
    "#e9e9e3",
    "#d7d9d2",
    "#8b9190",
    "#525b61",
    "#3c434c",
    "#868881",
    "#bdbdb4",
    "#a1a6a3",
    "#555963",
    "#242731",
  ].forEach((color, i) => finish.addColorStop(i / 10, color));
  for (let y = 0; y < 144; y += 48) {
    c.save();
    c.translate(0, y);
    c.fillStyle = finish;
    c.fillRect(0, 0, 864, 48);
    for (let x = 0; x < 864; x += 288) {
      for (const j of [0, 12]) {
        c.fillStyle = "#464845";
        c.fillRect(x + j, 20, 6, 6);
        c.fillStyle = "#cbc7be";
        c.fillRect(x + j + 1, 20, 4, 3);
      }
    }
    c.restore();
  }
  c.fillStyle = "#17243588";
  c.fillRect(832, 0, 3, 144);
  c.fillStyle = "#e3e7e6aa";
  c.fillRect(835, 0, 1, 144);
  const shade = c.createLinearGradient(0, 0, 0, 144);
  shade.addColorStop(0, "#121d2300");
  shade.addColorStop(1, "#0d121964");
  c.fillStyle = shade;
  c.fillRect(0, 0, 864, 144);
}

export function wires(c) {
  c.strokeStyle = "#252f39b0";
  c.lineWidth = 1.15;
  for (let x = -384; x < 1152; x += 12) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 384, 384);
    c.moveTo(x, 0);
    c.lineTo(x - 384, 384);
    c.stroke();
  }
  for (let y = 0; y < 384; y += 96) {
    c.fillStyle = "#19232be6";
    c.fillRect(0, y, 768, 2);
  }
}

// barriers keep what hit them. rubber runs along them where cars touched, dirt climbs from
// their feet, and no two stretches are alike. the marks are those of the road, but shorter. `share` is how much of it.
export function weather(material, wear, share = 1) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light, { wear: { value: wear }, share: { value: share } });
    // where a car has hit the wall changes slowly, so the corners of a panel know it.
    shader.vertexShader = shader.vertexShader
      .replace("#include <uv_pars_vertex>", "#include <uv_pars_vertex>\nuniform sampler2D wear;\nvarying float vHit;")
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvHit = smoothstep(.42, .52, textureLod(wear, vec2(.13, vMapUv.x * .031), 4.).b);",
      );
    // one soft read is enough for marks on a wall that the eye sees from the side.
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\nuniform sampler2D wear;\nuniform float share;\nvarying float vHit;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 at = vec2(.42 + .16 * vMapUv.y, vMapUv.x * .43), dx = 1024. * dFdx(at), dy = 1024. * dFdy(at);
        vec3 mark = textureLod(wear, at, .25 * log2(max(dot(dx, dx) * dot(dy, dy), 1.))).rgb;
        float scrape = share * vHit * smoothstep(.1, .5, mark.r) * smoothstep(0., .25, vMapUv.y) * (1. - smoothstep(.7, 1., vMapUv.y));
        float dirt = share * (1. - smoothstep(0., .6, vMapUv.y)) * (.3 + mark.b);
        diffuseColor.rgb *= (.75 + .5 * mark.b) * (1. - .8 * scrape);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.11, .09, .062), min(.85, dirt));`,
      );
  };
  return material;
}

function strip(mesh, material) {
  const pos = [],
    uv = [],
    idx = [];
  return {
    add(i, a, b, bottom, top) {
      const k = pos.length / 3;
      pos.push(a[0], bottom, a[1], b[0], bottom, b[1], b[0], top, b[1], a[0], top, a[1]);
      uv.push(i, 0, i + 1, 0, i + 1, 1, i, 1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    },
    finish() {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      mesh(g, material);
    },
  };
}

// beside the sea and the salt pans the rail is open: a kerb of stone, posts and two tubes. the driver looks through it at
// the water.
// on the outside of a corner the red and white wall stays, half as high, under the upper tube.
const STONE = 0xcfc4ae,
  CREAM = [232, 224, 206];
const water = (s, side) => (side < 0 ? s > 1284 || s < 176 : (s > 145 && s < 445) || (s > 500 && s < 736) || (s > 790 && s < 965));
function open({ block, shadow, offset, pipes }, { a, b, side, middle, centre, length, padded, colour }) {
  const high = padded ? 0.52 : 0.18;
  block(centre, 0, 0, high / 2 - 0.05, padded ? 0.4 : 0.36, high + 0.1, length + 0.05, colour);
  const at = (p, y, r) => {
    const [x, z] = offset(p, side * 12.2);
    return [x, y, z, r];
  };
  for (const y of padded ? [0.95] : [0.95, 0.56]) pipes.push([at(a, y, 0.04), at(b, y, 0.04), CREAM]);
  for (const post of [a, middle]) pipes.push([at(post, 0, 0.045), at(post, 0.99, 0.045), CREAM]);
  shadow(centre, 0, 0, 0.7, length + 0.1, high);
}

export function guardrails(track, { scene, offset, mesh, block, shadow, texture, steel, red, white, black }) {
  const iron = new T.MeshLambertMaterial({ map: panel(864, 144, zinc), side: T.DoubleSide });
  const rails = strip(mesh, weather(iron, texture("wear")));
  const wire = new T.MeshBasicMaterial({
    map: panel(768, 384, wires),
    transparent: true,
    // no light work for the air between the wires.
    alphaTest: 0.01,
    depthWrite: false,
    side: T.DoubleSide,
  });
  wire.forceSinglePass = true;
  const net = strip(mesh, wire);
  const count = Math.ceil(track.length / 6),
    pipes = [];
  for (let i = 0; i < count; i++) {
    const s = (track.length * i) / count;
    const a = track.at(s),
      b = track.at((track.length * (i + 1)) / count);
    for (const side of [-1, 1]) {
      const [x, z] = offset(a, side * 12.2),
        [u, v] = offset(b, side * 12.2);
      const length = Math.hypot(u - x, v - z);
      const centre = { x: (x + u) / 2, z: (z + v) / 2, h: Math.atan2(u - x, z - v) };
      const padded = Math.abs(a.bend) > 0.012 && side * a.bend < 0;
      const colour = padded ? (i % 3 ? white : red) : steel;
      if (water(s, side)) {
        const middle = track.at((track.length * (i + 0.5)) / count);
        open({ block, shadow, offset, pipes }, { a, b, side, middle, centre, length, padded, colour: padded ? colour : STONE });
        continue;
      }
      block(centre, 0, 0, 0.41, 0.45, 1.02, length + 0.065, colour);
      if (!padded) {
        rails.add(i, offset(a, side * 11.91), offset(b, side * 11.91), -0.01, 0.93);
      } else {
        block(centre, -side * 0.24, 0, 0.1, 0.075, 0.12, length + 0.03, black);
      }
      block(centre, -side * 0.23, 0, 0.94, 0.12, 0.055, length + 0.025, padded ? white : 0x969b99);
      shadow(centre, 0, 0, 1.12, length + 0.1, 0.46);
      // the high mesh protects people, so it only stands before the paddock and the stands. elsewhere the view stays open.
      const guarded = side > 0 ? s < 145 || s > 2353 || (s > 960 && s < 1035) : s > 640 && s < 715;
      if (guarded) {
        net.add(i, offset(a, side * 12.44), offset(b, side * 12.44), 0.91, 3.94);
        block(centre, side * 0.24, 0, 3.93, 0.066, 0.064, length + 0.05, 0x434951);
        block(centre, side * 0.24, 0, 2.48, 0.043, 0.033, length + 0.05, 0x313537);
        block(a, side * 12.44, 0, 2.02, 0.13, 4.1, 0.12, 0x485056);
        block(a, side * 12.23, 0, 4.28, 0.09, 0.82, 0.09, 0x485056, 0.61 * side);
        block(centre, side * -0.18, 0, 4.58, 0.04, 0.033, length + 0.05, 0x475051);
      } else {
        block(a, side * 12.46, 0, 0.51, 0.1, 1.14, 0.11, 0x51585d);
      }
    }
  }
  rails.finish();
  tubes(scene, pipes);
  net.finish();
}
