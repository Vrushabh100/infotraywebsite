/* Infotray — v5 twisted-glass ribbon overlay + giant INFOTRAY hero word (v1.4.0).
   One raw WebGL twisted glass ribbon (sine centreline + cosine twist) on a
   fixed full-viewport canvas with transparent output outside the ribbon, its
   glow and glints, using the v5 INFOTRAY 2D-canvas texture. A second, lighter
   WebGL canvas inside the hero draws the same v5 word texture and back glows
   behind the hero text. Appearance comes from the public site-settings
   endpoint (glassShine 0..100 mapped to the v5 k uniform, stripMode subtle
   ~0.45 / vivid 1.0); there are no public controls. DPR is capped at 1.5,
   drawing at 30 fps, paused when hidden/offscreen, reduced motion renders a
   static frame, and WebGL failure or context loss falls back to CSS. */
(function () {
  'use strict';

  var overlay = document.getElementById('site-strip');
  var heroCanvas = document.getElementById('site-hero-word');
  var heroSection = heroCanvas ? heroCanvas.closest('.cy-hero') : null;
  if (!overlay && !heroCanvas) return;

  var SETTINGS_URL = 'https://infotrayserver-1.onrender.com/api/site-settings';
  var DEFAULT_SHINE = 70;
  var DEFAULT_MODE = 'vivid';
  var SUBTLE_SCALE = 0.45;
  var MAX_DPR = 1.5;
  var FRAME_INTERVAL = 1000 / 30;
  var INTRO_MS = 1800;
  var STATIC_TIME = 1.2;
  var STATIC_GAP = 1.8;

  var mqReduce = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: null, addListener: null };
  var still = !!mqReduce.matches;

  var settings = { shine: DEFAULT_SHINE, mode: DEFAULT_MODE };
  var kTarget = DEFAULT_SHINE / 100;
  var kNow = kTarget;
  var subTarget = 1;
  var subNow = 1;

  function themeIsLight() {
    try {
      if (window.InfotraySiteTheme && typeof window.InfotraySiteTheme.get === 'function') {
        return window.InfotraySiteTheme.get() === 'light';
      }
    } catch (error) { /* fall through to the root attribute */ }
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  var lightTarget = themeIsLight() ? 1 : 0;
  var lv = lightTarget;

  var ptr = { tx: 0.5, ty: 0.6, on: 0, mx: 0.5, my: 0.6, mz: 0 };

  var STRIP_VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

  var STRIP_FS = [
    'precision highp float;',
    'uniform vec2 r;',
    'uniform float t,k,uSubtle;',
    'uniform vec3 m;',
    'uniform float L,I;',
    'uniform sampler2D tx;',
    'vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}',
    'vec3 back(vec2 uv){',
    ' float a=r.x/r.y;vec2 p=vec2((uv.x-.5)*a,uv.y-(a<1.?.66:.62));',
    ' vec3 o=vec3(.018,.018,.026);',
    ' vec2 g1=p-vec2(-.3*min(a,1.),.05);',
    ' vec2 g2=p-vec2(.4*min(a,1.6),-.02);',
    ' o+=vec3(.22,.08,.55)*exp(-dot(g1,g1)*9.)*.55;',
    ' o+=vec3(0.,.35,.55)*exp(-dot(g2,g2)*9.)*.5;',
    ' o+=texture2D(tx,uv).r*vec3(.34);',
    ' vec3 w=vec3(.965,.968,.98);',
    ' w=mix(w,vec3(.86,.81,1.),exp(-dot(g1,g1)*9.)*.45);',
    ' w=mix(w,vec3(.76,.92,1.),exp(-dot(g2,g2)*9.)*.5);',
    ' w=mix(w,vec3(.20,.20,.28),texture2D(tx,uv).r*.30);',
    ' return mix(o,w,L);',
    '}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;float a=r.x/r.y;',
    ' float x=(uv.x-.5)*a,y=uv.y;',
    ' float base=a<1.?.66:.62;',
    ' float cy=base+.13*sin(x*2.3+t)+.045*sin(x*5.1-t*1.4)+(a<1.?.04:.16)*x;',
    ' cy+=(m.y-cy)*.35*m.z*exp(-pow((x-(m.x-.5)*a)*3.2,2.));',
    ' float tw=x*3.4-t*.9;',
    ' float eI=smoothstep(0.,1.,I*2.-uv.x);',
    ' float w=(a<1.?.088:.112)*sqrt((a<1.?.42:.16)+(a<1.?.58:.84)*cos(tw)*cos(tw))*eI;',
    ' w=max(w,.0001);',
    ' float d=y-cy,n=d/w,an=abs(n);',
    ' float body=1.-smoothstep(1.0-.004/w,1.0+.004/w,an);',
    ' float sub=uSubtle;',
    ' vec3 col=hue(x*.5+n*.22+tw*.12);',
    ' col=mix(vec3(dot(col,vec3(.299,.587,.114))),col,mix(.35,1.,sub));',
    ' float out_=max(abs(d)-w,0.)+(1.-eI);',
    ' float face=sin(tw);',
    ' float bend=n*an*an*w*1.5;',
    ' vec2 off=vec2(.035*sin(tw)*(1.-n*n),-bend);',
    ' float glow=(exp(-out_*30.)*.34+exp(-out_*7.)*.12)*k*sub;',
    ' float line=exp(-pow((y-cy+w+.085)*22.,2.))*pow(max(0.,sin(x*11.+tw*2.)),3.)*.11*k*sub;',
    ' vec3 outerD=col*(glow+line)*(1.-body);',
    ' float outerAD=clamp((glow+line)*(1.-body),0.,1.);',
    ' vec3 g=vec3(back(uv+off*1.18).r,back(uv+off).g,back(uv+off*.82).b)*1.4+.03;',
    ' g+=col*(.04+.75*pow(an,4.))*(.4+k)*sub;',
    ' g+=mix(col,vec3(1.),.65)*exp(-pow((an-.95)*22.,2.))*(.6+.6*k)*sub;',
    ' g*=1.-.55*exp(-pow((an-.8)*11.,2.));',
    ' g+=vec3(exp(-pow((n-.48*face)*8.,2.))*.34+exp(-pow((n+.6*face)*26.,2.))*.22)*k*sub;',
    ' g+=col*exp(-pow((an-.66)*14.,2.))*.22*k*sub;',
    ' g+=hue(n*.9+x*1.3-t*.1)*pow(abs(face),6.)*.16*k*sub;',
    ' g=mix(g,1.-exp(-g*1.7),.65);',
    ' float sy=y-cy+.05;',
    ' float halo1=exp(-pow(max(abs(sy)-w*.65,0.)*24.,2.))*.20*sub*(1.-body);',
    ' vec3 haloC=mix(vec3(.25,.22,.45),col,.45);',
    ' float halo2=exp(-out_*38.)*.28*k*sub*(1.-body);',
    ' vec3 outerL=haloC*halo1+col*halo2;',
    ' float outerAL=clamp(halo1+halo2,0.,1.);',
    ' vec3 q=vec3(back(uv+off*1.18).r,back(uv+off).g,back(uv+off*.82).b);',
    ' q=mix(q,col,(.10+(.34+.40*k)*pow(an,3.))*sub);',
    ' q=mix(q,q*q,.35*exp(-pow((an-.8)*10.,2.)));',
    ' q=mix(q,hue(x*.5+n*.22+tw*.12+.08)*.82,exp(-pow((an-.95)*20.,2.))*(.55+.4*k)*sub);',
    ' q=mix(q,vec3(1.),clamp(exp(-pow((n-.48*face)*8.,2.))*.85+exp(-pow((n+.6*face)*24.,2.))*.6+exp(-pow((an-.83)*30.,2.))*.7,0.,1.)*(.35+.65*k)*sub);',
    ' vec3 bodyCol=mix(g,q,L);',
    ' vec3 outerP=mix(outerD,outerL,L);',
    ' float outerA=mix(outerAD,outerAL,L);',
    ' float grain=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/90.;',
    ' bodyCol+=vec3(grain);',
    ' float gx=uv.x+n*.035-(fract(t*.22)*1.8-.4);',
    ' float glint=exp(-gx*gx*260.)*body*k*sub;',
    ' bodyCol=mix(bodyCol,vec3(1.),glint*mix(.42,.7,L));',
    ' float bodyAlpha=clamp(.55+.30*smoothstep(.25,.95,an)+.06*pow(an,6.)+glint*.25,0.,.94);',
    ' float bodyA=bodyAlpha*body;',
    ' vec3 premul=bodyCol*bodyA+outerP*(1.-bodyA);',
    ' float alpha=bodyA+outerA*(1.-bodyA);',
    ' vec2 cell=vec2(x-t*.06,y)*26.;vec2 id=floor(cell);',
    ' float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453);',
    ' vec2 sp=fract(cell)-.5-(vec2(fract(h*13.7),fract(h*71.3))-.5)*.6;',
    ' float near=exp(-pow(max(abs(d)-w,0.)*9.,2.))*(1.-body);',
    ' float star=step(.86,h)*near*pow(.5+.5*sin(t*7.+h*60.),3.)*(exp(-dot(sp,sp)*260.)+.35*exp(-abs(sp.x)*40.-abs(sp.y)*7.)+.35*exp(-abs(sp.y)*40.-abs(sp.x)*7.))*k*sub*smoothstep(.6,1.,I);',
    ' star=clamp(star,0.,1.);',
    ' vec3 starCol=mix(vec3(1.),hue(h*9.)*.8,L);',
    ' premul=premul*(1.-star)+starCol*star;',
    ' alpha=alpha*(1.-star)+star;',
    ' alpha=clamp(alpha,0.,1.);',
    ' premul=min(max(premul,vec3(0.)),vec3(alpha));',
    ' float gate=smoothstep(.02,.055,alpha);',
    ' gl_FragColor=vec4(premul*gate,alpha*gate);',
    '}'
  ].join('\n');

  var HERO_FS = [
    'precision highp float;',
    'uniform vec2 r;',
    'uniform float L;',
    'uniform sampler2D tx;',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;',
    ' float a=r.x/r.y;',
    ' vec2 p=vec2((uv.x-.5)*a,uv.y-(a<1.?.66:.62));',
    ' vec2 q1=p-vec2(-.3*min(a,1.),.05);',
    ' vec2 q2=p-vec2(.4*min(a,1.6),-.02);',
    ' float g1=exp(-dot(q1,q1)*9.);',
    ' float g2=exp(-dot(q2,q2)*9.);',
    ' float w=texture2D(tx,uv).r;',
    ' vec3 dp=vec3(.22,.08,.55)*g1*.55+vec3(0.,.35,.55)*g2*.5+vec3(.36,.36,.42)*w;',
    ' float da=clamp(max(dp.r,max(dp.g,dp.b))+w*.10,0.,1.);',
    ' vec3 lp=vec3(.86,.81,1.)*g1*.30+vec3(.76,.92,1.)*g2*.28+vec3(.10,.10,.16)*w*.50;',
    ' float la=clamp(max(g1*.30,g2*.28)+w*.50,0.,1.);',
    ' float al=mix(da,la,L);',
    ' vec3 prem=mix(dp,lp,L);',
    ' prem=min(prem,vec3(al));',
    ' gl_FragColor=vec4(prem,al);',
    '}'
  ].join('\n');

  function makeShader(gl, type, src) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function makeProgram(gl, fsSrc) {
    var vs = makeShader(gl, gl.VERTEX_SHADER, STRIP_VS);
    if (!vs) return null;
    var fs = makeShader(gl, gl.FRAGMENT_SHADER, fsSrc);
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
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    return program;
  }

  function makeGeometry(gl) {
    var buffer = gl.createBuffer();
    if (!buffer) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return buffer;
  }

  function makeTexture(gl) {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var texture = gl.createTexture();
    if (!texture) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    return { gl: gl, canvas: canvas, ctx: ctx, tex: texture };
  }

  function paintWord(unit, w, h) {
    var canvas = unit.canvas;
    var ctx = unit.ctx;
    unit.gl.bindTexture(unit.gl.TEXTURE_2D, unit.tex);
    canvas.width = Math.min(Math.max(1, w | 0), 2048);
    canvas.height = Math.min(Math.max(1, h | 0), 2048);
    var W = canvas.width;
    var H = canvas.height;
    var tall = w < h;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var words = tall ? ['INFO', 'TRAY'] : ['INFOTRAY'];
    ctx.font = '800 100px system-ui,sans-serif';
    var measure = ctx.measureText(words[0]).width;
    var size = 100 * W * (tall ? 0.82 : 0.9) / Math.max(1, measure);
    ctx.font = '800 ' + size + 'px system-ui,sans-serif';
    for (var i = 0; i < words.length; i += 1) {
      ctx.fillText(words[i], W / 2, H * (tall ? 0.215 : 0.32) + i * size * 0.86);
    }
    unit.gl.texImage2D(unit.gl.TEXTURE_2D, 0, unit.gl.RGBA, unit.gl.RGBA, unit.gl.UNSIGNED_BYTE, canvas);
  }

  /* ---------------------------------------------------------------------- */
  /* Twisted-glass strip overlay                                             */
  /* ---------------------------------------------------------------------- */

  var strip = null;
  var stripVisible = true;
  var pageHidden = !!document.hidden;
  var animTime = 0;
  var heroDirty = true;
  var rafId = null;
  var lastTick = 0;

  function stripFallback() {
    if (!overlay) return;
    if (strip) {
      try { strip.gl.deleteProgram && strip.gl.deleteProgram(strip.pr); } catch (error) { /* ignore */ }
      strip = null;
    }
    overlay.classList.add('site-strip-overlay--fallback');
    overlay.dataset.render = 'fallback';
    overlay.dataset.ready = 'false';
    ensureLoop();
  }

  function getStripUniforms(gl, program) {
    return {
      r: gl.getUniformLocation(program, 'r'),
      t: gl.getUniformLocation(program, 't'),
      k: gl.getUniformLocation(program, 'k'),
      uSubtle: gl.getUniformLocation(program, 'uSubtle'),
      m: gl.getUniformLocation(program, 'm'),
      L: gl.getUniformLocation(program, 'L'),
      I: gl.getUniformLocation(program, 'I'),
      tx: gl.getUniformLocation(program, 'tx')
    };
  }

  function buildStrip(gl) {
    var program = makeProgram(gl, STRIP_FS);
    if (!program) return null;
    var texture = makeTexture(gl);
    var buffer = makeGeometry(gl);
    if (!texture || !buffer) {
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);
    var uniforms = getStripUniforms(gl, program);
    gl.uniform1i(uniforms.tx, 0);
    var unit = {
      gl: gl,
      pr: program,
      U: uniforms,
      tex: texture,
      buf: buffer,
      cssW: 0,
      cssH: 0,
      lost: false
    };
    return unit;
  }

  function resizeStrip() {
    if (!strip || strip.lost) return;
    var cw = Math.max(1, overlay.clientWidth || window.innerWidth || 1);
    var ch = Math.max(1, overlay.clientHeight || window.innerHeight || 1);
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    var w = Math.max(1, Math.round(cw * dpr));
    var h = Math.max(1, Math.round(ch * dpr));
    if (overlay.width !== w || overlay.height !== h || strip.cssW !== cw || strip.cssH !== ch) {
      overlay.width = w;
      overlay.height = h;
      strip.cssW = cw;
      strip.cssH = ch;
      strip.gl.viewport(0, 0, w, h);
      paintWord(strip.tex, w, h);
    }
  }

  function drawStripFrame(staticMode) {
    if (!strip || strip.lost) return;
    resizeStrip();
    var gl = strip.gl;
    var U = strip.U;
    gl.useProgram(strip.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, strip.buf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, strip.tex.tex);
    gl.uniform2f(U.r, overlay.width, overlay.height);
    gl.uniform1f(U.t, staticMode ? STATIC_TIME : 1.2 + animTime * 0.35);
    gl.uniform1f(U.k, staticMode ? kTarget : kNow);
    gl.uniform1f(U.uSubtle, staticMode ? subTarget : subNow);
    gl.uniform1f(U.L, staticMode ? lightTarget : lv);
    gl.uniform1f(U.I, staticMode ? 1 : Math.min(1, (animTime * 1000) / INTRO_MS));
    gl.uniform3f(U.m, staticMode ? 0.5 : ptr.mx, staticMode ? 0.6 : ptr.my, staticMode ? 0 : ptr.mz);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    overlay.dataset.ready = 'true';
  }

  function onStripLost(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (strip) strip.lost = true;
    if (overlay) {
      overlay.classList.add('site-strip-overlay--fallback');
      overlay.dataset.render = 'fallback';
      overlay.dataset.ready = 'false';
    }
    ensureLoop();
  }

  function onStripRestored() {
    if (!overlay || !strip) return;
    var gl = strip.gl;
    var rebuilt = buildStrip(gl);
    if (!rebuilt) {
      stripFallback();
      return;
    }
    strip = rebuilt;
    overlay.classList.remove('site-strip-overlay--fallback');
    overlay.dataset.render = 'webgl';
    if (still) {
      drawStripFrame(true);
    } else {
      ensureLoop();
    }
  }

  function initStrip() {
    if (!overlay) return;
    var gl = null;
    try {
      gl = overlay.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false
      });
    } catch (error) { gl = null; }
    if (!gl) {
      stripFallback();
      return;
    }
    var built = buildStrip(gl);
    if (!built) {
      stripFallback();
      return;
    }
    strip = built;
    overlay.classList.remove('site-strip-overlay--fallback');
    overlay.dataset.render = 'webgl';
    overlay.addEventListener('webglcontextlost', onStripLost, false);
    overlay.addEventListener('webglcontextrestored', onStripRestored, false);
    if (still) drawStripFrame(true);
  }

  /* ---------------------------------------------------------------------- */
  /* Hero INFOTRAY word                                                      */
  /* ---------------------------------------------------------------------- */

  var hero = null;
  var heroVisible = true;

  function heroFallback() {
    if (!heroCanvas) return;
    hero = null;
    heroCanvas.classList.add('cy-hero__word--fallback');
    heroCanvas.dataset.render = 'fallback';
    heroCanvas.dataset.ready = 'false';
    if (heroSection) heroSection.classList.add('has-word-fallback');
  }

  function buildHero(gl) {
    var program = makeProgram(gl, HERO_FS);
    if (!program) return null;
    var texture = makeTexture(gl);
    var buffer = makeGeometry(gl);
    if (!texture || !buffer) {
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);
    var uniforms = {
      r: gl.getUniformLocation(program, 'r'),
      L: gl.getUniformLocation(program, 'L'),
      tx: gl.getUniformLocation(program, 'tx')
    };
    gl.uniform1i(uniforms.tx, 0);
    return { gl: gl, pr: program, U: uniforms, tex: texture, buf: buffer, lost: false };
  }

  function drawHeroFrame(staticMode) {
    if (!hero || hero.lost || !heroCanvas) return;
    var cw = Math.max(1, heroCanvas.clientWidth || (heroSection ? heroSection.clientWidth : 1) || 1);
    var ch = Math.max(1, heroCanvas.clientHeight || (heroSection ? heroSection.clientHeight : 1) || 1);
    if (cw < 2 || ch < 2) return;
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    var w = Math.max(1, Math.round(cw * dpr));
    var h = Math.max(1, Math.round(ch * dpr));
    var gl = hero.gl;
    if (heroCanvas.width !== w || heroCanvas.height !== h) {
      heroCanvas.width = w;
      heroCanvas.height = h;
      gl.viewport(0, 0, w, h);
      paintWord(hero.tex, w, h);
    }
    gl.useProgram(hero.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, hero.buf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hero.tex.tex);
    gl.uniform2f(hero.U.r, w, h);
    gl.uniform1f(hero.U.L, staticMode ? lightTarget : lv);
    gl.uniform1i(hero.U.tx, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    heroCanvas.dataset.ready = 'true';
  }

  function onHeroLost(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (hero) hero.lost = true;
    heroCanvas.classList.add('cy-hero__word--fallback');
    heroCanvas.dataset.render = 'fallback';
    heroCanvas.dataset.ready = 'false';
    if (heroSection) heroSection.classList.add('has-word-fallback');
    ensureLoop();
  }

  function onHeroRestored() {
    if (!heroCanvas || !hero) return;
    var rebuilt = buildHero(hero.gl);
    if (!rebuilt) {
      heroFallback();
      return;
    }
    hero = rebuilt;
    heroCanvas.classList.remove('cy-hero__word--fallback');
    if (heroSection) heroSection.classList.remove('has-word-fallback');
    heroCanvas.dataset.render = 'webgl';
    heroCanvas.width = 0;
    heroCanvas.height = 0;
    drawHeroFrame(still);
  }

  function initHero() {
    if (!heroCanvas) return;
    var gl = null;
    try {
      gl = heroCanvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false
      });
    } catch (error) { gl = null; }
    if (!gl) {
      heroFallback();
      return;
    }
    var built = buildHero(gl);
    if (!built) {
      heroFallback();
      return;
    }
    hero = built;
    heroCanvas.classList.remove('cy-hero__word--fallback');
    if (heroSection) heroSection.classList.remove('has-word-fallback');
    heroCanvas.dataset.render = 'webgl';
    heroCanvas.addEventListener('webglcontextlost', onHeroLost, false);
    heroCanvas.addEventListener('webglcontextrestored', onHeroRestored, false);
    drawHeroFrame(still);
  }

  /* ---------------------------------------------------------------------- */
  /* Shared 30 fps loop, visibility, theme, resize                           */
  /* ---------------------------------------------------------------------- */

  function stripRunning() {
    return Boolean(strip && !strip.lost && !still && !pageHidden && stripVisible);
  }

  function heroRunning() {
    return Boolean(hero && !hero.lost && !still && !pageHidden && heroVisible && (heroDirty || lv !== lightTarget));
  }

  function stepTheme() {
    if (still) {
      lv = lightTarget;
      return;
    }
    lv += (lightTarget - lv) * 0.2;
    if (Math.abs(lightTarget - lv) < 0.004) lv = lightTarget;
  }

  function drawStaticAll() {
    lv = lightTarget;
    kNow = kTarget;
    subNow = subTarget;
    if (strip && !strip.lost) drawStripFrame(true);
    if (hero && !hero.lost) drawHeroFrame(true);
    heroDirty = false;
  }

  function tick(now) {
    rafId = null;
    if (!stripRunning() && !heroRunning()) return;
    if (lastTick && now - lastTick < FRAME_INTERVAL - 1) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    var dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : FRAME_INTERVAL / 1000;
    lastTick = now;
    stepTheme();
    if (stripRunning()) {
      animTime += dt;
      ptr.mx += (ptr.tx - ptr.mx) * 0.07;
      ptr.my += (ptr.ty - ptr.my) * 0.07;
      ptr.mz += (ptr.on - ptr.mz) * 0.05;
      kNow += (kTarget - kNow) * 0.18;
      if (Math.abs(kTarget - kNow) < 0.0015) kNow = kTarget;
      subNow += (subTarget - subNow) * 0.18;
      if (Math.abs(subTarget - subNow) < 0.0015) subNow = subTarget;
      drawStripFrame(false);
    }
    if (heroRunning()) {
      drawHeroFrame(false);
      if (lv === lightTarget) heroDirty = false;
    }
    if (stripRunning() || heroRunning()) rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (stripRunning() || heroRunning()) {
      if (rafId === null) {
        lastTick = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function onThemeChange() {
    lightTarget = themeIsLight() ? 1 : 0;
    if (still) {
      drawStaticAll();
    } else {
      heroDirty = true;
      ensureLoop();
    }
  }

  function onMotionChange() {
    still = !!mqReduce.matches;
    if (overlay) overlay.dataset.still = still ? 'true' : 'false';
    if (still) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      drawStaticAll();
    } else {
      heroDirty = true;
      ensureLoop();
    }
  }

  function onResize() {
    if (still) {
      drawStaticAll();
    } else {
      heroDirty = true;
      ensureLoop();
    }
  }

  function onVisibility() {
    pageHidden = !!document.hidden;
    if (pageHidden) {
      ensureLoop();
      return;
    }
    if (still) {
      drawStaticAll();
    } else {
      heroDirty = true;
      ensureLoop();
    }
  }

  function onPointerMove(event) {
    if (still || !overlay) return;
    var w = overlay.clientWidth || window.innerWidth || 1;
    var h = overlay.clientHeight || window.innerHeight || 1;
    ptr.tx = event.clientX / w;
    ptr.ty = 1 - event.clientY / h;
    ptr.on = 1;
  }

  function onPointerEnd(event) {
    if (!event || event.pointerType === 'touch' || event.type === 'pointerleave' || event.type === 'blur') ptr.on = 0;
  }

  function applySettings(data) {
    if (!data || typeof data !== 'object') return;
    var nextShine = settings.shine;
    var nextMode = settings.mode;
    var rawShine = data.glassShine;
    if (typeof rawShine === 'number' && isFinite(rawShine)) {
      nextShine = Math.max(0, Math.min(100, Math.round(rawShine)));
    }
    if (data.stripMode === 'subtle' || data.stripMode === 'vivid') nextMode = data.stripMode;
    settings.shine = nextShine;
    settings.mode = nextMode;
    kTarget = nextShine / 100;
    subTarget = nextMode === 'subtle' ? SUBTLE_SCALE : 1;
    if (overlay) {
      overlay.dataset.glassShine = String(nextShine);
      overlay.dataset.stripMode = nextMode;
    }
    if (still) {
      kNow = kTarget;
      subNow = subTarget;
      if (strip && !strip.lost) drawStripFrame(true);
    } else {
      ensureLoop();
    }
  }

  function loadSettings() {
    if (!overlay || typeof window.fetch !== 'function') return;
    try {
      window.fetch(SETTINGS_URL, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      }).then(function (response) {
        return response && response.ok ? response.json() : null;
      }).then(function (data) {
        if (data) applySettings(data);
      }).catch(function () { /* offline or suspended backend: keep defaults */ });
    } catch (error) { /* keep defaults */ }
  }

  function bind() {
    if (overlay) {
      overlay.dataset.glassShine = String(settings.shine);
      overlay.dataset.stripMode = settings.mode;
      overlay.dataset.still = still ? 'true' : 'false';
    }
    initHero();
    initStrip();
    if (!still) ensureLoop();
    loadSettings();
  }

  if (mqReduce.addEventListener) mqReduce.addEventListener('change', onMotionChange);
  else if (mqReduce.addListener) mqReduce.addListener(onMotionChange);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('site-theme-change', onThemeChange);
  try {
    new MutationObserver(onThemeChange).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (error) { /* MutationObserver unavailable: the event still covers toggles */ }

  if (overlay) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    window.addEventListener('blur', onPointerEnd);
    document.documentElement.addEventListener('pointerleave', onPointerEnd, { passive: true });
  }

  if ('IntersectionObserver' in window) {
    try {
      if (overlay) {
        new IntersectionObserver(function (entries) {
          var entry = entries[entries.length - 1];
          stripVisible = !!(entry && entry.isIntersecting);
          ensureLoop();
        }, { threshold: 0 }).observe(overlay);
      }
      if (heroCanvas) {
        new IntersectionObserver(function (entries) {
          var entry = entries[entries.length - 1];
          var wasVisible = heroVisible;
          heroVisible = !!(entry && entry.isIntersecting);
          if (heroVisible && !wasVisible) {
            heroDirty = true;
            if (still) drawHeroFrame(true);
            else ensureLoop();
          } else if (!heroVisible) {
            ensureLoop();
          }
        }, { threshold: 0.01 }).observe(heroCanvas);
      }
    } catch (error) { /* keep default visible state */ }
  }

  if (heroSection) heroSection.dataset.stripWord = 'v5';

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind, { once: true });
  } else {
    bind();
  }
})();
