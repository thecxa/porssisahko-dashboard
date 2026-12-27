/**
 * DASHBOARD.JS - Chart.js -kuvaajat ja tilastot
 */

const DashboardRenderer = {
  priceChartInstance: null,
  weatherChartInstance: null,

  /**
   * Päivittää tilastokortit (nyt, min, max, ka)
   */
  updateStats(prices, currentPrice) {
    if (!prices || prices.length === 0) return;

    const now = new Date();
    const todayPrices = prices.filter(p => p.startTime.getDate() === now.getDate());
    const validSet = todayPrices.length > 0 ? todayPrices : prices;

    let min = validSet[0], max = validSet[0], sum = 0;
    validSet.forEach(p => {
      if (p.price < min.price) min = p;
      if (p.price > max.price) max = p;
      sum += p.price;
    });

    const avg = sum / validSet.length;

    document.getElementById('dashPriceNow').innerHTML = `${currentPrice.toFixed(1)} <small>snt</small>`;
    document.getElementById('dashPriceMin').innerHTML = `${min.price.toFixed(1)} <small>snt</small>`;
    document.getElementById('dashTimeMin').textContent = `klo ${min.startTime.getHours()}:00`;
    document.getElementById('dashPriceMax').innerHTML = `${max.price.toFixed(1)} <small>snt</small>`;
    document.getElementById('dashTimeMax').textContent = `klo ${max.startTime.getHours()}:00`;
    document.getElementById('dashPriceAvg').innerHTML = `${avg.toFixed(1)} <small>snt</small>`;
  },

  /**
   * Renderöi tai päivittää sähkön hintakuvaajan
   */
  renderPriceChart(prices, cheapLimit, expensiveLimit) {
    const ctx = document.getElementById('priceChart')?.getContext('2d');
    if (!ctx || !prices) return;

    const labels = prices.map(p => `${p.startTime.getHours()}:00`);
    const data = prices.map(p => p.price);
    const bgColors = data.map(val => {
      if (val >= expensiveLimit) return '#fca5a5';
      if (val <= cheapLimit) return '#86efac';
      return '#fef08a';
    });

    if (this.priceChartInstance) {
      this.priceChartInstance.destroy();
    }

    this.priceChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: bgColors,
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900, easing: 'easeOutQuart' },
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#94a3b8' } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  },

  /**
   * Renderöi tai päivittää sääkuvaajan
   */
  renderWeatherChart(weatherData) {
    const ctx = document.getElementById('weatherChart')?.getContext('2d');
    if (!ctx || !weatherData || !weatherData.hourly) return;

    const next24 = weatherData.hourly.slice(0, 24);
    const labels = next24.map(w => `${w.time.getHours()}:00`);
    const temps = next24.map(w => w.temp);

    if (this.weatherChartInstance) {
      this.weatherChartInstance.destroy();
    }

    this.weatherChartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: temps,
          borderColor: '#38bdf8',
          backgroundColor: 'rgba(56, 189, 248, 0.1)',
          fill: true,
          tension: 0.35,
          pointRadius: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900, easing: 'easeOutQuart' },
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#94a3b8' } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }
};