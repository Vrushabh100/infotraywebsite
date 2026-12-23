/* Infotray — original Canvas2D chrome-ribbon flow.
   Dark hero/deck palette: silver, steel and white ribbons with subtle
   iridescent cyan/amber/violet edges, composited with screen.
   Light manifesto palette: silver/chrome/white ribbons with a subtle
   rainbow edge, composited source-over on off-white.
   DPR capped at 1.5. Pauses offscreen and when the tab is hidden.
   Reduced motion renders one static composition. No pointer tracking. */
(function () {
  'use strict';

  var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas[data-flow]')).filter(function (canvas) {
    return canvas.dataset.flowEngine !== 'webgl2';
  });

  var TWO_PI = Math.PI * 2;
  var SAMPLES = 44;
  var MAX_DPR = 1.5;
  var FRAME_INTERVAL = 1000 / 30;
  var STATIC_OFFSET = 19.5;

  var motionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: null, addListener: null };

  var SETTINGS = {
    light: {
      composite: 'source-over',
      ribbonCount: 7,
      widthScale: 1.3,
      alpha: 0.46,
      sheen: 0.72,
      edge: 0.58,
      bubbleAlpha: 0.2,
      seed: 20261217,
      palette: [
        [166, 174, 190],
        [112, 120, 138],
        [216, 221, 230],
        [246, 247, 250],
        [80, 88, 104],
        [188, 196, 210]
      ],
      iridescence: [
        [255, 156, 124],
        [128, 208, 255],
        [188, 156, 255],
        [255, 214, 142]
      ]
    },
    dark: {
      composite: 'screen',
      ribbonCount: 6,
      widthScale: 1.18,
      alpha: 0.4,
      sheen: 0.38,
      edge: 0.52,
      bubbleAlpha: 0.16,
      seed: 2292026,
      palette: [
        [236, 240, 248],
        [160, 168, 184],
        [250, 250, 252],
        [112, 120, 136],
        [190, 198, 212],
        [84, 90, 104]
      ],
      iridescence: [
        [110, 214, 255],
        [255, 190, 116],
        [178, 144, 255],
        [120, 232, 222]
      ]
    }
  };

  var instances = [];
  var rafId = 0;
  var lastNow = 0;
  var lastDraw = 0;
  var resizeQueued = 0;
  var observer = null;
  var resizeObserver = null;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function mod(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function rgba(color, alpha) {
    var a = clamp(alpha, 0, 1);
    return 'rgba(' + color[0] + ',' + color[1] + ',' + color[2] + ',' + a.toFixed(3) + ')';
  }

  function mix(a, b, amount) {
    var t = clamp(amount, 0, 1);
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function makeRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createRibbons(settings, random) {
    var ribbons = [];
    var palette = settings.palette;
    for (var i = 0; i < settings.ribbonCount; i += 1) {
      var lane = (i + 0.5) / settings.ribbonCount;
      var base = clamp(lane + (random() - 0.5) * 0.12, 0.06, 0.94);
      var directionA = random() > 0.5 ? 1 : -1;
      var directionB = random() > 0.5 ? 1 : -1;
      ribbons.push({
        base: base,
        slope: (random() - 0.5) * 0.4,
        amp1: 0.055 + random() * 0.085,
        amp2: 0.02 + random() * 0.042,
        freq1: 0.72 + random() * 0.68,
        freq2: 1.6 + random() * 1.25,
        phase1: random() * TWO_PI,
        phase2: random() * TWO_PI,
        speed1: (0.18 + random() * 0.22) * directionA,
        speed2: (0.15 + random() * 0.2) * directionB,
        width: (0.1 + random() * 0.14) * (settings.widthScale || 1),
        widthFreq: 0.65 + random() * 0.95,
        widthPhase: random() * TWO_PI,
        widthSpeed: (0.28 + random() * 0.28) * 0.5,
        alpha: settings.alpha * (0.78 + random() * 0.42),
        sheenAlpha: settings.sheen * (0.7 + random() * 0.5),
        edgeAlpha: settings.edge * (0.62 + random() * 0.46),
        c0: i % palette.length,
        c1: (i + 1) % palette.length,
        c2: (i + 2 + (random() > 0.5 ? 1 : 0)) % palette.length
      });
    }
    ribbons.sort(function (a, b) {
      return b.width - a.width;
    });
    return ribbons;
  }

  function createBubbles(settings, random) {
    var bubbles = [];
    var palette = settings.palette;
    for (var i = 0; i < 8; i += 1) {
      bubbles.push({
        x: random(),
        y: 0.08 + random() * 0.84,
        radius: 2.2 + random() * 5.8,
        driftX: (random() - 0.5) * 0.011,
        bob: 0.012 + random() * 0.024,
        phase: random() * TWO_PI,
        speed: 0.16 + random() * 0.22,
        color: palette[i % palette.length],
        alpha: settings.bubbleAlpha * (0.6 + random() * 0.6)
      });
    }
    return bubbles;
  }

  function makeInstance(canvas, themeName, index) {
    var settings = SETTINGS[themeName] || SETTINGS.light;
    var ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      canvas.dataset.flowState = 'unsupported';
      return null;
    }
    var random = makeRandom(settings.seed);
    var inst = {
      canvas: canvas,
      ctx: ctx,
      theme: themeName,
      settings: settings,
      ribbons: createRibbons(settings, random),
      bubbles: createBubbles(settings, random),
      width: 0,
      height: 0,
      dpr: 1,
      clock: 5 + index * 3.1,
      state: '',
      visible: true,
      ax: new Float32Array(SAMPLES + 1),
      ay: new Float32Array(SAMPLES + 1),
      bx: new Float32Array(SAMPLES + 1),
      by: new Float32Array(SAMPLES + 1),
      cx: new Float32Array(SAMPLES + 1),
      cy: new Float32Array(SAMPLES + 1),
      nx: new Float32Array(SAMPLES + 1),
      ny: new Float32Array(SAMPLES + 1),
      half: new Float32Array(SAMPLES + 1),
      sax: new Float32Array(SAMPLES + 1),
      say: new Float32Array(SAMPLES + 1),
      sbx: new Float32Array(SAMPLES + 1),
      sby: new Float32Array(SAMPLES + 1)
    };
    canvas.__flowInstance = inst;
    return inst;
  }

  function setState(inst, state) {
    if (inst.state === state) return;
    inst.state = state;
    inst.canvas.dataset.flowState = state;
  }

  function staticClock(inst) {
    return STATIC_OFFSET + instances.indexOf(inst) * 2.4;
  }

  function resizeCanvas(inst) {
    var rect = inst.canvas.getBoundingClientRect();
    var width = Math.max(0, Math.round(rect.width));
    var height = Math.max(0, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    var pixelWidth = Math.max(1, Math.round(width * dpr));
    var pixelHeight = Math.max(1, Math.round(height * dpr));
    if (
      inst.width === width &&
      inst.height === height &&
      inst.dpr === dpr &&
      inst.canvas.width === pixelWidth &&
      inst.canvas.height === pixelHeight
    ) {
      return false;
    }
    inst.width = width;
    inst.height = height;
    inst.dpr = dpr;
    inst.canvas.width = pixelWidth;
    inst.canvas.height = pixelHeight;
    inst.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function drawRibbon(inst, ribbon, clock, width, height) {
    var ctx = inst.ctx;
    var settings = inst.settings;
    var ax = inst.ax;
    var ay = inst.ay;
    var bx = inst.bx;
    var by = inst.by;
    var cx = inst.cx;
    var cy = inst.cy;
    var nx = inst.nx;
    var ny = inst.ny;
    var half = inst.half;
    var sax = inst.sax;
    var say = inst.say;
    var sbx = inst.sbx;
    var sby = inst.sby;

    var hOverW = height / width;
    var wave1K = (height * ribbon.amp1 * ribbon.freq1 * TWO_PI) / width;
    var wave2K = (height * ribbon.amp2 * ribbon.freq2 * TWO_PI) / width;
    var i;
    var xn;
    var x;
    var p1;
    var p2;
    var y;
    var dydx;
    var inv;
    var normalX;
    var normalY;
    var wPhase;
    var hw;

    for (i = 0; i <= SAMPLES; i += 1) {
      xn = -0.08 + (1.16 * i) / SAMPLES;
      x = xn * width;
      p1 = xn * ribbon.freq1 * TWO_PI + ribbon.phase1 + clock * ribbon.speed1;
      p2 = xn * ribbon.freq2 * TWO_PI + ribbon.phase2 + clock * ribbon.speed2;
      y =
        height * (ribbon.base + ribbon.slope * (xn - 0.5)) +
        height * ribbon.amp1 * Math.sin(p1) +
        height * ribbon.amp2 * Math.sin(p2);
      dydx =
        hOverW * ribbon.slope +
        wave1K * Math.cos(p1) +
        wave2K * Math.cos(p2);
      inv = 1 / Math.sqrt(1 + dydx * dydx);
      normalX = -dydx * inv;
      normalY = inv;
      wPhase = xn * ribbon.widthFreq * TWO_PI + ribbon.widthPhase + clock * ribbon.widthSpeed;
      hw = ribbon.width * height * (0.7 + 0.3 * Math.sin(wPhase)) * 0.5;

      cx[i] = x;
      cy[i] = y;
      nx[i] = normalX;
      ny[i] = normalY;
      half[i] = hw;
      ax[i] = x + normalX * hw;
      ay[i] = y + normalY * hw;
      bx[i] = x - normalX * hw;
      by[i] = y - normalY * hw;
      sax[i] = x + normalX * hw * 0.68;
      say[i] = y + normalY * hw * 0.68;
      sbx[i] = x + normalX * hw * 0.16;
      sby[i] = y + normalY * hw * 0.16;
    }

    var c0 = settings.palette[ribbon.c0];
    var c1 = settings.palette[ribbon.c1];
    var c2 = settings.palette[ribbon.c2];

    var fill = ctx.createLinearGradient(0, 0, width, height * 0.58);
    fill.addColorStop(0, rgba(c0, 0));
    fill.addColorStop(0.12, rgba(c0, ribbon.alpha * 0.55));
    fill.addColorStop(0.44, rgba(c1, ribbon.alpha));
    fill.addColorStop(0.7, rgba(c2, ribbon.alpha * 0.74));
    fill.addColorStop(0.9, rgba(c2, ribbon.alpha * 0.22));
    fill.addColorStop(1, rgba(c2, 0));

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(ax[0], ay[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(ax[i], ay[i]);
    for (i = SAMPLES; i >= 0; i -= 1) ctx.lineTo(bx[i], by[i]);
    ctx.closePath();
    ctx.fill();

    var sheenColor = mix(c1, [255, 255, 255], 0.58);
    var sheen = ctx.createLinearGradient(0, 0, width, 0);
    sheen.addColorStop(0, rgba(sheenColor, 0));
    sheen.addColorStop(0.18, rgba(sheenColor, ribbon.sheenAlpha * 0.42));
    sheen.addColorStop(0.48, rgba(sheenColor, ribbon.sheenAlpha));
    sheen.addColorStop(0.8, rgba(sheenColor, ribbon.sheenAlpha * 0.34));
    sheen.addColorStop(1, rgba(sheenColor, 0));

    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(sax[0], say[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(sax[i], say[i]);
    for (i = SAMPLES; i >= 0; i -= 1) ctx.lineTo(sbx[i], sby[i]);
    ctx.closePath();
    ctx.fill();

    var irid = settings.iridescence;
    if (irid && irid.length) {
      var edgeGradient = ctx.createLinearGradient(0, height * 0.08, width, height * 0.92);
      var stops = 6;
      var edgeBoost = inst.theme === 'dark' ? 0.68 : 0.56;
      for (var s = 0; s < stops; s += 1) {
        var edgeColor = irid[(ribbon.c0 + s) % irid.length];
        var edgeT = s / (stops - 1);
        var edgeFade = edgeT === 0 || edgeT === 1 ? 0.28 : 0.72 + 0.28 * Math.sin(edgeT * Math.PI);
        edgeGradient.addColorStop(edgeT, rgba(edgeColor, ribbon.edgeAlpha * edgeBoost * edgeFade));
      }
      ctx.strokeStyle = edgeGradient;
    } else {
      var rimColor = mix(c1, [255, 255, 255], 0.68);
      ctx.strokeStyle = rgba(rimColor, ribbon.edgeAlpha);
    }
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(ax[0], ay[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(ax[i], ay[i]);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(bx[0], by[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(bx[i], by[i]);
    ctx.stroke();

    var rimX = mix(c1, [255, 255, 255], 0.7);
    ctx.strokeStyle = rgba(rimX, ribbon.edgeAlpha * 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ax[0], ay[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(ax[i], ay[i]);
    ctx.stroke();

    ctx.strokeStyle = rgba(c1, ribbon.alpha * 0.66);
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx[0], cy[0]);
    for (i = 1; i <= SAMPLES; i += 1) ctx.lineTo(cx[i], cy[i]);
    ctx.stroke();
  }

  function drawBubbles(inst, clock, width, height) {
    var ctx = inst.ctx;
    var scale = clamp(Math.min(width, height) / 720, 0.62, 1.08);
    for (var i = 0; i < inst.bubbles.length; i += 1) {
      var bubble = inst.bubbles[i];
      var bx = mod(bubble.x + clock * bubble.driftX, 1.08) - 0.04;
      var by = bubble.y + Math.sin(clock * bubble.speed + bubble.phase) * bubble.bob;
      var x = bx * width;
      var y = by * height;
      var radius = bubble.radius * scale;
      var halo = ctx.createRadialGradient(
        x - radius * 0.32,
        y - radius * 0.36,
        radius * 0.06,
        x,
        y,
        radius
      );
      halo.addColorStop(0, 'rgba(255,255,255,0.58)');
      halo.addColorStop(0.44, rgba(bubble.color, bubble.alpha));
      halo.addColorStop(1, rgba(bubble.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = rgba([255, 255, 255], inst.theme === 'dark' ? 0.16 : 0.26);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  function drawInstance(inst, clock) {
    if (!inst || inst.width < 2 || inst.height < 2) return;
    var ctx = inst.ctx;
    var width = inst.width;
    var height = inst.height;
    inst.clock = clock;

    ctx.setTransform(inst.dpr, 0, 0, inst.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.globalCompositeOperation = inst.settings.composite;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var i = 0; i < inst.ribbons.length; i += 1) {
      drawRibbon(inst, inst.ribbons[i], clock, width, height);
    }
    drawBubbles(inst, clock, width, height);
    ctx.restore();
  }

  function hasVisibleInstance() {
    for (var i = 0; i < instances.length; i += 1) {
      if (instances[i].visible) return true;
    }
    return false;
  }

  function drawAllStatic() {
    for (var i = 0; i < instances.length; i += 1) {
      var inst = instances[i];
      resizeCanvas(inst);
      drawInstance(inst, staticClock(inst));
      setState(inst, 'static');
    }
  }

  function tick(now) {
    rafId = 0;
    if (motionQuery.matches || document.hidden) return;
    if (!hasVisibleInstance()) {
      lastNow = 0;
      lastDraw = 0;
      return;
    }
    if (!lastNow) lastNow = now;
    if (!lastDraw || now - lastDraw >= FRAME_INTERVAL) {
      var delta = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      lastDraw = now;
      for (var i = 0; i < instances.length; i += 1) {
        var inst = instances[i];
        if (!inst.visible) {
          setState(inst, 'paused');
          continue;
        }
        inst.clock += delta;
        drawInstance(inst, inst.clock);
        setState(inst, 'running');
      }
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId || motionQuery.matches || document.hidden) return;
    if (!hasVisibleInstance()) return;
    lastNow = 0;
    lastDraw = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastNow = 0;
    lastDraw = 0;
  }

  function handleIntersections(entries) {
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i];
      var inst = entry.target.__flowInstance;
      if (!inst) continue;
      inst.visible = entry.isIntersecting;
      if (motionQuery.matches) {
        if (entry.isIntersecting) {
          resizeCanvas(inst);
          drawInstance(inst, staticClock(inst));
        }
        setState(inst, 'static');
        continue;
      }
      if (entry.isIntersecting) {
        if (document.hidden) {
          setState(inst, 'hidden');
        } else {
          setState(inst, 'running');
        }
      } else {
        setState(inst, 'paused');
      }
    }
    if (motionQuery.matches || document.hidden) {
      stopLoop();
    } else if (hasVisibleInstance()) {
      startLoop();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopLoop();
      for (var i = 0; i < instances.length; i += 1) {
        if (instances[i].visible) setState(instances[i], 'hidden');
      }
      return;
    }
    if (motionQuery.matches) {
      drawAllStatic();
      return;
    }
    for (var j = 0; j < instances.length; j += 1) {
      if (instances[j].visible) setState(instances[j], 'running');
    }
    startLoop();
  }

  function handleMotionChange() {
    if (motionQuery.matches) {
      stopLoop();
      drawAllStatic();
      return;
    }
    for (var i = 0; i < instances.length; i += 1) {
      var inst = instances[i];
      if (!inst.visible) {
        setState(inst, 'paused');
      } else if (document.hidden) {
        setState(inst, 'hidden');
      } else {
        drawInstance(inst, inst.clock);
        setState(inst, 'running');
      }
    }
    startLoop();
  }

  function handleResize() {
    if (resizeQueued) return;
    resizeQueued = window.requestAnimationFrame(function () {
      resizeQueued = 0;
      for (var i = 0; i < instances.length; i += 1) {
        var inst = instances[i];
        var changed = resizeCanvas(inst);
        if (!changed) continue;
        if (motionQuery.matches) {
          drawInstance(inst, staticClock(inst));
        } else if (!inst.visible || document.hidden || !rafId) {
          drawInstance(inst, inst.clock);
        }
      }
    });
  }

  function attachInstance(canvas) {
    if (!canvas || canvas.__flowInstance) return null;
    var themeName = canvas.dataset.flow === 'dark' ? 'dark' : 'light';
    var instance = makeInstance(canvas, themeName, instances.length);
    if (!instance) return null;
    instances.push(instance);
    canvas.setAttribute('aria-hidden', 'true');
    resizeCanvas(instance);
    if (motionQuery.matches) {
      drawInstance(instance, staticClock(instance));
      setState(instance, 'static');
    } else {
      drawInstance(instance, instance.clock);
      setState(instance, document.hidden ? 'hidden' : 'running');
    }
    if (observer) observer.observe(canvas);
    if (resizeObserver) resizeObserver.observe(canvas);
    if (!motionQuery.matches && !document.hidden) startLoop();
    return instance;
  }

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(handleIntersections, {
      root: null,
      rootMargin: '140px 0px',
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

  for (var i = 0; i < canvases.length; i += 1) {
    attachInstance(canvases[i]);
  }

  window.__infotrayFlow = {
    attach: function (canvas) {
      return attachInstance(canvas);
    }
  };

  if (!motionQuery.matches && !document.hidden) startLoop();
})();
