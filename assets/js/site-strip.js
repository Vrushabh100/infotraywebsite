/* Infotray — v5 twisted-glass ribbon overlay + giant INFOTRAY hero word (v1.5.0).
   One raw WebGL twisted glass ribbon with the frozen v1.4.0 material (same
   colours, rainbow edges, glow, refraction, highlights, sparkles, thickness,
   opacity, INFOTRAY word, glassShine k mapping and subtle/vivid uSubtle
   mapping). Geometry, scroll morph and pointer bend follow the approved
   preview: wave on #home (approved hero centreline), ring on #download, tray
   on #features, shield on #security, infinity on #pricing, wave on #install
   (front) and .pv-specs, with rounded end caps on open shapes. Shapes use
   N=72 samples with 9 Laplacian smoothing passes (shield 2) and in-between
   morphs get extra non-wrapping smoothing so transitions stay smooth.
   The WebGL frame is rendered once on #site-strip (behind layer) and copied
   1:1 into #site-strip-front, clipped to the on-screen rects of #home and
   #install, so the ribbon is above text only there and behind everywhere else
   with no jump. Appearance comes from the public site-settings endpoint
   (glassShine 0..100 -> k, stripMode subtle ~0.45 / vivid 1.0); there are no
   public controls. Rendering uses adaptive quality (high 1.0, medium 0.75, low
   0.55 backing-store scale; 30 fps for high/medium, 24 fps for low) with a
   runtime auto-degrade, paused when hidden/offscreen, reduced motion renders
   a static frame, and WebGL failure or context loss falls back to CSS. */
(function () {
  'use strict';

  var overlay = document.getElementById('site-strip');
  var frontCanvas = document.getElementById('site-strip-front');
  var heroCanvas = document.getElementById('site-hero-word');
  var heroSection = heroCanvas ? heroCanvas.closest('.cy-hero') : null;
  if (!overlay && !heroCanvas) return;

  var SETTINGS_URL = 'https://infotrayserver-1.onrender.com/api/site-settings';
  var DEFAULT_SHINE = 70;
  var DEFAULT_MODE = 'vivid';
  var SUBTLE_SCALE = 0.45;
  var MAX_DPR = 1.5;
  var QUALITY_HIGH = 'high';
  var QUALITY_MEDIUM = 'medium';
  var QUALITY_LOW = 'low';
  var QUALITY_NEXT = { high: 'medium', medium: 'low', low: 'low' };
  var QUALITY_SCALES = { high: 1.0, medium: 0.75, low: 0.55 };
  var QUALITY_INTERVALS = { high: 1000 / 30, medium: 1000 / 30, low: 1000 / 24 };
  var PERF_SLOW_MS = 42;
  var PERF_SLOW_FRAMES = 25;

  function detectInitialQuality() {
    var nav = window.navigator || {};
    var low = false;
    try {
      if (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) low = true;
      if (nav.deviceMemory && nav.deviceMemory <= 4) low = true;
      if (nav.connection && nav.connection.saveData) low = true;
    } catch (error) { /* ignore */ }
    if (low) return QUALITY_LOW;
    if ((window.innerWidth || 0) <= 760) return QUALITY_MEDIUM;
    return QUALITY_HIGH;
  }

  var qualityLevel = detectInitialQuality();
  var qualityScale = Math.min(QUALITY_SCALES[qualityLevel], MAX_DPR);
  var FRAME_INTERVAL = QUALITY_INTERVALS[qualityLevel];
  var INTRO_MS = 1800;
  var STATIC_TIME = 1.2;

  var N = 72;
  var TAU = Math.PI * 2;
  var PTS_LEN = (N + 1) * 2;
  var NARROW_MAX = 980;
  var MORPH_EASE = 0.14;
  var MIX_PASSES = 5;
  var MIX_PASSES_CLOSED = 3;
  var OUT_MIX_PASSES = 4;
  /* Closed<->wave and closed<->closed morphs open the closed loop at a fixed
     seam while blending, so the loop unfolds instead of folding over itself.
     Gap and seam are driven by e = min(f, 1-f): zero at the 0.02/0.98 morph
     window edges (pure shapes untouched) and widest mid-morph. */
  var MORPH_CUT = { ring: 18, tray: 18, shield: 36, infinity: 18 };
  var MORPH_GAP = 0.5;
  var MORPH_RISE = 0.2;
  var MORPH_GAP_POW = 1.5;
  var MORPH_CUT_POW = 2;
  var MORPH_FADE = 0.06;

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

  var ptr = { tx: 0, ty: 0, on: 0, mx: 0, my: 0, mz: 0 };

  var STRIP_VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

  var STRIP_FS = [
    'precision highp float;',
    'uniform vec2 r;',
    'uniform float t,k,uSubtle;',
    'uniform float L,I;',
    'uniform float wv;',
    'uniform float waveBase;',
    'uniform vec2 pts[' + (N + 1) + '];',
    'uniform sampler2D tx;',
    'vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}',
    'vec3 back(vec2 uv){',
    ' float a=r.x/r.y;vec2 p=vec2((uv.x-.5)*a,uv.y-(a<1.?.66:.62));',
    ' vec3 o=vec3(.018,.018,.026);',
    ' vec2 g1=p-vec2(-.3*min(a,1.),.05);',
    ' vec2 g2=p-vec2(.4*min(a,1.6),-.02);',
    ' o+=vec3(.22,.08,.55)*exp(-dot(g1,g1)*9.)*.55;',
    ' o+=vec3(0.,.35,.55)*exp(-dot(g2,g2)*9.)*.5;',
    ' float wt=texture2D(tx,uv).r;',
    ' o+=wt*vec3(.34);',
    ' vec3 w=vec3(.965,.968,.98);',
    ' w=mix(w,vec3(.86,.81,1.),exp(-dot(g1,g1)*9.)*.45);',
    ' w=mix(w,vec3(.76,.92,1.),exp(-dot(g2,g2)*9.)*.5);',
    ' w=mix(w,vec3(.20,.20,.28),wt*.30);',
    ' return mix(o,w,L);',
    '}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;float a=r.x/r.y;',
    ' float x=(uv.x-.5)*a,y=uv.y;',
    ' vec2 p=vec2(x,y);',
    ' vec4 A=vec4(9.,0.,1.,0.),B=A;vec2 ta=vec2(1.,0.),tb=ta;',
    ' for(int i=0;i<' + N + ';i++){',
    '  vec2 q=pts[i],e=pts[i+1]-q,v=p-q;',
    '  float ht=clamp(dot(v,e)/max(dot(e,e),1e-6),0.,1.);',
    '  float dd=length(v-e*ht);',
    '  float uu=(float(i)+ht)/' + N + '.,side=e.x*v.y-e.y*v.x<0.?-1.:1.;',
    '  vec2 cc=q+e*ht;',
    '  if(i<' + (N / 2) + '){if(dd<A.x){A=vec4(dd,uu,side,cc.x);ta=e;}}else{if(dd<B.x){B=vec4(dd,uu,side,cc.x);tb=e;}}',
    ' }',
    ' float twW=x*3.4-t*.9;',
    ' float twA=mix(A.y*6.283185-t*.9,twW,wv);',
    ' float twB=mix(B.y*6.283185-t*.9,twW,wv);',
    ' float baseW=(a<1.?.088:.112);',
    ' float profA=sqrt((a<1.?.42:.16)+(a<1.?.58:.84)*cos(twA)*cos(twA));',
    ' float profB=sqrt((a<1.?.42:.16)+(a<1.?.58:.84)*cos(twB)*cos(twB));',
    ' float wA=baseW*profA,wB=baseW*profB;',
    ' float gap=abs(A.y-B.y);gap=min(gap,1.-gap);',
    ' bool useB=(B.x<wB&&A.x<wA&&gap>.12)?true:B.x/wB<A.x/wA;',
    ' vec4 S=useB?B:A;vec2 dir=normalize(useB?tb:ta),nor=vec2(-dir.y,dir.x);',
    ' float u=S.y,tw=useB?twB:twA;',
    ' float eI=smoothstep(0.,1.,I*2.-mix(u,uv.x,wv));',
    ' float w=max((useB?wB:wA)*eI,.0001);',
    ' float dGen=mix(S.z*S.x,(S.z*S.x)/max(abs(dir.x),.2),wv);',
    ' float cyW=waveBase+.13*sin(x*2.3+t)+.045*sin(x*5.1-t*1.4)+(a<1.?.04:.16)*x;',
    ' float d=mix(dGen,y-cyW,smoothstep(.985,1.,wv));',
    ' float n=d/w,an=abs(n);',
    ' float body=1.-smoothstep(1.0-.004/w,1.0+.004/w,an);',
    ' float out_=max(abs(d)-w,0.)+(1.-eI);',
    ' float cap=max(S.x-w,0.);',
    ' if(distance(pts[0],pts[' + N + '])>.012&&(u<.14||u>.86)){',
    '  vec2 end=u<.5?pts[0]:pts[' + N + '],od=normalize(u<.5?pts[0]-pts[1]:pts[' + N + ']-pts[' + (N - 1) + ']);',
    '  float al=dot(p-end,od),rc=w*.28;',
    '  if(al>-rc){',
    '   float ac=abs(dot(p-end,vec2(-od.y,od.x)));vec2 k2=vec2(al+rc,ac-w+rc);',
    '   float sd=length(max(k2,0.))+min(max(k2.x,k2.y),0.)-rc;',
    '   n=S.z*ac/w;an=max(ac/w,1.+sd/w);cap=max(sd,0.);',
    '   body=1.-smoothstep(1.0-.004/w,1.0+.004/w,an);',
    '   d=S.z*ac;out_=cap+(1.-eI);',
    '  }',
    ' }',
    ' float sub=uSubtle;',
    ' vec3 col=hue(x*.5+n*.22+tw*.12);',
    ' col=mix(vec3(dot(col,vec3(.299,.587,.114))),col,mix(.35,1.,sub));',
    ' float face=sin(tw);',
    ' float bend=n*an*an*w*1.5;',
    ' vec2 off=vec2(.035*sin(tw)*(1.-n*n),-bend);',
    ' float glow=(exp(-out_*30.)*.34+exp(-out_*7.)*.12)*k*sub;',
    ' float line=exp(-pow((d+w+.085)*22.,2.))*pow(max(0.,sin(x*11.+tw*2.)),3.)*.11*k*sub;',
    ' vec3 outerD=col*(glow+line)*(1.-body);',
    ' float outerAD=clamp((glow+line)*(1.-body),0.,1.);',
    ' vec3 bk=vec3(back(uv+off*1.18).r,back(uv+off).g,back(uv+off*.82).b);',
    ' vec3 g=bk*1.4+.03;',
    ' g+=col*(.04+.75*pow(an,4.))*(.4+k)*sub;',
    ' g+=mix(col,vec3(1.),.65)*exp(-pow((an-.95)*22.,2.))*(.6+.6*k)*sub;',
    ' g*=1.-.55*exp(-pow((an-.8)*11.,2.));',
    ' g+=vec3(exp(-pow((n-.48*face)*8.,2.))*.34+exp(-pow((n+.6*face)*26.,2.))*.22)*k*sub;',
    ' g+=col*exp(-pow((an-.66)*14.,2.))*.22*k*sub;',
    ' g+=hue(n*.9+x*1.3-t*.1)*pow(abs(face),6.)*.16*k*sub;',
    ' g=mix(g,1.-exp(-g*1.7),.65);',
    ' float sy=d+.05;',
    ' float halo1=exp(-pow(max(abs(sy)-w*.65,0.)*24.,2.))*.20*sub*(1.-body);',
    ' vec3 haloC=mix(vec3(.25,.22,.45),col,.45);',
    ' float halo2=exp(-out_*38.)*.28*k*sub*(1.-body);',
    ' vec3 outerL=haloC*halo1+col*halo2;',
    ' float outerAL=clamp(halo1+halo2,0.,1.);',
    ' vec3 q=bk;',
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
  /* Shape geometry, scroll morph and pointer bend (preview behaviour)       */
  /* ---------------------------------------------------------------------- */

  function poly(vertices, u) {
    var lengths = [];
    var total = 0;
    var i;
    for (i = 1; i < vertices.length; i += 1) {
      var len = Math.hypot(vertices[i][0] - vertices[i - 1][0], vertices[i][1] - vertices[i - 1][1]);
      lengths.push(len);
      total += len;
    }
    var d = u * total;
    i = 0;
    while (i < lengths.length - 1 && d > lengths[i]) {
      d -= lengths[i];
      i += 1;
    }
    var f = lengths[i] ? d / lengths[i] : 0;
    return [
      vertices[i][0] + (vertices[i + 1][0] - vertices[i][0]) * f,
      vertices[i][1] + (vertices[i + 1][1] - vertices[i][1]) * f
    ];
  }

  function cubicPoint(p0, c1, c2, p3, t) {
    var m = 1 - t;
    var a = m * m * m;
    var b = 3 * m * m * t;
    var c = 3 * m * t * t;
    var d = t * t * t;
    return [
      a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0],
      a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1]
    ];
  }

  function makePolyCache(vertices) {
    var cum = [0];
    var total = 0;
    for (var i = 1; i < vertices.length; i += 1) {
      total += Math.hypot(vertices[i][0] - vertices[i - 1][0], vertices[i][1] - vertices[i - 1][1]);
      cum.push(total);
    }
    return { v: vertices, cum: cum, total: total };
  }

  function polyCached(cache, u) {
    var d = Math.max(0, Math.min(1, u)) * cache.total;
    var cum = cache.cum;
    var lo = 0;
    var hi = cum.length - 1;
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    var a = cache.v[lo];
    var b = cache.v[Math.min(lo + 1, cache.v.length - 1)];
    var seg = cum[Math.min(lo + 1, cum.length - 1)] - cum[lo];
    var f = seg > 0 ? (d - cum[lo]) / seg : 0;
    return [
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f
    ];
  }

  /* Classic shield: right half from top centre (0,1.02) over a gently arched
     top to the shoulder (0.86,0.70), near-vertical upper side to (0.80,-0.12)
     and a smooth taper to the bottom point (0,-1.06); left half is mirrored
     exactly, so the outline is closed and symmetric about x=0. Each cubic is
     sampled densely once at load and resampled uniformly by arc length. */
  function buildShieldOutline() {
    var half = [
      [[0, 1.02], [0.36, 1.02], [0.86, 0.94], [0.86, 0.70]],
      [[0.86, 0.70], [0.86, 0.38], [0.86, 0.08], [0.80, -0.12]],
      [[0.80, -0.12], [0.74, -0.32], [0.44, -0.86], [0, -1.06]]
    ];
    var steps = 24;
    var pts = [];
    var s;
    var i;
    for (s = 0; s < half.length; s += 1) {
      var seg = half[s];
      for (i = 0; i < steps; i += 1) pts.push(cubicPoint(seg[0], seg[1], seg[2], seg[3], i / steps));
    }
    pts.push([0, -1.06]);
    var n = pts.length;
    for (i = n - 2; i >= 0; i -= 1) pts.push([-pts[i][0], pts[i][1]]);
    return pts;
  }

  var SHIELD_POLY = makePolyCache(buildShieldOutline());

  var SHAPES = {
    ring: function (u, time) {
      var a = u * TAU;
      return [Math.cos(a), Math.sin(a) * (1 + 0.04 * Math.sin(time * 2))];
    },
    tray: function (u) {
      var a = u * TAU;
      var x = Math.cos(a);
      var y = Math.sin(a);
      return [Math.sign(x) * Math.pow(Math.abs(x), 0.4), 0.72 * Math.sign(y) * Math.pow(Math.abs(y), 0.4)];
    },
    shield: function (u) {
      return polyCached(SHIELD_POLY, u);
    },
    infinity: function (u) {
      var a = u * TAU;
      var k = 1 + Math.pow(Math.sin(a), 2);
      return [1.2 * Math.cos(a) / k, 2.3 * Math.sin(a) * Math.cos(a) / k];
    }
  };

  var PLAN = [
    { sel: '#home', shape: 'wave' },
    { sel: '#download', shape: 'ring', side: 1 },
    { sel: '#features', shape: 'tray', side: 0 },
    { sel: '#security', shape: 'shield', side: 1 },
    { sel: '#pricing', shape: 'infinity', side: 0 },
    { sel: '#install', shape: 'wave', y: 0.76 },
    { sel: '.pv-specs', shape: 'wave', y: 0.76 }
  ];

  var secs = [];
  var shieldSpace = null;
  var shieldDocTop = 0;
  var shieldHeight = 0;
  var rawBuf = new Float32Array(N * 2);
  var nxtBuf = new Float32Array(N * 2);
  var targetABuf = new Float32Array(PTS_LEN);
  var targetBBuf = new Float32Array(PTS_LEN);
  var mixedBuf = new Float32Array(PTS_LEN);
  var mixTmpBuf = new Float32Array(PTS_LEN);
  var mixSmBuf = new Float32Array(PTS_LEN);
  var morphPt = [0, 0];

  function findSections() {
    secs = [];
    shieldSpace = document.querySelector('.pv-security__shield-space');
    for (var i = 0; i < PLAN.length; i += 1) {
      var el = document.querySelector(PLAN[i].sel);
      if (el) {
        secs.push({
          el: el,
          sel: PLAN[i].sel,
          shape: PLAN[i].shape,
          side: PLAN[i].side || 0,
          y: PLAN[i].y,
          docTop: 0,
          docLeft: 0,
          docRight: 0,
          height: 0
        });
      }
    }
    measureSections();
  }

  function measureSections() {
    var sx = window.scrollX || window.pageXOffset || 0;
    var sy = window.scrollY || window.pageYOffset || 0;
    for (var i = 0; i < secs.length; i += 1) {
      var rect = secs[i].el.getBoundingClientRect();
      secs[i].docTop = rect.top + sy;
      secs[i].docLeft = rect.left + sx;
      secs[i].docRight = rect.right + sx;
      secs[i].height = rect.height;
    }
    if (shieldSpace) {
      var srect = shieldSpace.getBoundingClientRect();
      shieldDocTop = srect.top + sy;
      shieldHeight = srect.height;
    } else {
      shieldHeight = 0;
    }
  }

  function target(s, time, a, out) {
    var narrow = (window.innerWidth || 0) <= NARROW_MAX;
    var pts = out;
    var i;
    if (s.shape === 'wave') {
      var half = a * 0.5 + 0.16;
      var base = s.y != null ? s.y : (a < 1 ? 0.66 : 0.62);
      var tilt = a < 1 ? 0.04 : 0.16;
      for (i = 0; i <= N; i += 1) {
        var x = ((i / N) * 2 - 1) * half;
        pts[i * 2] = x;
        pts[i * 2 + 1] = base + 0.13 * Math.sin(x * 2.3 + time) + 0.045 * Math.sin(x * 5.1 - time * 1.4) + tilt * x;
      }
      return { pts: pts, wv: 1, waveBase: base };
    }
    var cx = narrow ? 0 : s.side * a * 0.32;
    var cy = 0.5;
    if (s.shape === 'shield' && narrow && shieldSpace && shieldHeight > 0) {
      var scrollY = window.scrollY || window.pageYOffset || 0;
      cy = 1 - ((shieldDocTop - scrollY) + shieldHeight / 2) / Math.max(1, window.innerHeight || 1);
    }
    var sc = Math.min(0.29, (narrow ? 0.4 : 0.16) * a);
    var shapeFn = SHAPES[s.shape];
    var p;
    for (i = 0; i < N; i += 1) {
      p = shapeFn(i / N, time);
      rawBuf[i * 2] = p[0];
      rawBuf[i * 2 + 1] = p[1];
    }
    var passes = s.shape === 'shield' ? 2 : 9;
    var src = rawBuf;
    var dst = nxtBuf;
    for (var pass = 0; pass < passes; pass += 1) {
      for (i = 0; i < N; i += 1) {
        var im = (i + N - 1) % N;
        var ip = (i + 1) % N;
        dst[i * 2] = (src[im * 2] + 2 * src[i * 2] + src[ip * 2]) / 4;
        dst[i * 2 + 1] = (src[im * 2 + 1] + 2 * src[i * 2 + 1] + src[ip * 2 + 1]) / 4;
      }
      var swap = src;
      src = dst;
      dst = swap;
    }
    for (i = 0; i <= N; i += 1) {
      var idx = (i % N) * 2;
      pts[i * 2] = cx + src[idx] * sc;
      pts[i * 2 + 1] = cy + src[idx + 1] * sc;
    }
    return { pts: pts, wv: 0, waveBase: s.y != null ? s.y : (a < 1 ? 0.66 : 0.62) };
  }

  /* Extra Laplacian passes only for in-between morph polylines. Open blends
     hold their endpoints so end caps and pure shapes stay untouched. */
  function smoothMixed(pts, passes, wrap) {
    var src = pts;
    var dst = mixTmpBuf;
    var count = wrap ? N : N + 1;
    for (var pass = 0; pass < passes; pass += 1) {
      for (var i = 0; i < count; i += 1) {
        if (!wrap && (i === 0 || i === N)) {
          dst[i * 2] = src[i * 2];
          dst[i * 2 + 1] = src[i * 2 + 1];
          continue;
        }
        var im = wrap ? (i + N - 1) % N : i - 1;
        var ip = wrap ? (i + 1) % N : i + 1;
        dst[i * 2] = (src[im * 2] + 2 * src[i * 2] + src[ip * 2]) / 4;
        dst[i * 2 + 1] = (src[im * 2 + 1] + 2 * src[i * 2 + 1] + src[ip * 2 + 1]) / 4;
      }
      if (wrap) {
        dst[N * 2] = dst[0];
        dst[N * 2 + 1] = dst[1];
      }
      var swap = src;
      src = dst;
      dst = swap;
    }
    if (src !== pts) pts.set(src);
  }

  function morphDrive(e) {
    var x = (e - 0.02) / MORPH_RISE;
    return x <= 0 ? 0 : (x >= 1 ? 1 : x);
  }

  function morphFade(e) {
    var x = (e - 0.02) / MORPH_FADE;
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return x * x * (3 - 2 * x);
  }

  /* Sample a closed loop at continuous phase u (0..1). Result in morphPt. */
  function sampleLoop(src, u) {
    u -= Math.floor(u);
    var x = u * N;
    var i0 = Math.floor(x);
    var fr = x - i0;
    var i1 = (i0 + 1) % N;
    morphPt[0] = src[i0 * 2] + (src[i1 * 2] - src[i0 * 2]) * fr;
    morphPt[1] = src[i0 * 2 + 1] + (src[i1 * 2 + 1] - src[i0 * 2 + 1]) * fr;
  }

  function smoothFaded(pts, passes, w) {
    if (passes <= 0 || w <= 0.0001) return;
    if (w >= 1) {
      smoothMixed(pts, passes, false);
      return;
    }
    mixSmBuf.set(pts);
    smoothMixed(mixSmBuf, passes, false);
    for (var k = 0; k < PTS_LEN; k += 1) pts[k] += (mixSmBuf[k] - pts[k]) * w;
  }

  /* In-between polyline. Closed sides are sampled along an arc that opens
     around the seam by gap g as drive grows; the wave side keeps its own
     x-ordered samples. Returns wave weight in wv. */
  function morphPoly(pts, A, B, f, aShape, bShape, drive, wv) {
    var k;
    var i;
    var g;
    var s;
    var t;
    var ax;
    var ay;
    if (drive <= 0) {
      for (k = 0; k < PTS_LEN; k += 1) pts[k] = A.pts[k] + (B.pts[k] - A.pts[k]) * f;
      return;
    }
    g = Math.min(0.5, MORPH_GAP * Math.pow(drive, MORPH_GAP_POW));
    if (A.wv === 0 && B.wv === 0) {
      var sA = (MORPH_CUT[aShape] || 0) * Math.pow(drive, MORPH_CUT_POW) / N;
      var sB = (MORPH_CUT[bShape] || 0) * Math.pow(drive, MORPH_CUT_POW) / N;
      for (i = 0; i <= N; i += 1) {
        t = i / N;
        sampleLoop(A.pts, sA + g + (1 - 2 * g) * t);
        ax = morphPt[0];
        ay = morphPt[1];
        sampleLoop(B.pts, sB + g + (1 - 2 * g) * t);
        pts[i * 2] = ax * (1 - f) + morphPt[0] * f;
        pts[i * 2 + 1] = ay * (1 - f) + morphPt[1] * f;
      }
      return;
    }
    var wc = 1 - wv;
    var W = A.wv === 1 ? A.pts : B.pts;
    var C = A.wv === 1 ? B.pts : A.pts;
    var cShape = A.wv === 1 ? bShape : aShape;
    s = (MORPH_CUT[cShape] || 0) * Math.pow(drive, MORPH_CUT_POW) / N;
    for (i = 0; i <= N; i += 1) {
      sampleLoop(C, s + g + (1 - 2 * g) * (i / N));
      pts[i * 2] = W[i * 2] * wv + morphPt[0] * wc;
      pts[i * 2 + 1] = W[i * 2 + 1] * wv + morphPt[1] * wc;
    }
  }

  function mixedTarget(time, a) {
    if (!secs.length) return target({ shape: 'wave' }, time, a, mixedBuf);
    var vh = Math.max(1, window.innerHeight || 1);
    var mid = vh / 2;
    var band = vh * 0.32;
    var scrollY = window.scrollY || window.pageYOffset || 0;
    var i = 0;
    var f = 0;
    for (var j = 1; j < secs.length; j += 1) {
      var top = secs[j].docTop - scrollY;
      var x = (mid - top + band) / (2 * band);
      if (x <= 0) break;
      i = j - 1;
      f = Math.min(1, x);
      if (x < 1) break;
      i = j;
      f = 0;
    }
    f = f * f * (3 - 2 * f);
    var A = target(secs[i], time, a, targetABuf);
    var B = target(secs[Math.min(i + 1, secs.length - 1)], time, a, targetBBuf);
    var pts = mixedBuf;
    for (var k = 0; k < PTS_LEN; k += 1) pts[k] = A.pts[k] + (B.pts[k] - A.pts[k]) * f;
    if (f > 0.02 && f < 0.98) {
      if (A.wv === 0 && B.wv === 0) smoothMixed(pts, MIX_PASSES_CLOSED, true);
      else if (A.wv !== B.wv) smoothMixed(pts, MIX_PASSES, false);
    }
    return { pts: pts, wv: A.wv + (B.wv - A.wv) * f, waveBase: A.waveBase + (B.waveBase - A.waveBase) * f };
  }

  var curGeo = null;
  var outPts = new Float32Array(PTS_LEN);
  var outWv = 0;
  var outWb = 0.62;

  function buildGeometry(time, ease, mx, my, bend) {
    var a = overlay.width / Math.max(1, overlay.height);
    var g = mixedTarget(time, a);
    var waveTarget = g.wv >= 0.9995;
    var arrived = !curGeo || curGeo.wv >= 0.9995;
    if (!curGeo || ease >= 1 || (waveTarget && arrived)) {
      if (!curGeo) curGeo = { pts: new Float32Array(g.pts), wv: g.wv, wb: g.waveBase };
      else {
        curGeo.pts.set(g.pts);
        curGeo.wv = g.wv;
        curGeo.wb = g.waveBase;
      }
    } else {
      var step = waveTarget ? Math.max(ease, 0.5) : ease;
      for (var j = 0; j < PTS_LEN; j += 1) curGeo.pts[j] += (g.pts[j] - curGeo.pts[j]) * step;
      curGeo.wv += (g.wv - curGeo.wv) * step;
      curGeo.wb += (g.waveBase - curGeo.wb) * step;
    }
    outPts.set(curGeo.pts);
    outWv = curGeo.wv;
    outWb = curGeo.wb;
    if (bend) {
      for (var i = 0; i <= N; i += 1) {
        var px = outPts[i * 2];
        var py = outPts[i * 2 + 1];
        var fall = Math.exp(-Math.pow((px - mx) * 5, 2) - Math.pow((py - my) * 5, 2));
        outPts[i * 2 + 1] += (my - py) * 0.22 * bend * fall;
      }
    }
    if (outWv > 0.02 && outWv < 0.98) smoothMixed(outPts, OUT_MIX_PASSES, false);
    return true;
  }

  /* ---------------------------------------------------------------------- */
  /* Front layer: copy the identical WebGL frame, clipped to #home/#install  */
  /* ---------------------------------------------------------------------- */

  var frontCtx = null;
  try {
    frontCtx = frontCanvas ? frontCanvas.getContext('2d') : null;
  } catch (error) { frontCtx = null; }
  var clipCache = '';
  var frontDrawn = false;

  function frontBands(vw, vh) {
    var list = [];
    if (!secs.length) return list;
    var scrollX = window.scrollX || window.pageXOffset || 0;
    var scrollY = window.scrollY || window.pageYOffset || 0;
    for (var i = 0; i < secs.length; i += 1) {
      if (secs[i].sel !== '#home' && secs[i].sel !== '#install') continue;
      var topRaw = secs[i].docTop - scrollY;
      var left = Math.max(0, secs[i].docLeft - scrollX);
      var right = Math.min(vw, secs[i].docRight - scrollX);
      var top = Math.max(0, topRaw);
      var bottom = Math.min(vh, topRaw + secs[i].height);
      if (right > left && bottom > top) list.push({ left: left, right: right, top: top, bottom: bottom });
    }
    list.sort(function (a, b) { return a.top - b.top; });
    return list;
  }

  function clearFrontCanvas() {
    frontDrawn = false;
    if (!frontCtx || !frontCanvas) return;
    if (frontCanvas.width > 0 && frontCanvas.height > 0) {
      frontCtx.clearRect(0, 0, frontCanvas.width, frontCanvas.height);
    }
  }

  function copyFront() {
    if (!frontCtx || !frontCanvas || !overlay) return;
    var resized = false;
    if (frontCanvas.width !== overlay.width || frontCanvas.height !== overlay.height) {
      frontCanvas.width = overlay.width;
      frontCanvas.height = overlay.height;
      resized = true;
    }
    var cw = (strip && strip.cssW) || overlay.clientWidth || window.innerWidth || 1;
    var ch = (strip && strip.cssH) || overlay.clientHeight || window.innerHeight || 1;
    var sx = overlay.width / cw;
    var sy = overlay.height / ch;
    var bands = frontBands(cw, ch);
    if (!bands.length) {
      if (!resized && frontDrawn) frontCtx.clearRect(0, 0, frontCanvas.width, frontCanvas.height);
      frontDrawn = false;
      return;
    }
    frontCtx.clearRect(0, 0, frontCanvas.width, frontCanvas.height);
    frontDrawn = true;
    var gl = strip && !strip.lost ? strip.gl : null;
    if (gl) {
      gl.enable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
    }
    for (var i = 0; i < bands.length; i += 1) {
      var x0 = Math.max(0, Math.floor(bands[i].left * sx));
      var y0 = Math.max(0, Math.floor(bands[i].top * sy));
      var x1 = Math.min(overlay.width, Math.ceil(bands[i].right * sx));
      var y1 = Math.min(overlay.height, Math.ceil(bands[i].bottom * sy));
      if (x1 > x0 && y1 > y0) {
        frontCtx.drawImage(overlay, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
        if (gl) {
          gl.scissor(x0, overlay.height - y1, x1 - x0, y1 - y0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
      }
    }
    if (gl) gl.disable(gl.SCISSOR_TEST);
  }

  function polygonForBands(list, vw) {
    if (!list.length) return '';
    var pts = [];
    for (var i = 0; i < list.length; i += 1) {
      if (i === 0) pts.push('0px ' + list[i].top + 'px');
      pts.push(vw + 'px ' + list[i].top + 'px', vw + 'px ' + list[i].bottom + 'px', '0px ' + list[i].bottom + 'px');
      if (i < list.length - 1) pts.push('0px ' + list[i + 1].top + 'px');
    }
    return 'polygon(' + pts.join(',') + ')';
  }

  function complementBands(list, vh) {
    var out = [];
    var cursor = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].top > cursor) out.push({ top: cursor, bottom: list[i].top });
      cursor = Math.max(cursor, list[i].bottom);
    }
    if (cursor < vh) out.push({ top: cursor, bottom: vh });
    return out;
  }

  function updateFallbackClip() {
    if (!frontCanvas) return;
    if (!frontCanvas.classList.contains('site-strip-overlay--fallback')) return;
    var vw = Math.max(1, window.innerWidth || 1);
    var vh = Math.max(1, window.innerHeight || 1);
    var bands = frontBands(vw, vh);
    var frontVal = polygonForBands(bands, vw) || 'inset(100%)';
    var behindVal = polygonForBands(complementBands(bands, vh), vw) || 'inset(100%)';
    var pair = frontVal + '|' + behindVal;
    if (pair === clipCache) return;
    clipCache = pair;
    frontCanvas.style.clipPath = frontVal;
    if (overlay) overlay.style.clipPath = behindVal;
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
  var sizeDirty = true;
  var perfAvgMs = 0;
  var perfSlowFrames = 0;

  function markStripFallback() {
    if (overlay) {
      overlay.classList.add('site-strip-overlay--fallback');
      overlay.dataset.render = 'fallback';
      overlay.dataset.ready = 'false';
    }
    if (frontCanvas) {
      frontCanvas.classList.add('site-strip-overlay--fallback');
      frontCanvas.dataset.render = 'fallback';
    }
    clearFrontCanvas();
    clipCache = '';
    updateFallbackClip();
  }

  function stripFallback() {
    if (strip) {
      try { strip.gl.deleteProgram && strip.gl.deleteProgram(strip.pr); } catch (error) { /* ignore */ }
      strip = null;
    }
    if (!overlay) return;
    markStripFallback();
    ensureLoop();
  }

  function isSoftwareRenderer(gl) {
    try {
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (!ext) return false;
      var renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(renderer);
    } catch (error) {
      return false;
    }
  }

  function applyQuality(level) {
    if (!QUALITY_SCALES[level] || level === qualityLevel) return false;
    qualityLevel = level;
    qualityScale = Math.min(QUALITY_SCALES[level], MAX_DPR);
    FRAME_INTERVAL = QUALITY_INTERVALS[level];
    sizeDirty = true;
    perfAvgMs = 0;
    perfSlowFrames = 0;
    if (overlay) overlay.dataset.quality = level;
    if (secs.length) measureSections();
    if (!still) heroDirty = true;
    return true;
  }

  function getStripUniforms(gl, program) {
    return {
      r: gl.getUniformLocation(program, 'r'),
      t: gl.getUniformLocation(program, 't'),
      k: gl.getUniformLocation(program, 'k'),
      uSubtle: gl.getUniformLocation(program, 'uSubtle'),
      L: gl.getUniformLocation(program, 'L'),
      I: gl.getUniformLocation(program, 'I'),
      wv: gl.getUniformLocation(program, 'wv'),
      waveBase: gl.getUniformLocation(program, 'waveBase'),
      pts: gl.getUniformLocation(program, 'pts[0]'),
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
      dpr: 0,
      lost: false
    };
    return unit;
  }

  function resizeStrip() {
    if (!strip || strip.lost) return;
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, qualityScale);
    if (!sizeDirty && strip.dpr === dpr && strip.cssW > 0 && strip.cssH > 0) return;
    sizeDirty = false;
    var cw = Math.max(1, overlay.clientWidth || window.innerWidth || 1);
    var ch = Math.max(1, overlay.clientHeight || window.innerHeight || 1);
    var w = Math.max(1, Math.round(cw * dpr));
    var h = Math.max(1, Math.round(ch * dpr));
    if (overlay.width !== w || overlay.height !== h || strip.cssW !== cw || strip.cssH !== ch || strip.dpr !== dpr) {
      overlay.width = w;
      overlay.height = h;
      strip.cssW = cw;
      strip.cssH = ch;
      strip.dpr = dpr;
      strip.gl.viewport(0, 0, w, h);
      paintWord(strip.tex, w, h);
    }
  }

  function drawStripFrame(staticMode, dt) {
    if (!strip || strip.lost) return;
    resizeStrip();
    var gl = strip.gl;
    var U = strip.U;
    var time = staticMode ? STATIC_TIME : 1.2 + animTime * 0.35;
    var ease = staticMode ? 1 : (1 - Math.pow(1 - MORPH_EASE, Math.min(dt || FRAME_INTERVAL / 1000, 0.1) * 60));
    buildGeometry(time, ease, ptr.mx, ptr.my, staticMode ? 0 : ptr.mz);
    gl.useProgram(strip.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, strip.buf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, strip.tex.tex);
    gl.uniform2f(U.r, overlay.width, overlay.height);
    gl.uniform1f(U.t, time);
    gl.uniform1f(U.k, staticMode ? kTarget : kNow);
    gl.uniform1f(U.uSubtle, staticMode ? subTarget : subNow);
    gl.uniform1f(U.L, staticMode ? lightTarget : lv);
    gl.uniform1f(U.I, staticMode ? 1 : Math.min(1, (animTime * 1000) / INTRO_MS));
    gl.uniform2fv(U.pts, outPts);
    gl.uniform1f(U.wv, outWv);
    gl.uniform1f(U.waveBase, outWb);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (overlay.dataset.ready !== 'true') overlay.dataset.ready = 'true';
    copyFront();
  }

  function onStripLost(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (strip) strip.lost = true;
    markStripFallback();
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
    sizeDirty = true;
    if (overlay) {
      overlay.classList.remove('site-strip-overlay--fallback');
      overlay.style.clipPath = '';
    }
    if (frontCanvas) {
      frontCanvas.classList.remove('site-strip-overlay--fallback');
      frontCanvas.style.clipPath = '';
    }
    clipCache = '';
    if (overlay) overlay.dataset.render = 'webgl';
    if (frontCanvas) frontCanvas.dataset.render = 'webgl';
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
    if (isSoftwareRenderer(gl)) applyQuality(QUALITY_LOW);
    var built = buildStrip(gl);
    if (!built) {
      stripFallback();
      return;
    }
    strip = built;
    sizeDirty = true;
    overlay.classList.remove('site-strip-overlay--fallback');
    overlay.style.clipPath = '';
    if (frontCanvas) {
      frontCanvas.classList.remove('site-strip-overlay--fallback');
      frontCanvas.style.clipPath = '';
    }
    clipCache = '';
    overlay.dataset.render = 'webgl';
    if (frontCanvas) frontCanvas.dataset.render = 'webgl';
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
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, qualityScale);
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
    if (heroCanvas.dataset.ready !== 'true') heroCanvas.dataset.ready = 'true';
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
    if (isSoftwareRenderer(gl)) applyQuality(QUALITY_LOW);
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
  /* Shared 30 fps loop, visibility, theme, resize, scroll                   */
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
    else if (frontCanvas && frontCanvas.classList.contains('site-strip-overlay--fallback')) updateFallbackClip();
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
    var actualMs = lastTick ? now - lastTick : 0;
    var dt = lastTick ? Math.min(0.1, actualMs / 1000) : FRAME_INTERVAL / 1000;
    lastTick = now;
    stepTheme();
    if (stripRunning()) {
      if (actualMs > 0 && actualMs < 250) {
        perfAvgMs = perfAvgMs ? perfAvgMs + (actualMs - perfAvgMs) * 0.1 : actualMs;
        if (perfAvgMs > PERF_SLOW_MS) perfSlowFrames += 1;
        else perfSlowFrames = 0;
        if (perfSlowFrames >= PERF_SLOW_FRAMES && qualityLevel !== QUALITY_LOW) {
          applyQuality(QUALITY_NEXT[qualityLevel]);
        }
      }
      animTime += dt;
      ptr.mx += (ptr.tx - ptr.mx) * 0.07;
      ptr.my += (ptr.ty - ptr.my) * 0.07;
      ptr.mz += (ptr.on - ptr.mz) * 0.05;
      kNow += (kTarget - kNow) * 0.18;
      if (Math.abs(kTarget - kNow) < 0.0015) kNow = kTarget;
      subNow += (subTarget - subNow) * 0.18;
      if (Math.abs(subTarget - subNow) < 0.0015) subNow = subTarget;
      drawStripFrame(false, dt);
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
    sizeDirty = true;
    measureSections();
    if (frontCanvas && frontCanvas.classList.contains('site-strip-overlay--fallback')) updateFallbackClip();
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
    sizeDirty = true;
    measureSections();
    if (still) {
      drawStaticAll();
    } else {
      heroDirty = true;
      ensureLoop();
    }
  }

  var staticRedrawQueued = false;
  var measureQueued = false;
  var sectionRO = null;

  function observeSections() {
    if (sectionRO || !('ResizeObserver' in window) || !secs.length) return;
    try {
      sectionRO = new window.ResizeObserver(function () { measureSections(); });
      for (var i = 0; i < secs.length; i += 1) sectionRO.observe(secs[i].el);
      if (shieldSpace) sectionRO.observe(shieldSpace);
    } catch (error) { sectionRO = null; }
  }

  function onScroll() {
    if (still) staticRedrawQueued = true;
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(function () {
      measureQueued = false;
      measureSections();
      if (!strip || strip.lost) updateFallbackClip();
      if (still && staticRedrawQueued) {
        staticRedrawQueued = false;
        drawStaticAll();
      }
    });
  }

  function onPointerMove(event) {
    if (still || !overlay) return;
    var cw = (strip && strip.cssW) || overlay.clientWidth || window.innerWidth || 1;
    var ch = (strip && strip.cssH) || overlay.clientHeight || window.innerHeight || 1;
    ptr.tx = (event.clientX - cw / 2) / ch;
    ptr.ty = 1 - event.clientY / ch;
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
    findSections();
    observeSections();
    if (overlay) {
      overlay.dataset.glassShine = String(settings.shine);
      overlay.dataset.stripMode = settings.mode;
      overlay.dataset.still = still ? 'true' : 'false';
      overlay.dataset.quality = qualityLevel;
    }
    initHero();
    initStrip();
    if (!still) ensureLoop();
    else if (!strip && frontCanvas) updateFallbackClip();
    loadSettings();
  }

  if (mqReduce.addEventListener) mqReduce.addEventListener('change', onMotionChange);
  else if (mqReduce.addListener) mqReduce.addListener(onMotionChange);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('load', function () {
    measureSections();
    if (frontCanvas && frontCanvas.classList.contains('site-strip-overlay--fallback')) updateFallbackClip();
    if (still) drawStaticAll();
  });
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
