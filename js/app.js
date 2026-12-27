/**
 * APP.JS - Pääsovellus, tilanhallinta ja taustagrafiikka
 */

const App = {
  state: {
    prices: [],
    weather: null,
    currentPrice: null,
    cheapLimit: 8.0,
    expensiveLimit: 15.0,
    weatherLoc: 'helsinki',
    activeView: 'sunburst' // 'sunburst' | 'dashboard'
  },

  async init() {
    this.loadSettings();
    this.bindEvents();
    this.initBackgroundAnimation();
    if (typeof AmbientFX !== 'undefined') AmbientFX.init();

    SunburstRenderer.init(document.getElementById('sunburstSvg'));

    // Ensimmäinen lataus
    await this.refreshData();

    // Automaattiset päivitykset: Sähköt 5 min, kello/UI 10 sek
    setInterval(() => this.refreshData(), 5 * 60 * 1000);
    setInterval(() => this.updateClockAndUI(), 10 * 1000);
  },

  loadSettings() {
    const savedCheap = localStorage.getItem('cheapLimit');
    const savedExpensive = localStorage.getItem('expensiveLimit');
    const savedLoc = localStorage.getItem('weatherLoc');

    if (savedCheap) this.state.cheapLimit = parseFloat(savedCheap);
    if (savedExpensive) this.state.expensiveLimit = parseFloat(savedExpensive);
    if (savedLoc) this.state.weatherLoc = savedLoc;

    document.getElementById('inputCheapLimit').value = this.state.cheapLimit;
    document.getElementById('inputExpensiveLimit').value = this.state.expensiveLimit;
    document.getElementById('inputWeatherLoc').value = this.state.weatherLoc;
    document.getElementById('legendCheapLimit').textContent = this.state.cheapLimit.toFixed(1);
    document.getElementById('legendExpensiveLimit').textContent = this.state.expensiveLimit.toFixed(1);
  },

  bindEvents() {
    // Näkymän vaihto
    document.getElementById('viewToggleBtn').addEventListener('click', () => {
      this.toggleView();
    });

    // Kokoruutunäkymä (kellotaulu)
    document.getElementById('fullscreenBtn').addEventListener('click', () => this.enterImmersive());
    document.getElementById('exitFullscreenBtn').addEventListener('click', () => this.exitImmersive());
    document.addEventListener('fullscreenchange', () => this.onFullscreenChange());
    document.addEventListener('webkitfullscreenchange', () => this.onFullscreenChange());
    window.addEventListener('resize', () => this.updateImmersiveScale());
    window.addEventListener('orientationchange', () => setTimeout(() => this.updateImmersiveScale(), 200));
    ['pointermove', 'pointerdown', 'touchstart'].forEach(ev =>
      document.addEventListener(ev, () => this.pokeExitButton(), { passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && document.body.classList.contains('immersive')) this.requestWakeLock();
    });

    // Teeman vaihto
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const html = document.documentElement;
      const current = html.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', next);
    });

    // Asetusikkuna
    const modal = document.getElementById('settingsModal');
    document.getElementById('settingsBtn').addEventListener('click', () => modal.classList.add('active'));
    document.getElementById('closeSettingsBtn').addEventListener('click', () => modal.classList.remove('active'));

    document.getElementById('saveSettingsBtn').addEventListener('click', () => {
      this.state.cheapLimit = parseFloat(document.getElementById('inputCheapLimit').value) || 8.0;
      this.state.expensiveLimit = parseFloat(document.getElementById('inputExpensiveLimit').value) || 15.0;
      this.state.weatherLoc = document.getElementById('inputWeatherLoc').value;

      localStorage.setItem('cheapLimit', this.state.cheapLimit);
      localStorage.setItem('expensiveLimit', this.state.expensiveLimit);
      localStorage.setItem('weatherLoc', this.state.weatherLoc);

      modal.classList.remove('active');
      this.refreshData();
    });
  },

  /**
   * Kokoruutunäkymä: vain kellotaulu koko näytölle. Käyttää Fullscreen API:a, jos laite tukee sitä
   * (iPhone ei tue; iOS PWA on jo valmiiksi täysruutu), ja muuten pelkkää CSS-tilaa.
   */
  enterImmersive() {
    if (this.state.activeView !== 'sunburst') this.toggleView();
    document.body.classList.add('immersive');
    this.updateImmersiveScale();

    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        const result = req.call(el);
        if (result && result.catch) result.catch(() => {});
      } catch (e) { /* jatketaan CSS-tilassa */ }
    }
    this.requestWakeLock();
    this.pokeExitButton();
  },

  exitImmersive() {
    document.body.classList.remove('immersive', 'show-exit');
    document.documentElement.style.removeProperty('--fs-scale');
    document.documentElement.style.removeProperty('--fs-center-y');
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      try {
        const result = exit.call(document);
        if (result && result.catch) result.catch(() => {});
      } catch (e) { /* ei väliä */ }
    }
    this.releaseWakeLock();
  },

  onFullscreenChange() {
    // Käyttäjä poistui täysruudusta (esim. Esc) -> poistutaan myös kokoruutunäkymästä
    if (!document.fullscreenElement && !document.webkitFullscreenElement &&
        document.body.classList.contains('immersive')) {
      this.exitImmersive();
    }
    this.updateImmersiveScale();
  },

  updateImmersiveScale() {
    if (!document.body.classList.contains('immersive')) return;
    const legendH = 56;
    const scale = Math.min(window.innerWidth, window.innerHeight - legendH) / 650;
    const root = document.documentElement.style;
    root.setProperty('--fs-scale', scale.toFixed(3));
    root.setProperty('--fs-center-y', ((window.innerHeight - legendH) / 2) + 'px');
  },

  // Poistumispainike näkyy hetken kosketuksen/hiiren liikkeen jälkeen ja häipyy sitten pois
  pokeExitButton() {
    if (!document.body.classList.contains('immersive')) return;
    document.body.classList.add('show-exit');
    clearTimeout(this._exitTimer);
    this._exitTimer = setTimeout(() => document.body.classList.remove('show-exit'), 3500);
  },

  // Pidetään näyttö päällä kokoruudussa (seinätabletti)
  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !this._wakeLock) {
        this._wakeLock = await navigator.wakeLock.request('screen');
        this._wakeLock.addEventListener('release', () => { this._wakeLock = null; });
      }
    } catch (e) { /* ei tuettu tai estetty */ }
  },

  releaseWakeLock() {
    if (this._wakeLock) { this._wakeLock.release().catch(() => {}); this._wakeLock = null; }
  },

  toggleView() {
    const sunburst = document.getElementById('sunburstView');
    const dash = document.getElementById('dashboardView');
    const text = document.getElementById('viewToggleText');
    const icon = document.getElementById('viewToggleIcon');

    if (this.state.activeView === 'sunburst') {
      sunburst.classList.remove('active');
      dash.classList.add('active');
      this.state.activeView = 'dashboard';
      text.textContent = 'Sunburst';
      icon.textContent = '☀️';
      this._chartKey = null; // pakottaa hintakaavion piirron updateClockAndUI:ssa
      this.updateClockAndUI();
      if (this.state.weather) DashboardRenderer.renderWeatherChart(this.state.weather);
    } else {
      dash.classList.remove('active');
      sunburst.classList.add('active');
      this.state.activeView = 'sunburst';
      text.textContent = 'Dashboard';
      icon.textContent = '📊';
    }
  },

  async refreshData() {
    const statusDot = document.getElementById('statusDot');
    statusDot.style.opacity = '0.4';

    // Haetaan sähkö ja sää rinnakkain
    const [prices, weather] = await Promise.all([
      ApiService.fetchElectricityPrices(),
      ApiService.fetchWeather(this.state.weatherLoc)
    ]);

    this.state.prices = prices;
    this.state.weather = weather;

    const now = new Date();
    this._lastRefresh = Date.now();

    this.updateClockAndUI();

    statusDot.style.opacity = '1';
    document.getElementById('lastUpdatedBadge').textContent = `Päivitetty: ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  },

  updateClockAndUI() {
    const now = new Date();
    const curHour = now.getHours();
    const curMin = now.getMinutes();

    // Kellotaulun ydin
    document.getElementById('orbClock').textContent = `${String(curHour).padStart(2, '0')}:${String(curMin).padStart(2, '0')}`;

    // Keskipallon hinta = juuri nyt voimassa oleva hintajakso (vartti tai tunti), lasketaan joka kierroksella
    const slot = PriceUtil.currentSlot(this.state.prices, now);
    this.state.currentPrice = slot ? slot.price : null;
    const price = this.state.currentPrice;

    document.getElementById('orbQuarter').textContent = slot
      ? `${PriceUtil.time(slot.startTime)} - ${PriceUtil.time(slot.end)}`
      : 'Ei hintatietoa';
    document.getElementById('orbPriceVal').textContent = PriceUtil.fmt(price);

    // Jos hintatieto on vanhentunut, haetaan uusi heti (enintään kerran minuutissa)
    if (!slot && Date.now() - (this._lastRefresh || 0) > 60 * 1000) {
      this._lastRefresh = Date.now();
      this.refreshData();
    }

    // Väritys hinnan mukaan
    const orb = document.getElementById('centerOrb');
    let themeColor = 'var(--border-color)';
    if (price !== null) {
      themeColor = 'var(--color-cheap)';
      if (price >= this.state.expensiveLimit) themeColor = 'var(--color-expensive)';
      else if (price >= this.state.cheapLimit) themeColor = 'var(--color-moderate)';
    }

    orb.style.borderColor = themeColor;
    orb.style.boxShadow = price !== null ? `0 0 35px ${themeColor}40` : '';

    // Trendi seuraavaan hintajaksoon
    const nextItem = PriceUtil.nextSlot(this.state.prices, slot);
    if (nextItem) {
      const diff = nextItem.price - price;
      const arrow = diff > 0.3 ? '↗ Nousee' : (diff < -0.3 ? '↘ Laskee' : '→ Tasainen');
      document.getElementById('orbTrendText').textContent = `${arrow} (${PriceUtil.fmt(nextItem.price)} snt klo ${PriceUtil.time(nextItem.startTime)})`;
    } else {
      document.getElementById('orbTrendText').textContent = price !== null ? '→ Ei ennustetta' : 'Hintatieto puuttuu';
    }

    // Sää
    if (this.state.weather) {
      document.getElementById('orbWeatherText').textContent = `${this.state.weather.currentTemp}°C ${this.state.weather.cityName}`;
    }

    // Päivitetään Sunburst ja Dashboard
    SunburstRenderer.render(this.state.prices, this.state.cheapLimit, this.state.expensiveLimit);
    DashboardRenderer.updateStats(this.state.prices, this.state.currentPrice);

    // Dashboardin hintakaavio piirretään uudelleen, kun data tai kuluva hintajakso vaihtuu
    if (this.state.activeView === 'dashboard') {
      const key = `${this.state.prices.length}-${slot ? slot.index : -1}-${this.state.cheapLimit}-${this.state.expensiveLimit}`;
      if (key !== this._chartKey) {
        this._chartKey = key;
        DashboardRenderer.renderPriceChart(this.state.prices, this.state.cheapLimit, this.state.expensiveLimit);
      }
    }
  },

  /**
   * Taustaanimaatio: hidas aurora-valaistus, virtapiirin johtimet datapulsseineen ja pölyhiukkaset.
   * Pidetään matalakontrastisena, ettei se häiritse tietojen lukemista. Math.random() vain visuaalisiin sijainteihin.
   */
  initBackgroundAnimation() {
    const canvas = document.getElementById('bgCanvas');
    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const GRID = 44;
    const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

    const PALETTES = {
      dark: {
        blend: 'lighter',
        blobs: [['56,189,248', 0.13], ['129,140,248', 0.11], ['52,211,153', 0.08]],
        trace: 'rgba(56,189,248,0.10)', node: 'rgba(56,189,248,0.22)',
        pulses: ['56,189,248', '134,239,172', '167,139,250'], pulseAlpha: 0.85,
        dust: 'rgba(186,230,253,'
      },
      light: {
        blend: 'source-over',
        blobs: [['56,189,248', 0.10], ['129,140,248', 0.08], ['52,211,153', 0.06]],
        trace: 'rgba(14,116,144,0.10)', node: 'rgba(14,116,144,0.20)',
        pulses: ['2,132,199', '22,163,74', '124,58,237'], pulseAlpha: 0.7,
        dust: 'rgba(14,116,144,'
      }
    };

    let w = 0, h = 0, dpr = 1;
    let theme = 'dark';
    let traces = [], pulses = [], dust = [];
    let traceLayer = null;

    const rand = (a, b) => a + Math.random() * (b - a);
    const palette = () => PALETTES[theme] || PALETTES.dark;

    // Luo yhden johtimen: ruudukkoa pitkin kulkeva murtoviiva 45°/90° käännöksin
    const makeTrace = () => {
      let gx = Math.floor(rand(0, w / GRID)), gy = Math.floor(rand(0, h / GRID));
      let dir = Math.floor(rand(0, 8));
      const pts = [{ x: gx * GRID, y: gy * GRID }];
      const segs = Math.floor(rand(4, 9));
      for (let i = 0; i < segs; i++) {
        const len = Math.floor(rand(2, 6));
        gx += DIRS[dir][0] * len;
        gy += DIRS[dir][1] * len;
        pts.push({ x: gx * GRID, y: gy * GRID });
        const turn = [-2, -1, 1, 2][Math.floor(rand(0, 4))];
        dir = (dir + turn + 8) % 8;
      }
      const cum = [0];
      for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      }
      return { pts, cum, total: cum[cum.length - 1] };
    };

    const pointAt = (tr, d) => {
      let i = 1;
      while (i < tr.cum.length - 1 && tr.cum[i] < d) i++;
      const segLen = tr.cum[i] - tr.cum[i - 1] || 1;
      const t = (d - tr.cum[i - 1]) / segLen;
      return {
        x: tr.pts[i - 1].x + (tr.pts[i].x - tr.pts[i - 1].x) * t,
        y: tr.pts[i - 1].y + (tr.pts[i].y - tr.pts[i - 1].y) * t
      };
    };

    // Piirtää staattiset johtimet ja liitoskohdat kerran erilliselle pohjalle (kevyt per frame)
    const buildTraceLayer = () => {
      traceLayer = document.createElement('canvas');
      traceLayer.width = Math.floor(w * dpr);
      traceLayer.height = Math.floor(h * dpr);
      const c = traceLayer.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pal = palette();
      c.lineWidth = 1;
      c.lineJoin = 'round';
      traces.forEach(tr => {
        c.strokeStyle = pal.trace;
        c.beginPath();
        tr.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        c.stroke();
        c.strokeStyle = pal.node;
        [tr.pts[0], tr.pts[tr.pts.length - 1]].forEach(p => {
          c.beginPath();
          c.arc(p.x, p.y, 3, 0, Math.PI * 2);
          c.stroke();
        });
      });
    };

    const setup = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';

      const count = Math.max(8, Math.min(22, Math.round((w * h) / 70000)));
      traces = Array.from({ length: count }, makeTrace).filter(t => t.total > 0);
      const colors = palette().pulses;
      pulses = [];
      traces.forEach((tr, i) => {
        const n = i % 2 === 0 ? 1 : 2;
        for (let k = 0; k < n; k++) {
          pulses.push({
            tr,
            d: rand(0, tr.total),
            speed: rand(45, 120),
            color: colors[Math.floor(rand(0, colors.length))],
            tail: rand(60, 120)
          });
        }
      });
      dust = Array.from({ length: Math.round(count * 2.2) }, () => ({
        x: rand(0, w), y: rand(0, h),
        vx: rand(-6, 6), vy: rand(-10, -2),
        r: rand(0.6, 1.8), ph: rand(0, Math.PI * 2), sp: rand(0.4, 1.2)
      }));
      buildTraceLayer();
    };

    const drawAurora = (t) => {
      const pal = palette();
      ctx.globalCompositeOperation = pal.blend;
      const R = Math.max(w, h) * 0.55;
      pal.blobs.forEach(([rgb, a], i) => {
        const ph = t * 0.00006 * (1 + i * 0.35) + i * 2.1;
        const x = w * (0.5 + 0.38 * Math.cos(ph * 1.3 + i));
        const y = h * (0.5 + 0.34 * Math.sin(ph + i * 1.7));
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, `rgba(${rgb},${a})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
      ctx.globalCompositeOperation = 'source-over';
    };

    const drawPulses = (dt) => {
      const pal = palette();
      ctx.lineCap = 'round';
      pulses.forEach(p => {
        p.d += p.speed * dt;
        if (p.d - p.tail > p.tr.total) p.d = -rand(0, 200); // pieni tauko ennen uutta kierrosta
        const STEPS = 10;
        for (let s = 0; s < STEPS; s++) {
          const d0 = p.d - (p.tail * s) / STEPS;
          const d1 = p.d - (p.tail * (s + 1)) / STEPS;
          if (d0 < 0 || d1 > p.tr.total) continue;
          const a = pal.pulseAlpha * Math.pow(1 - s / STEPS, 2);
          const p0 = pointAt(p.tr, Math.min(d0, p.tr.total));
          const p1 = pointAt(p.tr, Math.max(d1, 0));
          ctx.strokeStyle = `rgba(${p.color},${a * 0.8})`;
          ctx.lineWidth = 2.2 - (s / STEPS) * 1.4;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        if (p.d >= 0 && p.d <= p.tr.total) {
          const head = pointAt(p.tr, p.d);
          const g = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, 9);
          g.addColorStop(0, `rgba(${p.color},${pal.pulseAlpha})`);
          g.addColorStop(1, `rgba(${p.color},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    };

    const drawDust = (t, dt) => {
      const base = palette().dust;
      dust.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -5) { p.y = h + 5; p.x = rand(0, w); }
        if (p.x < -5) p.x = w + 5;
        if (p.x > w + 5) p.x = -5;
        const tw = 0.25 + 0.2 * Math.sin(t * 0.001 * p.sp + p.ph);
        ctx.fillStyle = base + tw + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const currentTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      if (currentTheme !== theme) { theme = currentTheme; buildTraceLayer(); }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      drawAurora(now);
      ctx.drawImage(traceLayer, 0, 0, w, h);
      drawPulses(reduceMotion ? 0 : dt);
      drawDust(now, reduceMotion ? 0 : dt);

      if (!reduceMotion) requestAnimationFrame(frame);
    };

    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { setup(); if (reduceMotion) requestAnimationFrame(frame); }, 150);
    });

    theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    setup();
    requestAnimationFrame(frame);
  }
};

// Käynnistetään kun sivu on latautunut
document.addEventListener('DOMContentLoaded', () => App.init());