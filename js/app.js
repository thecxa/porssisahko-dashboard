/**
 * APP.JS - Pääsovellus, tilanhallinta ja taustagrafiikka
 */

const App = {
  state: {
    prices: [],
    weather: null,
    currentPrice: 0,
    cheapLimit: 8.0,
    expensiveLimit: 15.0,
    weatherLoc: 'helsinki',
    activeView: 'sunburst' // 'sunburst' | 'dashboard'
  },

  async init() {
    this.loadSettings();
    this.bindEvents();
    this.initBackgroundAnimation();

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
      DashboardRenderer.renderPriceChart(this.state.prices, this.state.cheapLimit, this.state.expensiveLimit);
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
    const currentItem = prices.find(p => p.startTime.getHours() === now.getHours()) || prices[0];
    this.state.currentPrice = currentItem ? currentItem.price : 10.0;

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
    const quarter = Math.floor(curMin / 15) * 15;
    document.getElementById('orbQuarter').textContent = `${String(curHour).padStart(2, '0')}:${String(quarter).padStart(2, '0')} - ${String(curHour).padStart(2, '0')}:${String(quarter + 15).padStart(2, '0')}`;
    document.getElementById('orbPriceVal').textContent = this.state.currentPrice.toFixed(1);

    // Väritys hinnan mukaan
    const orb = document.getElementById('centerOrb');
    let themeColor = 'var(--color-cheap)';
    if (this.state.currentPrice >= this.state.expensiveLimit) themeColor = 'var(--color-expensive)';
    else if (this.state.currentPrice >= this.state.cheapLimit) themeColor = 'var(--color-moderate)';

    orb.style.borderColor = themeColor;
    orb.style.boxShadow = `0 0 35px ${themeColor}40`;

    // Trendi
    const nextItem = this.state.prices.find(p => p.startTime.getHours() === (curHour + 1) % 24);
    if (nextItem) {
      const diff = nextItem.price - this.state.currentPrice;
      const arrow = diff > 0.3 ? '↗ Nousee' : (diff < -0.3 ? '↘ Laskee' : '→ Tasainen');
      document.getElementById('orbTrendText').textContent = `${arrow} (${nextItem.price.toFixed(1)} snt klo ${(curHour + 1) % 24}:00)`;
    }

    // Sää
    if (this.state.weather) {
      document.getElementById('orbWeatherText').textContent = `${this.state.weather.currentTemp}°C ${this.state.weather.cityName}`;
    }

    // Päivitetään Sunburst ja Dashboard
    SunburstRenderer.render(this.state.prices, this.state.cheapLimit, this.state.expensiveLimit);
    DashboardRenderer.updateStats(this.state.prices, this.state.currentPrice);
  },

  initBackgroundAnimation() {
    const canvas = document.getElementById('bgCanvas');
    const ctx = canvas.getContext('2d');
    let w = canvas.width = window.innerWidth;
    let h = canvas.height = window.innerHeight;

    window.addEventListener('resize', () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    });

    const particles = Array.from({ length: 28 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4
    }));

    function loop() {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 1;

      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.fill();
      });

      requestAnimationFrame(loop);
    }
    loop();
  }
};

// Käynnistetään kun sivu on latautunut
document.addEventListener('DOMContentLoaded', () => App.init());