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

    document.getElementById('dashPriceNow').innerHTML = `${PriceUtil.fmt(currentPrice)} <small>snt</small>`;
    document.getElementById('dashPriceMin').innerHTML = `${PriceUtil.fmt(min.price)} <small>snt</small>`;
    document.getElementById('dashTimeMin').textContent = `klo ${PriceUtil.time(min.startTime)}`;
    document.getElementById('dashPriceMax').innerHTML = `${PriceUtil.fmt(max.price)} <small>snt</small>`;
    document.getElementById('dashTimeMax').textContent = `klo ${PriceUtil.time(max.startTime)}`;
    document.getElementById('dashPriceAvg').innerHTML = `${PriceUtil.fmt(avg)} <small>snt</small>`;
  },

  /**
   * Renderöi tai päivittää sähkön hintakuvaajan
   */
  renderPriceChart(prices, cheapLimit, expensiveLimit) {
    const ctx = document.getElementById('priceChart')?.getContext('2d');
    if (!ctx || !prices) return;

    // Yksi pylväs per hintajakso (vartti tai tunti); väriluokat samat kuin kellotaulussa
    const labels = prices.map(p => PriceUtil.time(p.startTime));
    const data = prices.map(p => p.price);
    const bgColors = data.map(val => {
      if (val >= expensiveLimit) return '#fca5a5';
      if (val < cheapLimit) return '#86efac';
      return '#fef08a';
    });
    // Y-akseli skaalataan tarkastelujakson alimman ja ylimmän hinnan mukaan (pienellä marginaalilla),
    // jotta hintojen vaihtelu näkyy myös silloin, kun hinnat ovat lähellä nollaa tai toisiaan
    const dMin = Math.min(...data);
    const dMax = Math.max(...data);
    const range = (dMax - dMin) || Math.max(Math.abs(dMax) * 0.2, 0.1);
    const pad = range * 0.12;
    const yMin = dMin >= 0 ? Math.max(0, dMin - pad) : dMin - pad;
    const yMax = dMax + pad;
    const decimals = range < 1 ? 2 : 1;
    const nowSlot = PriceUtil.currentSlot(prices);
    // "Nyt"-merkki: pystyviiva kuluvan hintajakson kohdalle (reunaviiva ohuilla pylväillä söisi koko pylvään)
    const nowLine = {
      id: 'nowLine',
      afterDatasetsDraw(chart) {
        if (!nowSlot) return;
        const el = chart.getDatasetMeta(0).data[nowSlot.index];
        if (!el) return;
        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(el.x, chartArea.top);
        ctx.lineTo(el.x, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('nyt', el.x, chartArea.top - 4);
        ctx.restore();
      }
    };
    const dayNames = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];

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
          borderWidth: 0,
          borderRadius: 2,
          minBarLength: 3,
          categoryPercentage: 1,
          barPercentage: 0.9
        }]
      },
      plugins: [nowLine],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900, easing: 'easeOutQuart' },
        layout: { padding: { top: 16 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: items => {
                const p = prices[items[0].dataIndex];
                return `${dayNames[p.startTime.getDay()]} ${p.startTime.getDate()}.${p.startTime.getMonth() + 1}. klo ${PriceUtil.time(p.startTime)}`;
              },
              label: item => `${PriceUtil.fmt(item.parsed.y)} snt/kWh`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: '#94a3b8',
              autoSkip: false,
              maxRotation: 0,
              // Näytetään vain tasatunnit (6 h välein) ja päivän vaihtuessa viikonpäivä
              callback: function (value, index) {
                const p = prices[index];
                if (!p || p.startTime.getMinutes() !== 0) return '';
                const h = p.startTime.getHours();
                if (h === 0) return `${dayNames[p.startTime.getDay()]} ${p.startTime.getDate()}.${p.startTime.getMonth() + 1}.`;
                return h % 6 === 0 ? `${h}:00` : '';
              }
            }
          },
          y: {
            min: yMin,
            max: yMax,
            ticks: { color: '#94a3b8', callback: v => Number(v).toFixed(decimals) },
            grid: { color: 'rgba(255,255,255,0.05)' }
          }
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