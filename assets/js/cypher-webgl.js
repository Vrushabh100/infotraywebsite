/* Infotray — original local WebGL2 chrome-ribbon / liquid background.
   Raw WebGL2 + GLSL ES 3.00. No libraries, assets or network.
   Finds canvas[data-flow], creates a fullscreen-triangle shader pass and
   marks each working canvas so flow.js's Canvas2D fallback skips it.
   When WebGL2 is unavailable, shader setup fails or the context is lost,
   flow.js takes over. Reduced motion at load is left to flow.js static. */
(function () {
  'use strict';

  var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas[data-flow]'));
  if (!canvases.length) return;

  var motionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: null, addListener: null };
  if (motionQuery.matches) return;
  var reducedMotion = false;

  var MAX_DPR = 1.5;
  var MAX_PIXELS = 4200000;
  var FRAME_INTERVAL = 1000 / 30;
  var STATIC_TIME = 21.0;
  var QUALITY_MIN = 0.5;
  var SOFTWARE_QUALITY = 0.72;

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
uniform float uMode;
uniform vec3 uPalette[8];

const float TAU = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(0.371, 0.619));
  p += dot(p, p.yx + 17.13);
  return fract((p.x * 31.7 + p.y) * (p.x + 13.7));
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 2.0 - 1.0;
}

float ignDither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 iridColor(float k, vec3 cCyan, vec3 cAmber, vec3 cViolet) {
  float q = fract(k);
  vec3 c = mix(cCyan, cViolet, smoothstep(0.0, 0.34, q));
  c = mix(c, cAmber, smoothstep(0.34, 0.68, q));
  return mix(c, cCyan, smoothstep(0.68, 1.0, q));
}

float bandProfile(float phase, float soft, float skew) {
  float q = fract(phase);
  float s = min(soft, 0.12);
  float lead = smoothstep(0.048 - s, 0.076 + s, q) - smoothstep(0.150 - s, 0.188 + s, q);
  float body = smoothstep(0.150 - s, 0.212 + s, q) - smoothstep(0.522 - s, 0.602 + s, q);
  float trough = smoothstep(0.560 - s, 0.642 + s, q) - smoothstep(0.742 - s, 0.802 + s, q);
  float rim = smoothstep(0.758 - s, 0.803 + s, q) - smoothstep(0.858 - s, 0.900 + s, q);
  float tail = smoothstep(0.860 - s, 0.904 + s, q) - smoothstep(0.963 - s, 0.998 + s, q);
  float bodyVal = mix(0.30, 0.80, smoothstep(0.16, 0.56, q));
  float p = 0.10;
  p = mix(p, 0.98 + 0.16 * skew, lead);
  p = mix(p, bodyVal + 0.12 * skew, body);
  p = mix(p, 0.05, trough);
  p = mix(p, 1.08 + 0.10 * skew, rim);
  p = mix(p, mix(0.36, 0.10, smoothstep(0.88, 1.0, q)), tail);
  return p;
}

vec3 chromeRamp(vec3 p, vec3 cDark, vec3 cBlue, vec3 cMid, vec3 cHi) {
  vec3 c = mix(cDark, cBlue, smoothstep(0.00, 0.30, p));
  c = mix(c, cMid, smoothstep(0.26, 0.58, p));
  c = mix(c, cHi, smoothstep(0.56, 0.92, p));
  return c;
}

void main() {
  vec2 res = max(uRes, vec2(1.0));
  float aspect = res.x / res.y;
  vec2 screenUv = vUv;
  vec2 uv = (screenUv - 0.5) * vec2(aspect, 1.0);

  float isLight = step(0.5, uMode) * step(uMode, 1.5);
  float isDeck = step(1.5, uMode);

  vec3 cHi = uPalette[0];
  vec3 cMid = uPalette[1];
  vec3 cDark = uPalette[2];
  vec3 cBlue = uPalette[3];
  vec3 cCyan = uPalette[4];
  vec3 cAmber = uPalette[5];
  vec3 cViolet = uPalette[6];

  float t = uTime;

  vec2 focus = vec2(0.0, -0.02);
  focus = mix(focus, vec2(0.27, 0.04), isLight);
  focus = mix(focus, vec2(0.0, 0.02), isDeck);
  float zoom = mix(1.10, 1.16, isLight);
  zoom = mix(zoom, 1.34, isDeck);
  vec2 p = (uv - focus) * zoom;

  vec2 c = vec2(0.24 * sin(t * 0.13 + 0.5) - 0.08, 0.20 * cos(t * 0.11 + 1.6));
  c += vec2(0.08, 0.0) * isLight;

  vec2 wq = p * 1.15 + vec2(t * 0.045, -t * 0.032);
  float wA = vnoise(wq + vec2(1.3, 7.1));
  float wB = vnoise(wq * 1.83 + vec2(9.2, 4.1) + vec2(t * 0.02, 0.0));
  float wC = vnoise(wq * 0.67 + vec2(3.6, -5.8) - vec2(0.0, t * 0.03));
  vec2 warp = vec2(wA * 0.68 + wB * 0.32, wC * 0.74 + wB * 0.26);
  vec2 wp = p + warp * 0.42;

  vec2 d = wp - c * 0.72;
  float r = length(d);
  float twist = 1.12 * log(r + 0.30) + 0.40 * sin(r * 2.15 - t * 0.36) + t * 0.11;
  float ct = cos(twist);
  float st = sin(twist);
  vec2 q = mat2(ct, -st, st, ct) * d;

  vec2 dir = vec2(0.62, 0.78);
  vec2 tan = vec2(0.78, -0.62);
  float across = dot(q, dir);
  float along = dot(q, tan);

  float wobble = 0.20 * sin(along * 2.35 - t * 0.50 + 0.7)
               + 0.09 * sin(along * 4.55 + across * 1.9 + t * 0.32);
  float cell = (across + wobble) * mix(1.62, 1.42, isLight) + t * 0.12;

  float wv = sin(along * 1.65 + t * 0.36 + 0.4);
  float wv2 = sin(along * 3.05 - across * 2.1 - t * 0.27 + 1.3);
  float width = 0.285 + 0.065 * wv + 0.035 * wv2;
  width = clamp(width, 0.16, 0.39);

  float cellF = fract(cell);
  float dx = cellF - 0.5;
  float fw = fwidth(cell);
  float aa = clamp(fw * 0.9, 0.004, 0.32);
  float mask = 1.0 - smoothstep(width - aa, width + aa, abs(dx));
  float nx = dx / width;

  float flowSpeed = mix(0.52, 0.44, isLight);
  float phase = along * 2.35 + nx * 1.05
              + 0.58 * sin(along * 1.55 - nx * 1.4 - t * 0.30)
              + 0.30 * warp.x
              - t * flowSpeed;
  float phaseSoft = clamp(0.014 + fwidth(phase) * 0.80, 0.014, 0.12);

  float beamPos = 0.15 + 0.32 * sin(t * 0.21 + 0.8);
  float beam = exp(-pow((q.y + 0.35 * q.x - beamPos) * 2.4, 2.0));
  float skew = 0.35 * beam + 0.20 * nx;

  float edge = smoothstep(0.78, 0.982, abs(nx)) * (1.0 - smoothstep(0.993, 1.0, abs(nx)));
  float ripple = 0.5 + 0.5 * sin(along * 2.2 - t * 0.42 + nx * 1.7);
  float disp = 0.0024 + 0.0034 * ripple + 0.0042 * edge;
  vec3 prof = vec3(
    bandProfile(phase + disp, phaseSoft, skew),
    bandProfile(phase, phaseSoft, skew),
    bandProfile(phase - disp, phaseSoft, skew)
  );
  prof += 0.24 * beam;
  vec3 col = chromeRamp(prof, cDark, cBlue, cMid, cHi);

  float iridK = 0.5 + 0.5 * sin(along * 1.85 + nx * 2.3 + phase * 0.55 - t * 0.22);
  vec3 irid = iridColor(iridK + 0.08 * nx, cCyan, cAmber, cViolet);
  col = mix(col, irid, edge * (0.34 + 0.18 * beam));

  float leftGate = mix(0.12, 1.0, smoothstep(0.06, 0.56, screenUv.x));
  float vis = mix(1.0, leftGate, isLight);
  float centerDist = length(uv);
  vis *= mix(1.0, mix(0.42, 1.0, smoothstep(0.08, 0.48, centerDist)), (1.0 - isLight) * (1.0 - isDeck));
  if (isDeck > 0.5) {
    float calmBottom = smoothstep(0.06, 0.36, screenUv.y);
    float calmTop = 1.0 - smoothstep(0.82, 0.99, screenUv.y);
    vis *= mix(0.52, 1.0, calmBottom) * mix(0.66, 1.0, calmTop);
  }

  float baseAlpha = mix(0.90, 0.80, isLight);
  float depthAlpha = mix(0.58, 1.0, smoothstep(0.08, 0.80, prof.g));
  float alpha = clamp(mask * vis * baseAlpha * depthAlpha, 0.0, 1.0);

  col += (ignDither(gl_FragCoord.xy) - 0.5) / 255.0;
  fragColor = vec4(col * alpha, alpha);
}`;

  var PALETTES = {
    dark: [
      [0.95, 0.97, 1.00],
      [0.64, 0.69, 0.78],
      [0.045, 0.058, 0.095],
      [0.18, 0.30, 0.56],
      [0.28, 0.76, 1.00],
      [1.00, 0.64, 0.36],
      [0.62, 0.48, 1.00],
      [0.03, 0.035, 0.05]
    ],
    light: [
      [0.98, 0.985, 0.99],
      [0.67, 0.69, 0.73],
      [0.16, 0.17, 0.21],
      [0.36, 0.40, 0.50],
      [0.28, 0.68, 0.94],
      [0.98, 0.60, 0.36],
      [0.62, 0.46, 0.95],
      [0.86, 0.86, 0.85]
    ]
  };

  var instances = [];
  var rafId = 0;
  var lastNow = 0;
  var lastDraw = 0;
  var intersectionObserver = null;
  var resizeObserver = null;

  function makePalette(light) {
    var source = light ? PALETTES.light : PALETTES.dark;
    var out = new Float32Array(source.length * 3);
    for (var i = 0; i < source.length; i += 1) {
      out[i * 3] = source[i][0];
      out[i * 3 + 1] = source[i][1];
      out[i * 3 + 2] = source[i][2];
    }
    return out;
  }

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

  function setState(inst, state) {
    if (inst.state === state) return;
    inst.state = state;
    if (inst.canvas) inst.canvas.dataset.flowState = state;
  }

  function resizeInstance(inst) {
    var canvas = inst.canvas;
    if (!canvas || !inst.gl) return false;
    var rect = canvas.getBoundingClientRect();
    var cssWidth = rect.width;
    var cssHeight = rect.height;
    if (cssWidth < 2 || cssHeight < 2) return false;
    var baseDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (!(baseDpr > 0)) baseDpr = 1;
    var dpr = baseDpr * inst.quality;
    var pixels = cssWidth * cssHeight * dpr * dpr;
    if (pixels > MAX_PIXELS) dpr *= Math.sqrt(MAX_PIXELS / pixels);
    var width = Math.max(1, Math.round(cssWidth * dpr));
    var height = Math.max(1, Math.round(cssHeight * dpr));
    if (inst.width === width && inst.height === height) return false;
    inst.width = width;
    inst.height = height;
    canvas.width = width;
    canvas.height = height;
    inst.gl.viewport(0, 0, width, height);
    inst.gl.uniform2f(inst.uniforms.res, width, height);
    return true;
  }

  function drawInstance(inst) {
    if (!inst || inst.lost || !inst.gl || inst.width < 1 || inst.height < 1) return;
    var gl = inst.gl;
    gl.useProgram(inst.program);
    gl.bindVertexArray(inst.vao);
    gl.uniform1f(inst.uniforms.time, inst.clock);
    gl.uniform2f(inst.uniforms.res, inst.width, inst.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function activeCount() {
    var count = 0;
    for (var i = 0; i < instances.length; i += 1) {
      var inst = instances[i];
      if (!inst.lost && inst.visible && !inst.reduced) count += 1;
    }
    return count;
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

  function adaptQuality(interval) {
    for (var i = 0; i < instances.length; i += 1) {
      var inst = instances[i];
      if (inst.lost || inst.disposed || !inst.visible || inst.reduced) continue;
      if (interval > 46 && interval < 160) {
        inst.slowStreak += 1;
      } else {
        inst.slowStreak = 0;
      }
      if (inst.slowStreak >= 8 && inst.quality > QUALITY_MIN + 0.01) {
        inst.quality = Math.max(QUALITY_MIN, Math.round((inst.quality - 0.12) * 100) / 100);
        inst.slowStreak = 0;
        inst.width = 0;
        inst.height = 0;
        resizeInstance(inst);
      }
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
      if (interval > 0) adaptQuality(interval);
      for (var i = 0; i < instances.length; i += 1) {
        var inst = instances[i];
        if (inst.lost || inst.disposed) continue;
        if (!inst.visible || inst.reduced) {
          if (!inst.reduced) setState(inst, 'paused');
          continue;
        }
        inst.clock += delta;
        drawInstance(inst);
        setState(inst, 'running');
      }
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId || reducedMotion || document.hidden) return;
    if (!activeCount()) return;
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

  function drawStaticFrame(inst) {
    if (!inst || inst.lost) return;
    resizeInstance(inst);
    drawInstance(inst);
  }

  function handleIntersections(entries) {
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i];
      var inst = entry.target.__cyWebglInstance;
      if (!inst || inst.lost || inst.disposed) continue;
      inst.visible = entry.isIntersecting;
      if (entry.isIntersecting) {
        if (document.hidden) {
          setState(inst, 'hidden');
        } else if (reducedMotion || inst.reduced) {
          drawInstance(inst);
          setState(inst, 'static');
        } else {
          drawInstance(inst);
          setState(inst, 'running');
        }
      } else {
        setState(inst, 'paused');
      }
    }
    if (reducedMotion || document.hidden || !activeCount()) stopLoop();
    else startLoop();
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopLoop();
      for (var i = 0; i < instances.length; i += 1) {
        if (!instances[i].lost && !instances[i].disposed && instances[i].visible && !instances[i].reduced) {
          setState(instances[i], 'hidden');
        }
      }
      return;
    }
    if (reducedMotion) {
      for (var r = 0; r < instances.length; r += 1) {
        var reducedInst = instances[r];
        if (reducedInst.lost || reducedInst.disposed) continue;
        if (reducedInst.visible) {
          drawInstance(reducedInst);
          setState(reducedInst, 'static');
        } else {
          setState(reducedInst, 'paused');
        }
      }
      return;
    }
    for (var j = 0; j < instances.length; j += 1) {
      var inst = instances[j];
      if (inst.lost || inst.disposed) continue;
      if (inst.visible) setState(inst, 'running');
    }
    startLoop();
  }

  function handleMotionChange(event) {
    reducedMotion = event && typeof event.matches === 'boolean' ? event.matches : motionQuery.matches;
    if (reducedMotion) {
      stopLoop();
      for (var i = 0; i < instances.length; i += 1) {
        var inst = instances[i];
        if (inst.lost || inst.disposed) continue;
        inst.reduced = true;
        inst.clock = STATIC_TIME + i * 2.4;
        drawInstance(inst);
        setState(inst, 'static');
      }
      return;
    }
    for (var j = 0; j < instances.length; j += 1) {
      var item = instances[j];
      if (item.lost || item.disposed) continue;
      item.reduced = false;
      if (!item.visible) {
        setState(item, 'paused');
      } else if (document.hidden) {
        setState(item, 'hidden');
      } else {
        drawInstance(item);
        setState(item, 'running');
      }
    }
    if (!document.hidden && activeCount()) startLoop();
  }

  function handleResize() {
    for (var i = 0; i < instances.length; i += 1) {
      var inst = instances[i];
      if (inst.lost || inst.disposed) continue;
      if (resizeInstance(inst)) drawInstance(inst);
    }
  }

  function releaseGL(inst) {
    var gl = inst.gl;
    var canvas = inst.canvas;
    if (canvas) {
      if (inst.onLost) canvas.removeEventListener('webglcontextlost', inst.onLost, false);
      if (resizeObserver) resizeObserver.unobserve(canvas);
      if (intersectionObserver) intersectionObserver.unobserve(canvas);
    }
    if (gl) {
      if (inst.vao) gl.deleteVertexArray(inst.vao);
      if (inst.program) gl.deleteProgram(inst.program);
    }
    inst.vao = null;
    inst.program = null;
    inst.gl = null;
    inst.lost = true;
  }

  function fallbackInstance(inst) {
    var oldCanvas = inst.canvas;
    if (!oldCanvas || !oldCanvas.parentNode) {
      releaseGL(inst);
      return;
    }
    releaseGL(inst);
    var pos = instances.indexOf(inst);
    if (pos !== -1) instances.splice(pos, 1);
    oldCanvas.__cyWebglInstance = null;
    var fresh = oldCanvas.cloneNode(false);
    fresh.removeAttribute('data-flow-engine');
    fresh.removeAttribute('data-flow-state');
    fresh.__flowInstance = undefined;
    oldCanvas.parentNode.replaceChild(fresh, oldCanvas);
    inst.canvas = null;
    if (window.__infotrayFlow && typeof window.__infotrayFlow.attach === 'function') {
      window.__infotrayFlow.attach(fresh);
    } else {
      fresh.dataset.flowState = 'fallback';
    }
    if (activeCount()) startLoop();
    else stopLoop();
  }

  function disposeInstance(inst) {
    if (!inst || inst.disposed) return;
    inst.disposed = true;
    var canvas = inst.canvas;
    releaseGL(inst);
    if (canvas) {
      canvas.__cyWebglInstance = null;
      canvas.dataset.flowState = 'disposed';
    }
    var pos = instances.indexOf(inst);
    if (pos !== -1) instances.splice(pos, 1);
    if (!activeCount()) stopLoop();
  }

  function disposeAll() {
    stopLoop();
    var copy = instances.slice();
    for (var i = 0; i < copy.length; i += 1) disposeInstance(copy[i]);
  }

  function createInstance(canvas, index) {
    var light = canvas.dataset.flow === 'light';
    var mode = 0;
    if (light) mode = 1;
    if (!light && canvas.closest && canvas.closest('.rd-deck')) mode = 2;
    var gl = null;
    try {
      gl = canvas.getContext('webgl2', {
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
    if (!program) {
      var parent = canvas.parentNode;
      if (parent) {
        var fresh = canvas.cloneNode(false);
        fresh.removeAttribute('data-flow-engine');
        fresh.removeAttribute('data-flow-state');
        parent.replaceChild(fresh, canvas);
      }
      return null;
    }
    var vao = gl.createVertexArray();
    var software = detectSoftwareRenderer(gl);
    var quality = software ? SOFTWARE_QUALITY : 1;
    var inst = {
      canvas: canvas,
      gl: gl,
      program: program,
      vao: vao,
      uniforms: {
        time: gl.getUniformLocation(program, 'uTime'),
        res: gl.getUniformLocation(program, 'uRes'),
        mode: gl.getUniformLocation(program, 'uMode'),
        palette: gl.getUniformLocation(program, 'uPalette[0]')
      },
      mode: mode,
      palette: makePalette(light),
      width: 0,
      height: 0,
      quality: quality,
      slowStreak: 0,
      clock: 8 + index * 4.3,
      visible: true,
      state: '',
      reduced: false,
      lost: false,
      disposed: false,
      onLost: null
    };
    inst.onLost = function (event) {
      if (event && event.preventDefault) event.preventDefault();
      fallbackInstance(inst);
    };
    try {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform1f(inst.uniforms.mode, mode);
      gl.uniform3fv(inst.uniforms.palette, inst.palette);
      resizeInstance(inst);
      drawInstance(inst);
    } catch (error) {
      releaseGL(inst);
      var host = canvas.parentNode;
      if (host) {
        var replacement = canvas.cloneNode(false);
        replacement.removeAttribute('data-flow-engine');
        replacement.removeAttribute('data-flow-state');
        host.replaceChild(replacement, canvas);
      }
      return null;
    }
    canvas.addEventListener('webglcontextlost', inst.onLost, false);
    canvas.dataset.flowEngine = 'webgl2';
    canvas.setAttribute('aria-hidden', 'true');
    setState(inst, document.hidden ? 'hidden' : 'running');
    return inst;
  }

  function registerInstance(inst) {
    instances.push(inst);
    inst.canvas.__cyWebglInstance = inst;
    if (resizeObserver) resizeObserver.observe(inst.canvas);
    if (intersectionObserver) intersectionObserver.observe(inst.canvas);
  }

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

  for (var i = 0; i < canvases.length; i += 1) {
    var created = createInstance(canvases[i], i);
    if (created) registerInstance(created);
  }

  if (!instances.length) return;

  window.addEventListener('resize', handleResize, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  if (motionQuery.addEventListener) motionQuery.addEventListener('change', handleMotionChange);
  else if (motionQuery.addListener) motionQuery.addListener(handleMotionChange);
  window.addEventListener('pagehide', function (event) {
    if (!event.persisted) disposeAll();
  });

  window.__infotrayWebgl = {
    engine: 'webgl2',
    instances: instances,
    dispose: disposeAll
  };

  if (!document.hidden) startLoop();
})();
