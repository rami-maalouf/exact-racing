// exact draws a small picture of its own under this page, where nobody sees it. it asks for twenty-two shaders for that,
// as for any game, and draws with five of them. a browser that has never met them builds each one as soon as it is asked,
// and nothing else reaches the graphics chip meanwhile: almost two seconds of a first visit. so here a shader waits until
// the engine draws with it.
export function patient({ GPUDevice, GPURenderPassEncoder, GPURenderBundleEncoder, GPUComputePassEncoder }) {
  if (!GPUDevice) return;
  function wait(create, ...passes) {
    const build = GPUDevice.prototype[create];
    GPUDevice.prototype[create] = function (plan) {
      let built;
      const pipeline = () => (built ??= build.call(this, plan));
      return { pipeline, getBindGroupLayout: (group) => pipeline().getBindGroupLayout(group) };
    };
    for (const { prototype } of passes) {
      const { setPipeline } = prototype;
      prototype.setPipeline = function (shader) {
        setPipeline.call(this, shader.pipeline());
      };
    }
  }
  wait("createRenderPipeline", GPURenderPassEncoder, GPURenderBundleEncoder);
  wait("createComputePipeline", GPUComputePassEncoder);
}
patient(globalThis);
