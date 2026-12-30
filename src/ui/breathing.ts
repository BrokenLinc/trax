import { TEMPERS, breathAt, type Temper } from './tempers.ts';

/** How much taller and wider an ordinary breath makes somebody, as shares of their picture. */
export const RISE = 0.028;
export const SWELL = 0.05;
/** Room round the picture for them to grow into. */
export const ROOM = 0.04;

const VERTEX = `
attribute vec2 corner;
varying vec2 at;
void main() {
  at = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/**
 * Measured up from the counter: the ribs widen, and all above them is lifted
 * whole. Nothing moves at the counter, or it would slide along it. Nor does
 * anybody sway: bent sideways, a painting looks like rubber.
 */
const FRAGMENT = `
precision highp float;
varying vec2 at;
uniform sampler2D picture;
uniform float breath;
void main() {
  vec2 p = vec2((at.x - 0.5) * ${(1 + ROOM * 2).toFixed(3)}, at.y * ${(1 + ROOM).toFixed(3)});
  p.y -= ${RISE} * breath * smoothstep(0.0, 0.5, p.y);
  float ribs = smoothstep(0.0, 0.25, p.y) * (1.0 - smoothstep(0.25, 0.6, p.y));
  p.x /= 1.0 + ${SWELL} * breath * ribs;
  p.x += 0.5;
  bool off = p.x < 0.0 || p.x > 1.0 || p.y > 1.0;
  gl_FragColor = off ? vec4(0.0) : texture2D(picture, vec2(p.x, 1.0 - p.y));
}`;

/** Slow enough to miss every other frame of the screen. */
const FRAME_MS = 1000 / 30;

/**
 * Makes whoever stands in `el` breathe, by bending their picture. It is drawn
 * at the screen's own pixels, so theirs slide rather than jump.
 */
export class Breathing {
  private readonly canvas = document.createElement('canvas');
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly gl = this.canvas.getContext('webgl', { premultipliedAlpha: true });
  private readonly breath: WebGLUniformLocation | null;
  private manner = TEMPERS.calm;
  private frame = 0;
  private drawnMs = -Infinity;

  constructor(private readonly el: HTMLElement) {
    this.breath = this.gl && setUp(this.gl);
  }

  /** Stand a picture up, in place of whoever was there. */
  show(picture: HTMLCanvasElement, temper: Temper): void {
    this.manner = TEMPERS[temper];
    const { gl, canvas } = this;
    const [w, h] = [parseFloat(picture.style.width), parseFloat(picture.style.height)];
    if (!gl || !this.breath || gl.isContextLost() || this.calm.matches || !w || !h) {
      this.el.replaceChildren(picture);
      return;
    }
    const [wide, tall] = [w * (1 + ROOM * 2), h * (1 + ROOM)];
    const px = Math.max(window.devicePixelRatio, 1);
    canvas.width = Math.round(wide * px);
    canvas.height = Math.round(tall * px);
    canvas.style.width = `${wide}px`;
    canvas.style.height = `${tall}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    this.el.replaceChildren(canvas);
    this.drawnMs = -Infinity;
    if (!this.frame) this.draw(performance.now());
  }

  private readonly draw = (nowMs: number): void => {
    this.frame = 0;
    // Gone from the page, or hidden with the rest of the bags.
    if (this.canvas.parentElement !== this.el || this.canvas.offsetParent === null) return;
    this.frame = requestAnimationFrame(this.draw);
    if (nowMs - this.drawnMs < FRAME_MS - 1) return;
    this.drawnMs = nowMs;
    const { gl, breath, manner } = this;
    if (!gl || !breath) return;
    gl.uniform1f(breath, manner.depth * breathAt(nowMs / 1000, manner.breath));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  /** Carry on after being out of sight. */
  wake(): void {
    if (!this.frame) this.draw(performance.now());
  }
}

function setUp(gl: WebGLRenderingContext): WebGLUniformLocation | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[scene] nobody will breathe', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  // Pictures come in any size, which WebGL 1 takes only like this.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return gl.getUniformLocation(program, 'breath');
}
