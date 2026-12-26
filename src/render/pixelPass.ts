import * as THREE from 'three';

/**
 * The frame's shared pixel grid and colour grade.
 *
 * Sprites, clouds, road and terrain are authored at different resolutions
 * and by different hands. Drawing the 3D view into one coarse grid, then
 * pushing every cell through the same grade, is what makes them read as one
 * picture: nothing on screen can be finer than a cell, and no colour skips
 * the palette's bias toward moss, teal shadow and cream light.
 */
export interface PixelPassParams {
  enabled: boolean;
  /** Target grid height in cells. The real count is the nearest whole-pixel scale. */
  rows: number;
  /** 1 leaves saturation alone. */
  saturation: number;
  /** How far pure greens lean toward olive, 0–1. */
  moss: number;
  /** Strength of the S-curve, 0–1. */
  contrast: number;
  /** Colour steps per channel. Fewer is more posterised. */
  levels: number;
}

export const DEFAULT_PIXEL_PASS: Readonly<PixelPassParams> = {
  enabled: true,
  rows: 360,
  saturation: 1.16,
  moss: 0.85,
  contrast: 0.35,
  levels: 30,
};

/** Scene samples per cell on each axis. Averaging them keeps thin branches from flickering. */
export const SAMPLES = 2;

export interface PixelGrid {
  /** Drawing-buffer pixels per cell. Whole, so every cell is the same size. */
  scale: number;
  cols: number;
  rows: number;
}

/** The grid for a drawing buffer: whole-pixel cells, rounded up to cover the edges. */
export function pixelGrid(width: number, height: number, targetRows: number): PixelGrid {
  const scale = Math.max(1, Math.round(height / Math.max(1, targetRows)));
  return {
    scale,
    cols: Math.max(1, Math.ceil(width / scale)),
    rows: Math.max(1, Math.ceil(height / scale)),
  };
}

const VERTEX = `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAGMENT = `
uniform sampler2D frame;
uniform vec2 grid;
uniform float cell;
uniform float saturation;
uniform float moss;
uniform float contrast;
uniform float levels;

float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

void main() {
  vec2 at = floor(gl_FragCoord.xy / cell);
  // The cell centre sits between its samples, so one linear tap averages them.
  vec3 c = clamp(texture2D(frame, (at + 0.5) / grid).rgb, 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));

  // Green that leads both other channels turns toward olive.
  float lead = max(0.0, c.g - max(c.r, c.b)) * moss;
  c += vec3(lead * 0.62, -lead * 0.1, lead * 0.06);

  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // Dull colours get the full push; ones already vivid, like larch gold, are held back.
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, mix(saturation, 0.86, smoothstep(0.3, 0.75, chroma)));
  // The curve fades out in the dark, where it would crush the night to black.
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast * smoothstep(0.05, 0.4, l));
  // Teal ink in the shadows, cream in the lights.
  float dark = (1.0 - l) * (1.0 - l);
  c += vec3(-0.012, 0.006, 0.022) * dark;
  c *= mix(vec3(1.0), vec3(1.03, 1.0, 0.95), l * l);

  float d = (bayer4(at) - 0.47) * 0.6;
  c = floor(clamp(c, 0.0, 1.0) * levels + 0.5 + d) / levels;
  gl_FragColor = vec4(c, 1.0);
}`;

export class PixelPass {
  private params: PixelPassParams = { ...DEFAULT_PIXEL_PASS };
  private readonly target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly size = new THREE.Vector2();

  constructor() {
    // Half float: the scene is linear here, and 8 bits would band the night.
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        frame: { value: this.target.texture },
        grid: { value: new THREE.Vector2(1, 1) },
        cell: { value: 1 },
        saturation: { value: 1 },
        moss: { value: 0 },
        contrast: { value: 0 },
        levels: { value: 32 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  getParams(): PixelPassParams {
    return { ...this.params };
  }

  setParams(partial: Partial<PixelPassParams>): void {
    this.params = { ...this.params, ...partial };
  }

  /** Draw `scene` to the canvas through the grid. The viewport must cover the full buffer. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.params.enabled) {
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(this.size);
    const grid = pixelGrid(this.size.x, this.size.y, this.params.rows);
    this.target.setSize(grid.cols * SAMPLES, grid.rows * SAMPLES);
    const u = this.material.uniforms;
    (u['grid']?.value as THREE.Vector2).set(grid.cols, grid.rows);
    this.setUniform('cell', grid.scale);
    this.setUniform('saturation', this.params.saturation);
    this.setUniform('moss', this.params.moss);
    this.setUniform('contrast', this.params.contrast);
    this.setUniform('levels', this.params.levels);

    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }

  private setUniform(name: string, value: number): void {
    const uniform = this.material.uniforms[name];
    if (uniform) uniform.value = value;
  }
}
