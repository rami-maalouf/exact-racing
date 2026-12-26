import { expect, test } from "bun:test";
import { patient } from "../deck/unseen.js";

function browser() {
  const built = [], used = [];
  class GPUDevice {
    createRenderPipeline(plan) {
      built.push([this, plan]);
      return { plan, getBindGroupLayout: (group) => plan + group };
    }
    createComputePipeline(plan) {
      return this.createShader(plan);
    }
    createShader(plan) {
      built.push([this, plan]);
      return { plan };
    }
  }
  const pass = () =>
    class {
      setPipeline(shader) {
        used.push(shader.plan);
      }
    };
  return { built, used, GPUDevice, GPURenderPassEncoder: pass(), GPURenderBundleEncoder: pass(), GPUComputePassEncoder: pass() };
}

test("a shader of the engine is built when the engine first draws with it, once and on its own device", () => {
  const { built, used, ...page } = browser();
  patient(page);
  const device = new page.GPUDevice(),
    sky = device.createRenderPipeline("sky"),
    cull = device.createComputePipeline("cull");
  device.createRenderPipeline("never drawn");
  expect(built).toEqual([]);
  for (const pass of [new page.GPURenderPassEncoder(), new page.GPURenderPassEncoder(), new page.GPURenderBundleEncoder()])
    pass.setPipeline(sky);
  new page.GPUComputePassEncoder().setPipeline(cull);
  expect(used).toEqual(["sky", "sky", "sky", "cull"]);
  expect(built).toEqual([[device, "sky"], [device, "cull"]]);
});

test("a question about a shader builds it, and a browser without webgpu has nothing to wait for", () => {
  const { built, ...page } = browser();
  patient(page);
  expect(new page.GPUDevice().createRenderPipeline("sky").getBindGroupLayout(1)).toBe("sky1");
  expect(built.length).toBe(1);
  expect(() => patient({})).not.toThrow();
});
