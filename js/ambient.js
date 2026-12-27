/**
 * AMBIENT.JS - Kameran lähellä leijuvat pölypallot (bokeh) ja lasimaiset kuplat/pisarat
 *
 * Kerros on koko ruudun peittävä, klikkaukset läpäisevä ja näytön tärkeimpiä tietoja
 * peittämätön: pallot ovat himmeitä ja kuplat läpinäkyviä. Kuplat vääristävät alla olevaa
 * näkymää kevyesti (SVG-linssi Chromium-selaimissa, muualla pehmeä lasiefekti).
 * Math.random() käytetään vain visuaalisiin sijainteihin, ei hinta- tai säädataan.
 */

const AmbientFX = {
  layer: null,
  canvas: null,
  ctx: null,
  w: 0,
  h: 0,
  dpr: 1,
  theme: 'dark',
  orbs: [],
  bubbles: [],
  lens: false,         // SVG-linssivääristymä käytössä (Chromium)
  glass: true,         // backdrop-filter käytössä
  level: 0,            // suorituskykytaso: 0 = täysi, 1 = ei linssiä, 2 = ei lasia, 3 = vähemmän kohteita
  ema: 16,
  warmup: 0,
  slowTime: 0,
  reduceMotion: false,
  last: 0,

  PALETTES: {
    dark: {
      blend: 'lighter',
      orbs: [['125,211,252', 0.085], ['196,181,253', 0.075], ['110,231,183', 0.06], ['254,240,138', 0.045], ['251,207,232', 0.05]]
    },
    light: {
      blend: 'source-over',
      orbs: [['56,189,248', 0.07], ['129,140,248', 0.06], ['52,211,153', 0.05], ['245,158,11', 0.04]]
    }
  },

  rand(a, b) { return a + Math.random() * (b - a); },

  init() {
    this.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const ua = navigator.userAgent;
    // Chromium (Chrome/Edge/Android) tukee SVG-suodattimia backdrop-filterissä; Safari/Firefox eivät
    this.lens = /Chrome\/|Chromium\//.test(ua) && !/CriOS|FxiOS/.test(ua) &&
      !!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'blur(1px)'));
    this.glass = !!(window.CSS && CSS.supports && (CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)')));

    this.layer = document.createElement('div');
    this.layer.className = 'fx-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fx-canvas';
    this.layer.appendChild(this.canvas);
    document.body.appendChild(this.layer);
    this.ctx = this.canvas.getContext('2d');

    if (this.lens) this.injectLensFilter();

    this.setup();
    let timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { this.setup(); if (this.reduceMotion) this.frame(performance.now()); }, 200);
    });

    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
  },

  /** SVG-linssi: suurentaa kuplan sisällä olevaa näkymää hieman kuin vesipisara */
  injectLensFilter() {
    // Siirtymäkartta: R = vaakaramppi, G = pystyramppi (keskellä 0.5 = ei siirtymää)
    const map = "<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'>" +
      "<defs><linearGradient id='x' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#000'/><stop offset='1' stop-color='#f00'/></linearGradient>" +
      "<linearGradient id='y' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#000'/><stop offset='1' stop-color='#0f0'/></linearGradient></defs>" +
      "<rect width='256' height='256' fill='#000'/>" +
      "<rect width='256' height='256' fill='url(#x)'/>" +
      "<rect width='256' height='256' fill='url(#y)' style='mix-blend-mode:screen'/></svg>";
    const href = 'data:image/svg+xml;utf8,' + encodeURIComponent(map);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('style', 'position:absolute;pointer-events:none');
    svg.innerHTML =
      '<defs><filter id="fxLens" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox" ' +
      'primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">' +
      `<feImage href="${href}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/>` +
      '<feDisplacementMap in="SourceGraphic" in2="map" scale="-0.12" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter></defs>';
    this.layer.appendChild(svg);
  },

  setup() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.buildOrbs();
    this.buildBubbles();
  },

  /** Himmeät, pehmeät pölypallot: iso ja lähellä = hitaasti mutta nopeammin liikkuva, himmeämpi */
  buildOrbs() {
    const base = Math.min(this.w, this.h);
    const count = this.level >= 3 ? 4 : (this.w * this.h > 900000 ? 9 : 7);
    const pal = this.PALETTES[this.theme].orbs;
    this.orbs = Array.from({ length: count }, (_, i) => {
      const depth = this.rand(0.25, 1);                       // 1 = lähimpänä kameraa
      const r = base * (0.06 + depth * 0.2) * this.rand(0.8, 1.2);
      const [rgb, a] = pal[i % pal.length];
      const ang = this.rand(0, Math.PI * 2);
      const sp = (6 + depth * 20) * this.rand(0.7, 1.3);      // px/s
      return {
        x: this.rand(-r, this.w + r), y: this.rand(-r, this.h + r),
        r, rgb, a: a * (1.15 - depth * 0.45),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 2,
        ph: this.rand(0, Math.PI * 2), wob: this.rand(0.05, 0.14), sp: this.rand(0.05, 0.12),
        ring: this.rand(0.55, 1)
      };
    });
  },

  /** Lasimaiset kuplat/pisarat: nousevat hitaasti, huojuvat ja vääntyvät elävästi */
  buildBubbles() {
    this.bubbles.forEach(b => b.el.remove());
    const base = Math.min(this.w, this.h);
    const count = this.level >= 3 ? 2 : (this.w * this.h > 900000 ? 5 : 4);
    this.bubbles = Array.from({ length: count }, (_, i) => {
      const el = document.createElement('div');
      el.className = 'fx-bubble';
      const d = base * this.rand(0.11, 0.24);
      el.style.width = el.style.height = d + 'px';
      this.layer.appendChild(el);
      const b = {
        el, d,
        x: this.rand(0.05, 0.95) * this.w,
        life: this.rand(0, 1),                                  // 0..1 matka ruudun läpi
        dur: this.rand(70, 130),                                // s alareunasta yläreunaan
        sway: this.rand(20, 70), swayPh: this.rand(0, Math.PI * 2), swaySp: this.rand(0.12, 0.3),
        wobPh: this.rand(0, Math.PI * 2), wobSp: this.rand(0.6, 1.2), wob: this.rand(0.025, 0.06)
      };
      el.style.setProperty('--hue-delay', (-this.rand(0, 20)).toFixed(1) + 's');
      this.applyBubbleFilter(b);
      return b;
    });
  },

  applyBubbleFilter(b) {
    const f = !this.glass || this.level >= 2 ? 'none'
      : (this.lens && this.level < 1 ? 'url(#fxLens) blur(0.4px) saturate(1.2) brightness(1.05)'
        : 'blur(1.2px) saturate(1.25) brightness(1.06)');
    b.el.style.backdropFilter = f;
    b.el.style.webkitBackdropFilter = f;
  },

  /** Jos laite ei jaksa, kevennetään efektejä portaittain */
  guardPerformance(dtMs) {
    this.warmup += dtMs;
    this.ema += (dtMs - this.ema) * 0.05;
    if (this.warmup < 4000 || this.level >= 3) return;
    this.slowTime = this.ema > 34 ? this.slowTime + dtMs : 0;
    if (this.slowTime > 3000) {
      this.level++;
      this.slowTime = 0;
      this.warmup = 2000;
      console.info('AmbientFX: kevennetään efektejä, taso', this.level);
      if (this.level >= 3) { this.buildOrbs(); this.buildBubbles(); }
      else this.bubbles.forEach(b => this.applyBubbleFilter(b));
    }
  },

  drawOrbs(t, dt) {
    const ctx = this.ctx;
    const pal = this.PALETTES[this.theme];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = pal.blend;
    this.orbs.forEach(o => {
      o.x += (o.vx + Math.sin(t * 0.0003 + o.ph) * 5) * dt;
      o.y += (o.vy + Math.cos(t * 0.00025 + o.ph) * 4) * dt;
      const m = o.r * 1.2;
      if (o.x < -m) o.x = this.w + m; else if (o.x > this.w + m) o.x = -m;
      if (o.y < -m) o.y = this.h + m; else if (o.y > this.h + m) o.y = -m;

      const breath = 1 + Math.sin(t * 0.001 * (o.sp * 6) + o.ph) * o.wob;
      const r = o.r * breath;
      const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r);
      // Linssin sumentama levy: kevyt sisus, kirkkaampi reunarengas, pehmeä ulkoreuna
      g.addColorStop(0, `rgba(${o.rgb},${o.a * 0.45})`);
      g.addColorStop(0.7, `rgba(${o.rgb},${o.a * 0.7})`);
      g.addColorStop(0.9, `rgba(${o.rgb},${o.a * o.ring * 1.5})`);
      g.addColorStop(1, `rgba(${o.rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  },

  moveBubbles(t, dt) {
    this.bubbles.forEach(b => {
      b.life += dt / b.dur;
      if (b.life > 1) {
        b.life = 0;
        b.x = this.rand(0.05, 0.95) * this.w;
        b.swayPh = this.rand(0, Math.PI * 2);
      }
      // Alhaalta ylös; reunoilla häivytys, jotta ilmestyminen on pehmeää
      const y = this.h + b.d - b.life * (this.h + b.d * 2);
      const x = b.x + Math.sin(t * 0.001 * b.swaySp + b.swayPh) * b.sway;
      const fade = Math.min(1, b.life / 0.08, (1 - b.life) / 0.08);
      // Pisaramainen huojunta: vuorotteleva venyminen ja litistyminen
      const wob = Math.sin(t * 0.001 * b.wobSp + b.wobPh) * b.wob;
      b.el.style.opacity = Math.max(0, fade).toFixed(3);
      b.el.style.transform =
        `translate3d(${(x - b.d / 2).toFixed(1)}px, ${(y - b.d / 2).toFixed(1)}px, 0) scale(${(1 + wob).toFixed(3)}, ${(1 - wob).toFixed(3)})`;
    });
  },

  frame(now) {
    const dtMs = Math.min(now - this.last, 100);
    this.last = now;
    const dt = this.reduceMotion ? 0 : dtMs / 1000;

    const th = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    if (th !== this.theme) { this.theme = th; this.buildOrbs(); }

    this.drawOrbs(now, dt);
    this.moveBubbles(now, dt);
    if (!this.reduceMotion) this.guardPerformance(dtMs);

    if (!this.reduceMotion) requestAnimationFrame(t => this.frame(t));
  }
};
