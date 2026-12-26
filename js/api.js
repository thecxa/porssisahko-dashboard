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
   * Hakee sääennusteen Open-Meteo API:sta
   */
  async fetchWeather(cityKey = 'helsinki') {
    const loc = this.coordinates[cityKey] || this.coordinates.helsinki;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code&timezone=Europe%2FHelsinki`;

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
      return { currentTemp: 2, weatherCode: 1, hourly: [], cityName: loc.name };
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