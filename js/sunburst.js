/**
 * SUNBURST.JS - 12h kellotaulu, kiertoradat ja viisari
 */

const SunburstRenderer = {
  svg: null,

  init(svgElement) {
    this.svg = svgElement;
    this.startSatelliteLoop();
  },

  // Satelliittien sijainti kiertoradalla ajan funktiona (vihreä myötäpäivään, punainen vastapäivään)
  satellitePos(radius, periodMs, reverse) {
    const frac = (Date.now() / periodMs) % 1;
    const angle = (reverse ? -frac : frac) * 2 * Math.PI;
    return { x: 320 + radius * Math.cos(angle), y: 320 + radius * Math.sin(angle) };
  },

  // Liikuttaa satelliitteja jatkuvasti ilman koko kellotaulun uudelleenpiirtoa
  startSatelliteLoop() {
    const step = () => {
      const g = document.getElementById('satGreen');
      const r = document.getElementById('satRed');
      if (g) {
        const p = this.satellitePos(205, 24000, false);
        g.setAttribute('cx', p.x);
        g.setAttribute('cy', p.y);
      }
      if (r) {
        const p = this.satellitePos(255, 38000, true);
        r.setAttribute('cx', p.x);
        r.setAttribute('cy', p.y);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  /**
   * Piirtää Sunburst-kellotaulun nykyisillä hinnoilla ja rajoilla
   */
  render(prices, cheapLimit, expensiveLimit) {
    if (!this.svg || !prices || prices.length === 0) return;

    const now = new Date();
    const currentHour = now.getHours();
    const currentMinutes = now.getMinutes();

    // Perusgeometria: Keskipiste (320, 320)
    const cx = 320, cy = 320;
    const innerRadius = 142;
    const greenOrbitRadius = 205;
    const redOrbitRadius = 255;
    const handRadius = 282;

    // Kellotaulun säteet ovat tuntikeskiarvoja (data voi olla 15 min tarkkuudella)
    const hourly = PriceUtil.hourlyAverages(prices).filter(h =>
      h.startTime.getFullYear() === now.getFullYear() &&
      h.startTime.getMonth() === now.getMonth() &&
      h.startTime.getDate() === now.getDate());

    let svgHtml = '';

    // 1. Kiertoradat (Halpa ja kallis raja)
    svgHtml += `
      <circle cx="${cx}" cy="${cy}" r="${greenOrbitRadius}" class="orbit-path orbit-green" />
      <circle cx="${cx}" cy="${cy}" r="${redOrbitRadius}" class="orbit-path orbit-red" />
    `;

    // 2. Kiertoradan satelliitit (Animoidut pallot)
    const gp = this.satellitePos(greenOrbitRadius, 24000, false);
    const rp = this.satellitePos(redOrbitRadius, 38000, true);

    svgHtml += `
      <circle id="satGreen" cx="${gp.x}" cy="${gp.y}" r="4.5" fill="var(--color-cheap)" class="satellite" />
      <circle id="satRed" cx="${rp.x}" cy="${rp.y}" r="4.5" fill="var(--color-expensive)" class="satellite" />
    `;

    // 3. Tuntipylväät (12 tunnin kellotaululla)
    // Mapataan 12 kellotaulun tuntia: 12 ylhäällä, 1, 2, 3 oikealla jne.
    for (let clockHour = 1; clockHour <= 12; clockHour++) {
      // Kulma kellotaululla: klo 12 = -90 deg
      const angleDeg = (clockHour * 30) - 90;
      const angleRad = (angleDeg * Math.PI) / 180;

      // Etsitään vastaava hinta
      const target24h = (currentHour < 12) ? (clockHour === 12 ? 0 : clockHour) : (clockHour === 12 ? 12 : clockHour + 12);
      const priceItem = hourly.find(h => h.startTime.getHours() === target24h);
      const priceVal = priceItem ? priceItem.price : null;

      // Säteiden pituus lasketaan suhteessa kiertoratoihin
      let rayLen = greenOrbitRadius - 10;
      let rayColor = 'var(--color-cheap)';

      if (priceVal !== null && priceVal >= expensiveLimit) {
        rayColor = 'var(--color-expensive)';
        rayLen = redOrbitRadius + 14;
      } else if (priceVal !== null && priceVal >= cheapLimit) {
        rayColor = 'var(--color-moderate)';
        rayLen = greenOrbitRadius + 22;
      }

      const x1 = cx + innerRadius * Math.cos(angleRad);
      const y1 = cy + innerRadius * Math.sin(angleRad);
      const x2 = cx + rayLen * Math.cos(angleRad);
      const y2 = cy + rayLen * Math.sin(angleRad);

      // Onko kyseessä kuluva tunti?
      const isCurrent = (target24h === currentHour);
      const strokeWidth = isCurrent ? 8 : 4.5;
      const opacity = isCurrent ? 1 : (target24h < currentHour ? 0.35 : 0.85);

      // Jos kyseiselle tunnille ei ole hintaa, säde ja hintateksti jätetään piirtämättä
      if (priceVal !== null) svgHtml += `
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" 
              stroke="${rayColor}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="${opacity}" />
      `;

      // Tasatuntimerkinnät ja hintatekstit kehällä
      const labelDist = redOrbitRadius + 30;
      const lx = cx + labelDist * Math.cos(angleRad);
      const ly = cy + labelDist * Math.sin(angleRad);

      if (priceVal !== null) svgHtml += `
        <text x="${lx}" y="${ly}" fill="${rayColor}" font-size="11" font-family="var(--font-mono)" 
              font-weight="600" text-anchor="middle" dominant-baseline="central" opacity="${opacity}">
          ${PriceUtil.fmt(priceVal)}
        </text>
      `;

      // Tunnin kellonaika sisäkehällä (esim. 12:00, 13:00...)
      const hourTagDist = innerRadius - 16;
      const hx = cx + hourTagDist * Math.cos(angleRad);
      const hy = cy + hourTagDist * Math.sin(angleRad);

      svgHtml += `
        <text x="${hx}" y="${hy}" fill="var(--text-muted)" font-size="9" font-family="var(--font-mono)" 
              text-anchor="middle" dominant-baseline="central" opacity="0.6">
          ${clockHour}:00
        </text>
      `;
    }

    // 4. Vahva kellonviisari (osoittaa reaaliaikaisesti tunteja ja minuutteja)
    const exactHours = (currentHour % 12) + (currentMinutes / 60);
    const handDeg = (exactHours * 30) - 90;
    const handRad = (handDeg * Math.PI) / 180;

    const hx1 = cx;
    const hy1 = cy;
    const hx2 = cx + handRadius * Math.cos(handRad);
    const hy2 = cy + handRadius * Math.sin(handRad);

    svgHtml += `
      <line x1="${hx1}" y1="${hy1}" x2="${hx2}" y2="${hy2}" 
            stroke="var(--accent-cyan)" class="clock-hand" />
      <circle cx="${hx2}" cy="${hy2}" r="5" fill="var(--accent-cyan)" />
    `;

    this.svg.innerHTML = svgHtml;
  }
};