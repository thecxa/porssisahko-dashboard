/**
 * API.JS - Pörssisähkön ja sään tiedonhaku ja muunnos
 */

const ApiService = {
  // Sääkoordinaatit paikkakunnittain
  coordinates: {
    helsinki: { lat: 60.1695, lon: 24.9354, name: 'Helsinki' },
    tampere: { lat: 61.4978, lon: 23.7610, name: 'Tampere' },
    turku: { lat: 60.4518, lon: 22.2666, name: 'Turku' },
    oulu: { lat: 65.0121, lon: 25.4651, name: 'Oulu' },
    kuopio: { lat: 62.8924, lon: 27.6770, name: 'Kuopio' },
    jyvaskyla: { lat: 62.2426, lon: 25.7473, name: 'Jyväskylä' }
  },

  /**
   * Hakee pörssisähkön hinnat (Spot-hinta.fi ensisijainen, Pörssisähkö.net varalla)
   */
  async fetchElectricityPrices() {
    try {
      // 1. Ensisijainen: Spot-hinta.fi (CORS-vapaa, tänään ja huominen)
      const res = await fetch('https://api.spot-hinta.fi/TodayAndDayForward');
      if (!res.ok) throw new Error('Spot-hinta.fi vastasi virheellä: ' + res.status);
      const data = await res.json();
      
      return data.map(item => ({
        startTime: new Date(item.DateTime),
        price: Number((item.PriceWithTax * 100).toFixed(2)) // snt/kWh sis. ALV
      })).sort((a, b) => a.startTime - b.startTime);

    } catch (err) {
      console.warn('Ensisijainen API epäonnistui, kokeillaan varayhteyttä:', err.message);
      return await this.fetchBackupPrices();
    }
  },

  /**
   * Varayhteys: Porssisahko.net AllOrigins-proxyn läpi
   */
  async fetchBackupPrices() {
    try {
      const proxyUrl = 'https://api.allorigins.win/raw?url=' + encodeURIComponent('https://api.porssisahko.net/v1/latest-prices.json');
      const res = await fetch(proxyUrl);
      if (!res.ok) throw new Error('Varayhteys epäonnistui: ' + res.status);
      const data = await res.json();

      return data.prices.map(item => ({
        startTime: new Date(item.startDate),
        price: Number((item.price).toFixed(2))
      })).sort((a, b) => a.startTime - b.startTime);

    } catch (fallbackErr) {
      console.error('Kaikki sähkörajapinnat epäonnistuivat:', fallbackErr);
      return this.generateFallbackData();
    }
  },

  /**
   * Muuntaa sijainnin koordinaateiksi: joko esivalinnan avain ('helsinki') tai oma sijainti {name, lat, lon}
   */
  resolveLocation(loc) {
    if (loc && typeof loc === 'object' && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lon))) {
      return { lat: Number(loc.lat), lon: Number(loc.lon), name: loc.name || 'Oma sijainti' };
    }
    return this.coordinates[loc] || this.coordinates.helsinki;
  },

  /**
   * Hakee paikkakuntia nimellä Open-Meteon geokoodauspalvelusta
   */
  async searchLocations(query) {
    const q = (query || '').trim();
    if (q.length < 2) return [];
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=fi&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Paikkahaku epäonnistui: ' + res.status);
    const data = await res.json();
    return (data.results || []).map(r => ({
      name: r.name,
      lat: r.latitude,
      lon: r.longitude,
      detail: [r.admin1, r.country].filter(Boolean).join(', ')
    }));
  },

  /**
   * Hakee sääennusteen Open-Meteo API:sta
   */
  async fetchWeather(location = 'helsinki') {
    const loc = this.resolveLocation(location);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code&timezone=auto`;

    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Säärajapinta virhe: ' + res.status);
      const data = await res.json();

      return {
        currentTemp: Math.round(data.current.temperature_2m),
        weatherCode: data.current.weather_code,
        hourly: data.hourly.time.map((t, idx) => ({
          time: new Date(t),
          temp: Math.round(data.hourly.temperature_2m[idx]),
          code: data.hourly.weather_code[idx]
        })),
        cityName: loc.name
      };
    } catch (err) {
      console.warn('Säätietojen haku epäonnistui:', err);
      // Ei keksittyä lämpötilaa: puuttuva arvo näytetään käyttöliittymässä muodossa --
      return { currentTemp: null, weatherCode: null, hourly: [], cityName: loc.name };
    }
  },

  /**
   * Deterministinen varadata yhteyskatkoille (ei satunnaislukuja)
   */
  generateFallbackData() {
    const now = new Date();
    const result = [];
    const basePrices = [4.2, 3.8, 3.5, 3.2, 4.0, 7.5, 14.8, 18.2, 16.5, 12.1, 10.4, 9.8, 8.9, 9.5, 11.2, 15.6, 21.4, 24.8, 22.1, 17.5, 13.2, 9.8, 7.4, 5.1];

    for (let i = 0; i < 24; i++) {
      const t = new Date(now);
      t.setHours(i, 0, 0, 0);
      result.push({ startTime: t, price: basePrices[i] });
    }
    return result;
  }
};

/**
 * Hintalistojen apufunktiot: tukevat sekä varttihintoja (spot-hinta.fi) että tuntihintoja (varayhteys).
 */
const PriceUtil = {
  /** Hintajakson pituus millisekunteina (yleisin väli peräkkäisten alkuaikojen välillä; oletus 60 min) */
  resolutionMs(prices) {
    const counts = {};
    for (let i = 1; i < prices.length && i < 40; i++) {
      const d = prices[i].startTime - prices[i - 1].startTime;
      if (d > 0) counts[d] = (counts[d] || 0) + 1;
    }
    const best = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    return best ? Number(best) : 60 * 60 * 1000;
  },

  /** Hintajakso, joka on voimassa juuri nyt (alku <= nyt < loppu). Palauttaa null, jos dataa ei ole. */
  currentSlot(prices, now = new Date()) {
    if (!prices || prices.length === 0) return null;
    const res = this.resolutionMs(prices);
    const t = now.getTime();
    for (let i = prices.length - 1; i >= 0; i--) {
      const start = prices[i].startTime.getTime();
      if (start <= t) {
        const next = prices[i + 1];
        const end = next && next.startTime.getTime() - start <= res * 2 ? next.startTime.getTime() : start + res;
        return t < end ? { ...prices[i], end: new Date(end), index: i } : null;
      }
    }
    return null;
  },

  /** Jakso heti nykyisen jälkeen (trendiä varten) */
  nextSlot(prices, slot) {
    return slot && prices[slot.index + 1] ? prices[slot.index + 1] : null;
  },

  /** Tuntikeskiarvot: ryhmittelee jaksot paikallisen päivän ja tunnin mukaan */
  hourlyAverages(prices) {
    const groups = new Map();
    (prices || []).forEach(p => {
      const s = p.startTime;
      const key = `${s.getFullYear()}-${s.getMonth()}-${s.getDate()}-${s.getHours()}`;
      let g = groups.get(key);
      if (!g) {
        g = { startTime: new Date(s.getFullYear(), s.getMonth(), s.getDate(), s.getHours()), sum: 0, count: 0 };
        groups.set(key, g);
      }
      g.sum += p.price;
      g.count++;
    });
    return [...groups.values()].map(g => ({ startTime: g.startTime, price: g.sum / g.count, count: g.count }));
  },

  /** Hinnan esitys: alle 1 snt hinnat kahdella desimaalilla, muuten yhdellä */
  fmt(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return '--.-';
    return Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1);
  },

  /** Kellonaika muodossa HH:MM */
  time(d) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
};
