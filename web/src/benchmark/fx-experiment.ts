export interface FxExperimentOptions { enabled: boolean; immediates: boolean; sharedBindings: boolean }

/** Controlled pulse/color workload, not the full Beatsmaxxer rack. The same
 * arithmetic and parameters run in every cell of the two-variable experiment. */
export class FxExperiment {
  pipeline!: GPURenderPipeline;
  private layout!: GPUBindGroupLayout;
  private uniforms: GPUBuffer[] = [];
  private groups = new WeakMap<GPUTexture, Map<number, GPUBindGroup>>();
  private parameters: Float32Array<ArrayBuffer>[] = [];
  private counters = { uniformWrites: 0, uniformBytes: 0, immediateUpdates: 0 };
  private buildMs = 0;
  private errors: string[] = [];
  constructor(private device: GPUDevice, readonly options: FxExperimentOptions) {}

  async init(count: number, format: GPUTextureFormat) {
    this.device.addEventListener('uncapturederror', event => this.errors.push(event.error.message));
    const { immediates, sharedBindings } = this.options;
    if (immediates && (!navigator.gpu.wgslLanguageFeatures.has('immediate_address_space') || this.device.limits.maxImmediateSize < 16))
      throw new Error('Immediates unsupported: this experiment never silently falls back');
    const started = performance.now();
    this.device.pushErrorScope('validation');
    let failure: unknown;
    try {
      this.layout = this.device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, ...(sharedBindings ? { externalTexture: {} } : { texture: {} }) },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        ...(!immediates ? [{ binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' as const } }] : [])
      ] });
      const code = `${immediates ? 'requires immediate_address_space;\nvar<immediate> u:vec4f;' : '@group(0) @binding(2) var<uniform> u:vec4f;'}
struct Out { @builtin(position) pos:vec4f, @location(0) uv:vec2f };
@vertex fn vs(@builtin(vertex_index) i:u32)->Out {
  let p=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i];
  var o:Out;o.pos=vec4f(p,0,1);o.uv=p*vec2f(.5,-.5)+vec2f(.5);return o;
}
@group(0) @binding(0) var tex:${sharedBindings ? 'texture_external' : 'texture_2d<f32>'};
@group(0) @binding(1) var smp:sampler;
@fragment fn fs(o:Out)->@location(0) vec4f {
  let rgb=${sharedBindings ? 'textureSampleBaseClampToEdge(tex,smp,clamp(o.uv,vec2f(0),vec2f(1)))' : 'textureSampleLevel(tex,smp,clamp(o.uv,vec2f(0),vec2f(1)),0.0)'}.rgb;
  let luminance=dot(rgb,vec3f(.2126,.7152,.0722));
  let color=mix(vec3f(luminance),rgb,u.y);
  let pulse=.88+.12*cos(u.x*6.2831853+u.z);
  return vec4f(clamp(mix(rgb,color*pulse,u.w),vec3f(0),vec3f(1)),1);
}`;
      const module = this.device.createShaderModule({ code });
      this.pipeline = await this.device.createRenderPipelineAsync({
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.layout], ...(immediates ? { immediateSize: 16 } : {}) }),
        vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] }
      });
      for (let i = 0; i < count; i++) {
        this.parameters.push(new Float32Array([0, .75, i * .1, .65]));
        if (!immediates) this.uniforms.push(this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      }
      if (sharedBindings) {
        const probe = this.device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING });
        this.bind(probe, 0, this.device.createSampler());
        probe.destroy();
      }
    } catch (error) { failure = error; }
    const validation = await this.device.popErrorScope();
    if (failure || validation) throw failure ?? new Error(validation!.message);
    this.buildMs = performance.now() - started;
  }

  bind(texture: GPUTexture, deck: number, sampler: GPUSampler) {
    let groups = this.groups.get(texture);
    if (!groups) { groups = new Map(); this.groups.set(texture, groups); }
    let group = groups.get(deck);
    if (!group) {
      group = this.device.createBindGroup({ layout: this.layout, entries: [
        { binding: 0, resource: texture.createView() }, { binding: 1, resource: sampler },
        ...(!this.options.immediates ? [{ binding: 2, resource: { buffer: this.uniforms[deck] } }] : [])
      ] });
      groups.set(deck, group);
    }
    return group;
  }
  prepare(beat: number) {
    this.parameters.forEach((data, deck) => {
      data[0] = beat;
      if (!this.options.immediates) {
        this.device.queue.writeBuffer(this.uniforms[deck], 0, data);
        this.counters.uniformWrites++; this.counters.uniformBytes += data.byteLength;
      }
    });
  }
  draw(pass: GPURenderPassEncoder, deck: number) {
    if (this.options.immediates) { pass.setImmediates(0, this.parameters[deck]); this.counters.immediateUpdates++; }
  }
  stats() { return { ...this.options, workload: 'pulse-v1', ...this.counters, pipelineBuildMs: this.buildMs, pipelineCount: 1, validationErrors: [...this.errors] }; }
  dispose() { this.uniforms.forEach(buffer => buffer.destroy()); }
}
