import * as T from "./three.js";

// copy just the surfaces of the player's actual car. batch the body and
// each axle pivot separately so a ghost never needs its own textures or rig.
function shell(part, lights) {
  part.updateWorldMatrix(true, true);
  const local = part.matrixWorld.clone().invert();
  const pieces = [];
  part.traverse((mesh) => {
    if (
      !mesh.isMesh ||
      (mesh.name === "gt-wing" && !mesh.visible) ||
      mesh.geometry.type === "PlaneGeometry" ||
      mesh.name === "Ink" ||
      mesh.name.startsWith("Lettering")
    )
      return;
    const material = mesh.material;
    const shape = mesh.geometry.clone();
    for (const name of Object.keys(shape.attributes)) {
      if (name !== "position" && name !== "normal") shape.deleteAttribute(name);
    }
    if (!shape.attributes.normal) shape.computeVertexNormals();
    shape.applyMatrix4(local.clone().multiply(mesh.matrixWorld));
    const paint = mesh.name === "Paint";
    const tone = material === lights ? 2 : paint ? 1 : 0.36;
    const tint = new Float32Array(shape.attributes.position.count).fill(tone);
    shape.setAttribute("tint", new T.BufferAttribute(tint, 1));
    pieces.push(shape);
  });
  return T.mergeGeometries(pieces);
}

// only the outside skin should tint the road. a depth pass after the racing
// line keeps overlapping bodywork, tyres and glass from stacking opacity.
export function ghostVehicle(rig, formula, reversed = false) {
  const root = new T.Group();
  const uniforms = { fade: { value: 0 }, braking: { value: 0 } };
  const vertexShader = `
    attribute float tint;
    varying float tone;
    varying vec3 n, eye;
    void main() {
      tone = tint;
      n = normalMatrix * normal;
      vec4 p = modelViewMatrix * vec4(position,1.);
      eye = -p.xyz;
      gl_Position = projectionMatrix * p;
    }`;
  const depth = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: "void main() { gl_FragColor = vec4(0.); }",
    transparent: true,
    colorWrite: false,
  });
  const colour = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: `
      uniform float fade, braking;
      varying float tone;
      varying vec3 n, eye;
      void main() {
        vec3 normal = normalize(n);
        float rim = pow(1.-max(0.,dot(normal,normalize(eye))),2.);
        float light = .52 + .48 * max(0.,dot(normal,vec3(.32,.85,.41)));
        vec3 teal = vec3(.015,.78,.94)*light*min(tone,1.);
        vec3 tint = mix(teal,vec3(.65,1.,1.),rim);
        if (tone > 1.5 && braking > .05) tint = vec3(1.,.08,.03);
        gl_FragColor = vec4(tint, fade*(.48+.44*rim));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    // three.js swaps EqualDepth and NotEqualDepth when reversedDepthBuffer is active.
    depthFunc: reversed ? T.NotEqualDepth : T.EqualDepth,
  });
  function add(shape) {
    const part = new T.Object3D();
    const mask = new T.Mesh(shape, depth);
    const skin = new T.Mesh(shape, colour);
    mask.renderOrder = 4;
    skin.renderOrder = 5;
    part.add(mask, skin);
    root.add(part);
    return part;
  }
  const body = add(shell(rig.body, rig.lights));
  const wheels = rig.wheels.map((wheel) => {
    const pivot = add(shell(wheel, rig.lights));
    pivot.position.copy(wheel.position).setY(wheel.userData.radius ?? rig.radius);
    pivot.scale.copy(wheel.scale);
    return pivot;
  });
  function update(car, opacity) {
    uniforms.fade.value = opacity;
    uniforms.braking.value = car.brake;
    for (const wheel of wheels) if (wheel.position.z > 0) wheel.rotation.y = -car.wheel;
    body.rotation.x = T.MathUtils.clamp(-car.ax * (formula ? 0.00063 : 0.0021), -0.027, 0.04);
    body.rotation.z = T.MathUtils.clamp(-car.ay * (formula ? 0.0006 : 0.0028), -0.042, 0.042);
  }
  return { root, body, update };
}
