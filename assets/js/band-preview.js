/* Infotray — preview-only single-band glass/rainbow ribbon.
   Raw WebGL2 + GLSL ES 3.00: one broad flowing glass ribbon with rainbow
   dispersion. Motion runs at 0.2x of the v1.3.2 hero speed (5x slower).
   Fallbacks: Canvas2D ribbon, then the CSS ribbon layer when no canvas is
   available. DPR capped at 1.5, 30 fps cap, IntersectionObserver pause,
   visibility pause, reduced-motion static frame, context-loss fallback.
   Local only: no libraries, no network calls, no analytics. */
(function () {
  'use strict';

  var root = document.documentElement;
  var canvas = document.getElementById('band-canvas');
  if (!canvas || !canvas.parentNode) return;
  root.classList.remove('bp-nojs');

  var SPEED = 0.2;
  var MAX_DPR = 1.5;
  var MAX_PIXELS = 4200000;
  var FRAME_INTERVAL = 1000 / 30;
  var STATIC_TIME = 12.8;
  var QUALITY_MIN = 0.5;
  var SOFTWARE_QUALITY = 0.72;

  var motionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: null, addListener: null };
  var reducedMotion = !!motionQuery.matches;
  var visible = true;
  var stateName = 'idle';
  var engine = 'css';
  var view = null;
  var rafId = 0;
  var lastNow = 0;
  var lastDraw = 0;
  var intersectionObserver = null;
  var resizeObserver = null;
  var disposed = false;

  /* ---------------------------------------------------------------- shaders */

  var VERTEX_SRC = `#version 300 es
out vec2 vUv;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

  var FRAGMENT_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uRes;

const float SPEED = 0.2;

float ignDither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 spectral(float k) {
  float q = fract(k) * 5.0;
  float f = smoothstep(0.0, 1.0, fract(q));
  float i = floor(q);
  vec3 c0 = vec3(0.24, 0.84, 1.00);
  vec3 c1 = vec3(0.38, 0.96, 0.70);
  vec3 c2 = vec3(1.00, 0.72, 0.36);
  vec3 c3 = vec3(1.00, 0.40, 0.68);
  vec3 c4 = vec3(0.60, 0.44, 1.00);
  if (i < 0.5) return mix(c0, c1, f);
  if (i < 1.5) return mix(c1, c2, f);
  if (i < 2.5) return mix(c2, c3, f);
  if (i < 3.5) return mix(c3, c4, f);
  return mix(c4, c0, f);
}

float glassField(float u, float xr, float t) {
  float bend = u * (1.0 + 0.10 * u * u);
  float swayA = sin(xr * 2.3 + 0.8 + t * 0.52);
  float swayB = sin(xr * 1.8 - 0.5 - t * 0.42);
  float swayC = sin(xr * 2.8 + 2.1 + t * 0.46);
  float cA = -0.44 + 0.17 * swayA;
  float cB = 0.10 + 0.23 * swayB;
  float cC = 0.56 + 0.15 * swayC;
  float wA = 0.085 + 0.030 * sin(xr * 3.1 + t * 0.38);
  float wB = 0.040 + 0.015 * sin(xr * 2.6 + 0.2 + t * 0.40);
  float wC = 0.062 + 0.022 * sin(xr * 2.7 + 0.3 - t * 0.34);
  float eA = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(xr * 1.6 + 1.3 + t * 0.42), 2.0);
  float eB = 0.30 + 0.70 * pow(0.5 + 0.5 * sin(xr * 2.1 + 2.6 - t * 0.36), 2.0);
  float eC = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(xr * 2.4 + 4.1 + t * 0.40), 2.0);
  float dA = (bend - cA) / wA;
  float dB = (bend - cB) / wB;
  float dC = (bend - cC) / wC;
  float v = eA * exp(-dA * dA) + eB * exp(-dB * dB) + eC * exp(-dC * dC);
  float rid = 0.5 + 0.5 * sin(bend * 8.6 + 1.1 * swayA + 1.8 * sin(xr * 2.6 + 0.4 + t * 0.34));
  v += 0.22 * pow(rid, 16.0);
  return v;
}

void main() {
  vec2 res = max(uRes, vec2(1.0));
  float aspect = res.x / res.y;
  float t = uTime * SPEED;

  vec2 uv = (vUv - 0.5) * vec2(aspect, 1.0);
  float portrait = 1.0 - smoothstep(0.62, 1.02, aspect);
  float tilt = mix(-0.105, -0.155, portrait);
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 q = vec2(ct * uv.x - st * uv.y, st * uv.x + ct * uv.y);
  float xr = q.x / (0.5 * aspect);

  float amp1 = mix(0.085, 0.052, portrait);
  float amp2 = mix(0.030, 0.022, portrait);
  float ph1 = 1.75 * xr + 0.55 + t * 0.36;
  float ph2 = 3.15 * xr - 0.85 - t * 0.27;
  float drift = 0.028 * sin(t * 0.50 + 0.4);
  float yc = 0.018 + drift + amp1 * sin(ph1) + amp2 * sin(ph2);
  float slope = (2.0 / aspect) * (amp1 * 1.75 * cos(ph1) + amp2 * 3.15 * cos(ph2));
  float d = (q.y - yc) * inversesqrt(1.0 + slope * slope);

  float hw = mix(0.190, 0.150, portrait)
           * (0.88 + 0.085 * sin(xr * 2.4 - 0.6 + t * 0.42) + 0.045 * sin(xr * 4.3 + 1.2 - t * 0.32));
  float u = d / hw;
  float au = abs(u);
  float aa = clamp(fwidth(u) * 1.15, 0.003, 0.35);
  float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, au);

  float hue = 0.10 + 0.58 * u
            + 0.26 * sin(xr * 1.7 + 0.4 + t * 0.32)
            + 0.10 * sin(xr * 3.9 - 0.8 - t * 0.24 + u * 0.9);
  vec3 irid = spectral(hue);

  float sideDensity = smoothstep(0.12, 0.99, au);
  float bodyA = (0.072 + 0.092 * sideDensity + 0.040 * pow(sideDensity, 3.0)) * mask;
  vec3 bodyCol = mix(vec3(0.32, 0.50, 0.82), vec3(0.70, 0.82, 0.97), smoothstep(-0.7, 0.9, u));
  bodyCol = mix(bodyCol, irid, 0.16 + 0.14 * sideDensity);
  bodyCol *= 0.86 + 0.18 * (0.5 + 0.5 * u);

  float eps = 0.019;
  float gR = glassField(u + eps, xr, t);
  float gG = glassField(u, xr, t);
  float gB = glassField(u - eps, xr, t);
  vec3 gf = vec3(gR, gG, gB);
  float gMax = max(gf.r, max(gf.g, gf.b));
  vec3 gfCol = clamp(mix(vec3(gMax), gf, 0.80), 0.0, 1.0);
  vec3 specCol = clamp(vec3(gMax) * 0.40 + gfCol * 0.95, 0.0, 1.0);
  specCol = mix(specCol, specCol * (0.76 + 0.42 * irid), 0.6);
  float specA = clamp(gMax * 0.95, 0.0, 1.0) * 0.74 * mask;

  float film = exp(-pow((au - 0.80) / 0.075, 2.0)) * (0.55 + 0.45 * sin(xr * 2.6 - t * 0.40 + u * 1.2));
  float filmA = clamp(film, 0.0, 1.0) * 0.15 * mask;
  vec3 filmCol = mix(irid, vec3(0.90, 0.95, 1.0), 0.28);

  float fres = pow(au, 4.5);
  float rimSoft = smoothstep(0.68, 0.985, au);
  float rimLine = exp(-pow((au - 0.955) / 0.026, 2.0));
  float rimEdge = smoothstep(1.0 - aa * 2.6, 1.0 - aa * 0.9, au) * mask;
  float edgeA = clamp(rimSoft * 0.20 + fres * 0.07 + rimLine * 0.50 + rimEdge * 0.58, 0.0, 1.0) * mask;
  vec3 edgeCol = clamp(
    vec3(0.94, 0.97, 1.0) * (rimSoft * 0.24 + rimLine * 0.42 + rimEdge * 0.52)
    + mix(vec3(0.82, 0.90, 1.0), irid, 0.86) * (rimSoft * 0.22 + rimLine * 0.48 + rimEdge * 0.46),
    0.0,
    1.0
  );

  float outD = max(au - 1.0, 0.0);
  float halo = (1.0 - mask) * exp(-pow(outD / 0.19, 2.0));
  float haloA = halo * 0.20;
  vec3 haloCol = mix(irid, vec3(0.78, 0.90, 1.0), 0.40);

  vec3 prem = bodyCol * bodyA + specCol * specA + filmCol * filmA + edgeCol * edgeA + haloCol * haloA;
  float alpha = clamp(bodyA + specA + filmA + edgeA + haloA, 0.0, 1.0);
  prem = clamp(prem, vec3(0.0), vec3(alpha));
  prem += (ignDither(gl_FragCoord.xy) - 0.5) / 255.0 * smoothstep(0.0, 0.012, alpha);
  fragColor = vec4(clamp(prem, 0.0, 1.0), alpha);
}`;

  /* --------------------------------------------------------------- helpers */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function mix(a, b, amount) {
    return a + (b - a) * amount;
  }

  function smoothstep(e0, e1, x) {
    var k = clamp((x - e0) / (e1 - e0), 0, 1);
    return k * k * (3 - 2 * k);
  }

  function setState(state) {
    stateName = state;
    root.dataset.bandState = state;
    if (view && view.canvas) view.canvas.dataset.bandState = state;
  }

  function setEngine(name) {
    engine = name;
    root.dataset.bandEngine = name;
    root.classList.toggle('bp-engine-webgl2', name === 'webgl2');
    root.classList.toggle('bp-engine-canvas2d', name === 'canvas2d');
    root.classList.toggle('bp-engine-css', name === 'css');
  }

  function replaceCanvas(oldCanvas) {
    var fresh = oldCanvas.cloneNode(false);
    fresh.removeAttribute('data-band-state');
    fresh.removeAttribute('data-band-engine');
    fresh.width = 1;
    fresh.height = 1;
    if (oldCanvas.parentNode) oldCanvas.parentNode.replaceChild(fresh, oldCanvas);
    return fresh;
  }

  function bindObservers(target) {
    if (intersectionObserver) intersectionObserver.observe(target);
    if (resizeObserver) resizeObserver.observe(target);
  }

  function unbindObservers(target) {
    if (intersectionObserver) intersectionObserver.unobserve(target);
    if (resizeObserver) resizeObserver.unobserve(target);
  }

  /* ------------------------------------------------------------ WebGL view */

  function compileShader(gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createProgram(gl) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    if (!vs) return null;
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    if (!fs) {
      gl.deleteShader(vs);
      return null;
    }
    var program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    return program;
  }

  function detectSoftwareRenderer(gl) {
    try {
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return /swiftshader|llvmpipe|software|softpipe|basic render/i.test(String(name));
    } catch (error) {
      return false;
    }
  }

  function createGLView(target) {
    var gl = null;
    try {
      gl = target.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance'
      });
    } catch (error) {
      gl = null;
    }
    if (!gl) return null;
    var program = createProgram(gl);
    if (!program) return null;
    var vao = gl.createVertexArray();
    if (!vao) {
      gl.deleteProgram(program);
      return null;
    }
    var glView = {
      engine: 'webgl2',
      canvas: target,
      gl: gl,
      program: program,
      vao: vao,
      uniforms: {
        time: gl.getUniformLocation(program, 'uTime'),
        res: gl.getUniformLocation(program, 'uRes')
      },
      width: 0,
      height: 0,
      quality: detectSoftwareRenderer(gl) ? SOFTWARE_QUALITY : 1,
      slowStreak: 0,
      clock: 0,
      frames: 0,
      lost: false,
      onLost: null
    };

    glView.resize = function () {
      if (glView.lost || !glView.gl) return false;
      var rect = target.getBoundingClientRect();
      var cssWidth = rect.width;
      var cssHeight = rect.height;
      if (cssWidth < 2 || cssHeight < 2) return false;
      var baseDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (!(baseDpr > 0)) baseDpr = 1;
      var dpr = baseDpr * glView.quality;
      var pixels = cssWidth * cssHeight * dpr * dpr;
      if (pixels > MAX_PIXELS) dpr *= Math.sqrt(MAX_PIXELS / pixels);
      var width = Math.max(1, Math.round(cssWidth * dpr));
      var height = Math.max(1, Math.round(cssHeight * dpr));
      if (glView.width === width && glView.height === height) return false;
      glView.width = width;
      glView.height = height;
      target.width = width;
      target.height = height;
      glView.gl.viewport(0, 0, width, height);
      return true;
    };

    glView.draw = function () {
      if (glView.lost || !glView.gl || glView.width < 1 || glView.height < 1) return;
      var context = glView.gl;
      context.useProgram(glView.program);
      context.bindVertexArray(glView.vao);
      context.uniform1f(glView.uniforms.time, glView.clock);
      context.uniform2f(glView.uniforms.res, glView.width, glView.height);
      context.clear(context.COLOR_BUFFER_BIT);
      context.drawArrays(context.TRIANGLES, 0, 3);
      glView.frames += 1;
    };

    glView.dispose = function () {
      glView.lost = true;
      if (glView.onLost) {
        target.removeEventListener('webglcontextlost', glView.onLost, false);
        glView.onLost = null;
      }
      var context = glView.gl;
      if (context) {
        try {
          if (glView.vao) context.deleteVertexArray(glView.vao);
          if (glView.program) context.deleteProgram(glView.program);
        } catch (error) { /* context may already be gone */ }
      }
      glView.vao = null;
      glView.program = null;
      glView.gl = null;
    };

    glView.onLost = function (event) {
      if (event && event.preventDefault) event.preventDefault();
      handleContextLoss(glView);
    };

    try {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
    } catch (error) {
      glView.dispose();
      return null;
    }
    target.addEventListener('webglcontextlost', glView.onLost, false);
    target.dataset.bandEngine = 'webgl2';
    target.setAttribute('aria-hidden', 'true');
    return glView;
  }

  /* ----------------------------------------------------------- Canvas2D view */

  var SAMPLES = 84;
  var SPECTRAL_STOPS = [
    [61, 214, 255],
    [97, 245, 179],
    [255, 184, 92],
    [255, 102, 173],
    [153, 112, 255]
  ];

  function spectral2D(k) {
    var q = ((k % 1) + 1) % 1;
    var scaled = q * 5;
    var i = Math.floor(scaled) % 5;
    var f = scaled - Math.floor(scaled);
    f = f * f * (3 - 2 * f);
    var a = SPECTRAL_STOPS[i];
    var b = SPECTRAL_STOPS[(i + 1) % 5];
    return [
      Math.round(mix(a[0], b[0], f)),
      Math.round(mix(a[1], b[1], f)),
      Math.round(mix(a[2], b[2], f))
    ];
  }

  function create2DView(target) {
    var ctx = null;
    try {
      ctx = target.getContext('2d', { alpha: true });
    } catch (error) {
      ctx = null;
    }
    if (!ctx) return null;
    var count = SAMPLES + 1;
    var view2d = {
      engine: 'canvas2d',
      canvas: target,
      ctx: ctx,
      width: 0,
      height: 0,
      dpr: 1,
      quality: 1,
      slowStreak: 0,
      clock: 0,
      frames: 0,
      ax: new Float32Array(count),
      ay: new Float32Array(count),
      bx: new Float32Array(count),
      by: new Float32Array(count),
      nx: new Float32Array(count),
      ny: new Float32Array(count),
      half: new Float32Array(count),
      px: new Float32Array(count),
      py: new Float32Array(count),
      xr: new Float32Array(count),
      sx1: new Float32Array(count),
      sy1: new Float32Array(count),
      sx2: new Float32Array(count),
      sy2: new Float32Array(count)
    };

    view2d.resize = function () {
      var rect = target.getBoundingClientRect();
      var cssWidth = Math.max(0, Math.round(rect.width));
      var cssHeight = Math.max(0, Math.round(rect.height));
      if (cssWidth < 2 || cssHeight < 2) return false;
      var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR) * view2d.quality;
      if (!(dpr > 0)) dpr = 1;
      var pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
      var pixelHeight = Math.max(1, Math.round(cssHeight * dpr));
      if (view2d.width === cssWidth && view2d.height === cssHeight && view2d.dpr === dpr &&
          target.width === pixelWidth && target.height === pixelHeight) {
        return false;
      }
      view2d.width = cssWidth;
      view2d.height = cssHeight;
      view2d.dpr = dpr;
      target.width = pixelWidth;
      target.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    };

    view2d.draw = function () {
      draw2D(view2d);
    };

    view2d.dispose = function () {
      view2d.ctx = null;
    };

    target.dataset.bandEngine = 'canvas2d';
    target.setAttribute('aria-hidden', 'true');
    return view2d;
  }

  function trace2DPath(ctx, xs, ys) {
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (var i = 1; i < xs.length; i += 1) ctx.lineTo(xs[i], ys[i]);
  }

  function drawRibbon2D(view2d, t) {
    var ctx = view2d.ctx;
    var w = view2d.width;
    var h = view2d.height;
    if (!ctx || w < 2 || h < 2) return;

    var aspect = w / h;
    var portrait = 1 - smoothstep(0.62, 1.02, aspect);
    var tilt = mix(-0.105, -0.155, portrait);
    var tanTilt = Math.tan(tilt);
    var amp1 = mix(0.085, 0.052, portrait);
    var amp2 = mix(0.030, 0.022, portrait);
    var hwBase = mix(0.190, 0.150, portrait);
    var px = view2d.px;
    var py = view2d.py;
    var nx = view2d.nx;
    var ny = view2d.ny;
    var half = view2d.half;
    var xrArr = view2d.xr;
    var ax = view2d.ax;
    var ay = view2d.ay;
    var bx = view2d.bx;
    var by = view2d.by;
    var count = SAMPLES + 1;
    var drift = 0.028 * Math.sin(t * 0.50 + 0.4);
    var i;

    for (i = 0; i < count; i += 1) {
      var step = i / SAMPLES;
      var xn = -0.06 + 1.12 * step;
      var x = xn * w;
      var xr = 2 * (xn - 0.5);
      var ph1 = 1.75 * xr + 0.55 + t * 0.36;
      var ph2 = 3.15 * xr - 0.85 - t * 0.27;
      var yc = h * 0.5 - h * (0.018 + drift + amp1 * Math.sin(ph1) + amp2 * Math.sin(ph2)) - tanTilt * (x - w * 0.5);
      var dydx = -tanTilt - (h / w) * (3.5 * amp1 * Math.cos(ph1) + 6.3 * amp2 * Math.cos(ph2));
      var inv = 1 / Math.sqrt(1 + dydx * dydx);
      var hw = h * hwBase * (0.88 + 0.085 * Math.sin(xr * 2.4 - 0.6 + t * 0.42) + 0.045 * Math.sin(xr * 4.3 + 1.2 - t * 0.32));
      px[i] = x;
      py[i] = yc;
      nx[i] = -dydx * inv;
      ny[i] = inv;
      half[i] = hw;
      xrArr[i] = xr;
      ax[i] = x - nx[i] * hw;
      ay[i] = yc - ny[i] * hw;
      bx[i] = x + nx[i] * hw;
      by[i] = yc + ny[i] * hw;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';

    /* Translucent cool glass body */
    ctx.beginPath();
    ctx.moveTo(ax[0], ay[0]);
    for (i = 1; i < count; i += 1) ctx.lineTo(ax[i], ay[i]);
    for (i = count - 1; i >= 0; i -= 1) ctx.lineTo(bx[i], by[i]);
    ctx.closePath();
    var bodyGrad = ctx.createLinearGradient(0, 0, w, h * 0.62);
    bodyGrad.addColorStop(0.00, 'rgba(116,164,236,0)');
    bodyGrad.addColorStop(0.14, 'rgba(120,170,240,0.13)');
    bodyGrad.addColorStop(0.38, 'rgba(198,226,255,0.20)');
    bodyGrad.addColorStop(0.58, 'rgba(150,188,244,0.14)');
    bodyGrad.addColorStop(0.82, 'rgba(186,164,255,0.13)');
    bodyGrad.addColorStop(1.00, 'rgba(150,180,235,0)');
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    /* Flowing internal glass reflections, clipped to the ribbon */
    ctx.save();
    ctx.clip();

    var stripes = [
      { k: -0.44, thick: 0.16, sway: 0.15, freq: 2.3, phase: 0.8, speed: 0.52, peakPhase: 0.5, peakSpeed: 0.46, alpha: 0.22, tint: [0.82, 0.90, 1.0] },
      { k: 0.09, thick: 0.030, sway: 0.22, freq: 1.8, phase: -0.5, speed: -0.42, peakPhase: 2.6, peakSpeed: 0.38, alpha: 0.80, tint: [1.0, 1.0, 1.0] },
      { k: 0.55, thick: 0.070, sway: 0.14, freq: 2.8, phase: 2.1, speed: 0.46, peakPhase: 4.1, peakSpeed: 0.42, alpha: 0.36, tint: [0.86, 0.92, 1.0] },
      { k: -0.68, thick: 0.036, sway: 0.09, freq: 2.1, phase: 1.4, speed: 0.40, peakPhase: 1.2, peakSpeed: 0.34, alpha: 0.44, tint: [0.95, 0.90, 1.0] }
    ];

    for (var s = 0; s < stripes.length; s += 1) {
      var st = stripes[s];
      for (i = 0; i < count; i += 1) {
        var xrv = xrArr[i];
        var center = (st.k + st.sway * Math.sin(xrv * st.freq + st.phase + t * st.speed)) * half[i];
        var thick = st.thick * half[i] * (0.6 + 0.4 * Math.sin(xrv * 2.4 + st.phase * 1.7 - t * 0.34));
        view2d.sx1[i] = px[i] + nx[i] * (center - thick);
        view2d.sy1[i] = py[i] + ny[i] * (center - thick);
        view2d.sx2[i] = px[i] + nx[i] * (center + thick);
        view2d.sy2[i] = py[i] + ny[i] * (center + thick);
      }
      ctx.beginPath();
      ctx.moveTo(view2d.sx1[0], view2d.sy1[0]);
      for (i = 1; i < count; i += 1) ctx.lineTo(view2d.sx1[i], view2d.sy1[i]);
      for (i = count - 1; i >= 0; i -= 1) ctx.lineTo(view2d.sx2[i], view2d.sy2[i]);
      ctx.closePath();
      var peakX = w * (0.5 + 0.36 * Math.sin(t * st.peakSpeed + st.peakPhase));
      var span = w * 0.34;
      var stripeGrad = ctx.createLinearGradient(peakX - span, 0, peakX + span, 0);
      var tc = st.tint;
      stripeGrad.addColorStop(0, 'rgba(' + Math.round(tc[0] * 255) + ',' + Math.round(tc[1] * 255) + ',' + Math.round(tc[2] * 255) + ',0)');
      stripeGrad.addColorStop(0.5, 'rgba(' + Math.round(tc[0] * 255) + ',' + Math.round(tc[1] * 255) + ',' + Math.round(tc[2] * 255) + ',' + st.alpha.toFixed(3) + ')');
      stripeGrad.addColorStop(1, 'rgba(' + Math.round(tc[0] * 255) + ',' + Math.round(tc[1] * 255) + ',' + Math.round(tc[2] * 255) + ',0)');
      ctx.fillStyle = stripeGrad;
      ctx.fill();
    }
    ctx.restore();

    /* Rainbow-edged glass rims with soft spectral bloom */
    function edgeStroke(xs, ys, width, alpha, hueShift, whiteMix) {
      trace2DPath(ctx, xs, ys);
      ctx.lineWidth = width;
      var grad = ctx.createLinearGradient(0, 0, w, 0);
      var stops = 10;
      for (var n = 0; n <= stops; n += 1) {
        var kk = n / stops;
        var col = spectral2D(kk * 0.92 + hueShift);
        var r = Math.round(mix(col[0], 255, whiteMix));
        var g = Math.round(mix(col[1], 255, whiteMix));
        var b = Math.round(mix(col[2], 255, whiteMix));
        var fade = 0.35 + 0.65 * Math.sin(kk * Math.PI);
        grad.addColorStop(kk, 'rgba(' + r + ',' + g + ',' + b + ',' + (alpha * fade).toFixed(3) + ')');
      }
      ctx.strokeStyle = grad;
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'screen';
    edgeStroke(ax, ay, Math.max(8, h * 0.034), 0.10, 0.06, 0.25);
    edgeStroke(bx, by, Math.max(8, h * 0.034), 0.10, 0.42, 0.25);
    edgeStroke(ax, ay, Math.max(3, h * 0.008), 0.22, 0.06, 0.55);
    edgeStroke(bx, by, Math.max(3, h * 0.008), 0.22, 0.42, 0.55);
    ctx.globalCompositeOperation = 'source-over';
    edgeStroke(ax, ay, 1.4, 0.86, 0.02, 0.18);
    edgeStroke(bx, by, 1.4, 0.86, 0.36, 0.18);
    edgeStroke(ax, ay, 0.8, 0.40, 0.02, 0.85);
    edgeStroke(bx, by, 0.8, 0.40, 0.36, 0.85);

    ctx.restore();
    view2d.frames += 1;
  }

  function draw2D(view2d) {
    if (!view2d || !view2d.ctx || view2d.width < 2 || view2d.height < 2) return;
    var ctx = view2d.ctx;
    ctx.setTransform(view2d.dpr, 0, 0, view2d.dpr, 0, 0);
    ctx.clearRect(0, 0, view2d.width, view2d.height);
    drawRibbon2D(view2d, view2d.clock * SPEED);
  }

  /* -------------------------------------------------------------- lifecycle */

  function activeCount() {
    return view && visible && !reducedMotion && !document.hidden ? 1 : 0;
  }

  function adaptQuality(interval) {
    if (!view || view.engine === 'css') return;
    if (interval > 46 && interval < 160) {
      view.slowStreak += 1;
    } else {
      view.slowStreak = 0;
    }
    if (view.slowStreak >= 8 && view.quality > QUALITY_MIN + 0.01) {
      view.quality = Math.max(QUALITY_MIN, Math.round((view.quality - 0.12) * 100) / 100);
      view.slowStreak = 0;
      view.resize();
    }
  }

  function tick(now) {
    rafId = 0;
    if (reducedMotion || document.hidden || !activeCount()) {
      lastNow = 0;
      lastDraw = 0;
      return;
    }
    if (!lastNow) lastNow = now;
    if (!lastDraw || now - lastDraw >= FRAME_INTERVAL - 2) {
      var delta = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      var interval = lastDraw ? now - lastDraw : 0;
      lastNow = now;
      lastDraw = now;
      if (interval > 0 && view.clock > 2.0) adaptQuality(interval);
      view.clock += delta;
      view.draw();
      setState('running');
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId || reducedMotion || document.hidden || !activeCount()) return;
    lastNow = 0;
    lastDraw = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    lastNow = 0;
    lastDraw = 0;
  }

  function activate(nextView, startClock) {
    view = nextView;
    setEngine(nextView.engine);
    bindObservers(nextView.canvas);
    nextView.resize();
    if (reducedMotion) {
      nextView.clock = STATIC_TIME;
      nextView.draw();
      setState(document.hidden ? 'hidden' : (visible ? 'static' : 'paused'));
      return;
    }
    if (typeof startClock === 'number') nextView.clock = startClock;
    nextView.draw();
    if (document.hidden) {
      setState('hidden');
    } else if (!visible) {
      setState('paused');
    } else {
      setState('running');
      startLoop();
    }
  }

  function activateCss() {
    stopLoop();
    view = null;
    setEngine('css');
    setState('fallback');
  }

  function handleContextLoss(lostView) {
    if (lostView !== view || disposed) return;
    stopLoop();
    var resumeClock = lostView.clock;
    unbindObservers(lostView.canvas);
    lostView.dispose();
    var fresh = replaceCanvas(lostView.canvas);
    canvas = fresh;
    view = null;
    var view2d = create2DView(fresh);
    if (view2d) {
      activate(view2d, resumeClock);
    } else {
      activateCss();
    }
  }

  function handleIntersections(entries) {
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i];
      if (!view || entry.target !== view.canvas) continue;
      visible = entry.isIntersecting;
    }
    if (!view) return;
    if (visible) {
      if (document.hidden) {
        setState('hidden');
        stopLoop();
      } else if (reducedMotion) {
        view.draw();
        setState('static');
        stopLoop();
      } else {
        view.draw();
        setState('running');
        startLoop();
      }
    } else {
      stopLoop();
      setState(reducedMotion ? 'static' : 'paused');
    }
  }

  function handleVisibilityChange() {
    if (!view) return;
    if (document.hidden) {
      stopLoop();
      if (!reducedMotion) setState('hidden');
      return;
    }
    if (reducedMotion) {
      if (visible) {
        view.draw();
        setState('static');
      }
      return;
    }
    if (!visible) {
      setState('paused');
      return;
    }
    view.draw();
    setState('running');
    startLoop();
  }

  function handleMotionChange(event) {
    reducedMotion = event && typeof event.matches === 'boolean' ? event.matches : !!motionQuery.matches;
    if (!view) return;
    if (reducedMotion) {
      stopLoop();
      view.clock = STATIC_TIME;
      view.draw();
      setState(document.hidden ? 'hidden' : (visible ? 'static' : 'paused'));
      return;
    }
    if (visible && !document.hidden) {
      view.draw();
      setState('running');
      startLoop();
    } else {
      setState(document.hidden ? 'hidden' : 'paused');
    }
  }

  function handleResize() {
    if (!view) return;
    if (view.resize()) view.draw();
  }

  function disposeAll() {
    if (disposed) return;
    disposed = true;
    stopLoop();
    if (window.removeEventListener) {
      window.removeEventListener('resize', handleResize, false);
      window.removeEventListener('pagehide', handlePageHide, false);
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    if (motionQuery.removeEventListener) motionQuery.removeEventListener('change', handleMotionChange);
    else if (motionQuery.removeListener) motionQuery.removeListener(handleMotionChange);
    if (intersectionObserver) intersectionObserver.disconnect();
    if (resizeObserver) resizeObserver.disconnect();
    intersectionObserver = null;
    resizeObserver = null;
    if (view) {
      unbindObservers(view.canvas);
      if (view.dispose) view.dispose();
    }
    view = null;
  }

  function handlePageHide(event) {
    if (!event || !event.persisted) disposeAll();
  }

  function boot() {
    if ('IntersectionObserver' in window) {
      intersectionObserver = new IntersectionObserver(handleIntersections, {
        root: null,
        rootMargin: '120px 0px',
        threshold: 0
      });
    }
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(handleResize);
    }
    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', handleMotionChange);
    else if (motionQuery.addListener) motionQuery.addListener(handleMotionChange);
    window.addEventListener('pagehide', handlePageHide);

    var glView = createGLView(canvas);
    if (glView) {
      activate(glView);
      return;
    }
    canvas = replaceCanvas(canvas);
    var view2d = create2DView(canvas);
    if (view2d) {
      activate(view2d);
      return;
    }
    activateCss();
  }

  window.__bandPreview = {
    get engine() { return engine; },
    get state() { return stateName; },
    get reduced() { return reducedMotion; },
    get clock() { return view ? view.clock : 0; },
    get frames() { return view ? view.frames : 0; },
    get canvas() { return view ? view.canvas : null; },
    dispose: disposeAll
  };

  boot();
})();
