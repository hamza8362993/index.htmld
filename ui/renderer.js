/**
 * Renderer — the accelerated graphics engine behind the animated desktop
 * wallpaper. Prefers WebGL2 (a real fragment-shader animated gradient +
 * particle field) and transparently falls back to Canvas2D when WebGL is
 * unavailable, so the desktop always renders on Chrome, Edge and Firefox.
 * Also exposes a tiny tween/animation engine used by window open/close
 * transitions elsewhere in the UI.
 */
const VERTEX_SRC = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAGMENT_SRC = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
out vec4 fragColor;

float noise(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uResolution.x / uResolution.y;

  float t = uTime * 0.05;
  float wave = sin(p.x * 3.0 + t) * cos(p.y * 3.0 - t) * 0.5 + 0.5;
  float glow = smoothstep(0.9, 0.0, length(p - vec2(sin(t) * 0.6, cos(t * 0.7) * 0.4)));

  vec3 color = mix(uColorA, uColorB, wave);
  color += glow * 0.25;
  color += noise(uv * uResolution.xy * 0.02 + uTime) * 0.015;

  fragColor = vec4(color, 1.0);
}
`;

export class WallpaperRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = null;
    this.animationFrame = null;
    this.startTime = performance.now();
  }

  init() {
    const gl = this.canvas.getContext('webgl2');
    if (gl) {
      this.mode = 'webgl2';
      this.gl = gl;
      this._initWebGL();
    } else {
      this.mode = 'canvas2d';
      this.ctx = this.canvas.getContext('2d');
    }
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this._loop();
    return this.mode;
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
    if (this.gl) this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  _initWebGL() {
    const gl = this.gl;
    const compile = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader compile error: ${gl.getShaderInfoLog(shader)}`);
      }
      return shader;
    };

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SRC));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SRC));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = {
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uColorA: gl.getUniformLocation(program, 'uColorA'),
      uColorB: gl.getUniformLocation(program, 'uColorB'),
    };
  }

  setColors(colorA, colorB) {
    this.colorA = colorA;
    this.colorB = colorB;
  }

  _loop() {
    const tick = () => {
      const t = (performance.now() - this.startTime) / 1000;
      if (this.mode === 'webgl2') this._drawWebGL(t);
      else this._drawCanvas2D(t);
      this.animationFrame = requestAnimationFrame(tick);
    };
    tick();
  }

  _drawWebGL(t) {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniforms.uTime, t);
    const [ar, ag, ab] = this.colorA || [0.106, 0.047, 0.216];
    const [br, bg, bb] = this.colorB || [0.02, 0.02, 0.07];
    gl.uniform3f(this.uniforms.uColorA, ar, ag, ab);
    gl.uniform3f(this.uniforms.uColorB, br, bg, bb);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _drawCanvas2D(t) {
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    const grad = ctx.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.1) * 0.2), h * (0.4 + Math.cos(t * 0.08) * 0.2), 0,
      w * 0.5, h * 0.5, Math.max(w, h) * 0.8
    );
    grad.addColorStop(0, '#2b1055');
    grad.addColorStop(1, '#0a0a16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  destroy() {
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
  }
}

/** Lightweight tween/animation engine used for window transitions and UI micro-interactions. */
export class AnimationEngine {
  constructor() {
    this.active = new Set();
  }

  tween(target, props, duration = 250, easing = AnimationEngine.easeOutCubic, onComplete) {
    const start = performance.now();
    const from = {};
    for (const key of Object.keys(props)) from[key] = target[key];

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = easing(progress);
      for (const key of Object.keys(props)) target[key] = from[key] + (props[key] - from[key]) * eased;
      if (progress < 1) {
        const handle = requestAnimationFrame(step);
        this.active.add(handle);
      } else {
        onComplete?.();
      }
    };
    const handle = requestAnimationFrame(step);
    this.active.add(handle);
  }

  static easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  static easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  cancelAll() {
    for (const handle of this.active) cancelAnimationFrame(handle);
    this.active.clear();
  }
}

export const animationEngine = new AnimationEngine();
