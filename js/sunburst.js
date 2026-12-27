/**
 * SUNBURST.JS - 12h kellotaulu, kiertoradat, viisari ja hintojen hover-vihjeet
 *
 * Geometria (viewBox 640, keskipiste 320,320):
 *  - keskipallo (HTML) säde ~125
 *  - hintasäteet alkavat r=148 ja päättyvät hinnan mukaiseen sädekohtaan (PRICE_R0..PRICE_R1)
 *  - rajat merkitään pyrstötähdillä, jotka kiertävät samalla hinta-asteikolla kuin säteet:
 *    vihreä = halvan hinnan raja, punainen = kalliin hinnan raja. Rata siirtyy, kun käyttäjä muuttaa rajoja.
 *    Kiertoratoja ei piirretä näkyviin; pyrstö on noin puolen kierroksen mittainen.
 *  - kellonajat ulkokehällä (HOUR_LABEL_R) ja viisarin pää (HAND_R) yltää lähes niihin
 */

const SunburstRenderer = {
  svg: null,
  tooltip: null,
  tipTimer: null,
  hourInfo: {},                       // target24h -> { start, price, slots[] }
  limits: { cheap: 8, expensive: 15 },
  orbitR: { green: 190, red: 215 },   // päivitetään joka piirrossa

  CX: 320,
  CY: 320,
  RAY_START: 148,
  PRICE_R0: 162,                      // hinta 0 snt -> tähän säteeseen
  PRICE_R1: 244,                      // asteikon ylin hinta -> tähän säteeseen
  HAND_R: 268,
  HOUR_LABEL_R: 294,

  init(svgElement) {
    this.svg = svgElement;
    this.createTooltip();
    this.bindHover();
    this.startSatelliteLoop();
  },

  // Pyrstötähden pyrstö: TAIL_SEGS kaarta, yhteensä noin puoli kierrosta, himmenee ja ohenee loppua kohti
  TAIL_SEGS: 30,
  TAIL_SPAN: Math.PI,

  arcPath(r, a1, a2, sweep) {
    const x1 = this.CX + r * Math.cos(a1), y1 = this.CY + r * Math.sin(a1);
    const x2 = this.CX + r * Math.cos(a2), y2 = this.CY + r * Math.sin(a2);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 ${sweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  },

  /** Piirtää yhden pyrstötähden (pää + pyrstö) annetulle radalle; dir 1 = myötäpäivään, -1 = vastapäivään */
  updateComet(els, radius, periodMs, dir) {
    if (!els || !els.head) return;
    const frac = (Date.now() / periodMs) % 1;
    const a = dir * frac * 2 * Math.PI;
    const px = this.CX + radius * Math.cos(a), py = this.CY + radius * Math.sin(a);
    els.head.setAttribute('cx', px);
    els.head.setAttribute('cy', py);
    els.halo.setAttribute('cx', px);
    els.halo.setAttribute('cy', py);
    const step = this.TAIL_SPAN / this.TAIL_SEGS;
    const sweep = dir === 1 ? 0 : 1;      // pyrstö on pään takana
    els.segs.forEach((seg, i) => {
      const a1 = a - dir * i * step;
      const a2 = a - dir * (i + 1) * step;
      seg.setAttribute('d', this.arcPath(radius, a1, a2, sweep));
    });
  },

  cometElements(prefix) {
    return {
      head: document.getElementById(prefix + 'Head'),
      halo: document.getElementById(prefix + 'Halo'),
      segs: Array.from({ length: this.TAIL_SEGS }, (_, i) => document.getElementById(`${prefix}T${i}`))
    };
  },

  /** SVG-merkintä yhdelle pyrstötähdelle: pyrstösegmentit (vaihtuva opasiteetti ja paksuus), hehku ja pää */
  cometMarkup(prefix, color) {
    let out = '';
    for (let i = 0; i < this.TAIL_SEGS; i++) {
      const f = 1 - i / this.TAIL_SEGS;
      out += `<path id="${prefix}T${i}" class="comet-tail" stroke="${color}" stroke-width="${(0.8 + 5.2 * f).toFixed(2)}" opacity="${(0.9 * Math.pow(f, 1.6)).toFixed(3)}" />`;
    }
    out += `<circle id="${prefix}Halo" r="12" fill="${color}" opacity="0.22" class="comet-halo" />`;
    out += `<circle id="${prefix}Head" r="6.5" fill="${color}" class="satellite" />`;
    return out;
  },

  // Liikuttaa pyrstötähtiä jatkuvasti ilman koko kellotaulun uudelleenpiirtoa
  startSatelliteLoop() {
    const step = () => {
      if (!this._comets) this._comets = { green: this.cometElements('cmG'), red: this.cometElements('cmR') };
      this.updateComet(this._comets.green, this.orbitR.green, 24000, 1);
      this.updateComet(this._comets.red, this.orbitR.red, 38000, -1);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  /** Hinta -> säde samalla asteikolla sekä säteille että kiertoradoille */
  priceToRadius(price, scaleMax) {
    const t = Math.max(0, Math.min(1, price / scaleMax));
    return this.PRICE_R0 + (this.PRICE_R1 - this.PRICE_R0) * t;
  },

  // ---------------------------------------------------------------- hover-vihje

  createTooltip() {
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'sunburst-tooltip';
    this.tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(this.tooltip);
  },

  bindHover() {
    const show = e => {
      const target = e.target.closest && e.target.closest('[data-hour],[data-limit]');
      if (!target) { this.hideTip(); return; }
      this.tooltip.innerHTML = target.dataset.hour !== undefined
        ? this.hourTipHtml(Number(target.dataset.hour))
        : this.limitTipHtml(target.dataset.limit);
      this.placeTip(e.clientX, e.clientY);
      this.tooltip.classList.add('visible');
      clearTimeout(this.tipTimer);
      // Kosketuslaitteilla vihje piilotetaan hetken kuluttua (ei hover-poistumista)
      if (e.pointerType && e.pointerType !== 'mouse') {
        this.tipTimer = setTimeout(() => this.hideTip(), 4000);
      }
    };
    this.svg.addEventListener('pointermove', show);
    this.svg.addEventListener('pointerdown', show);
    this.svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.hideTip(); });
  },

  hideTip() {
    clearTimeout(this.tipTimer);
    this.tooltip.classList.remove('visible');
  },

  placeTip(x, y) {
    const tip = this.tooltip;
    const w = tip.offsetWidth || 180;
    const h = tip.offsetHeight || 70;
    let left = x - w / 2;
    let top = y - h - 18;
    left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
    if (top < 8) top = y + 22;     // ei mahdu ylös -> näytetään kohdistimen alla
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  },

  classify(price) {
    if (price >= this.limits.expensive) return { cls: 'expensive', text: 'Kallis' };
    if (price >= this.limits.cheap) return { cls: 'moderate', text: 'Normaali' };
    return { cls: 'cheap', text: 'Halpa' };
  },

  hourTipHtml(hour) {
    const info = this.hourInfo[hour];
    const pad = n => String(n).padStart(2, '0');
    const range = `${pad(hour)}:00 – ${pad((hour + 1) % 24)}:00`;
    const nowTag = hour === new Date().getHours() ? ' <span class="tip-now">nyt</span>' : '';
    if (!info) return `<div class="tip-title">klo ${range}${nowTag}</div><div class="tip-sub">Ei hintatietoa</div>`;

    const c = this.classify(info.price);
    let html = `<div class="tip-title">klo ${range}${nowTag}</div>` +
      `<div class="tip-price tip-${c.cls}">${PriceUtil.fmt(info.price)} <small>snt/kWh</small></div>` +
      `<div class="tip-sub">${c.text}${info.slots.length > 1 ? ' · tunnin keskiarvo' : ''}</div>`;
    if (info.slots.length > 1) {
      html += '<div class="tip-quarters">' + info.slots.map(s =>
        `<span><b>${PriceUtil.time(s.startTime)}</b> ${PriceUtil.fmt(s.price)}</span>`).join('') + '</div>';
    }
    return html;
  },

  limitTipHtml(which) {
    const cheap = which === 'cheap';
    const v = cheap ? this.limits.cheap : this.limits.expensive;
    return `<div class="tip-title">${cheap ? 'Halvan hinnan yläraja' : 'Kalliin hinnan alaraja'}</div>` +
      `<div class="tip-price tip-${cheap ? 'cheap' : 'expensive'}">${PriceUtil.fmt(v)} <small>snt/kWh</small></div>` +
      '<div class="tip-sub">Muutettavissa asetuksista ⚙️</div>';
  },

  // ---------------------------------------------------------------- piirto

  /**
   * Piirtää Sunburst-kellotaulun nykyisillä hinnoilla ja rajoilla
   */
  render(prices, cheapLimit, expensiveLimit) {
    if (!this.svg || !prices || prices.length === 0) return;

    const now = new Date();
    const currentHour = now.getHours();
    const currentMinutes = now.getMinutes();
    const cx = this.CX, cy = this.CY;
    this.limits = { cheap: cheapLimit, expensive: expensiveLimit };

    // Tuntikeskiarvot tämän päivän tunneille (data voi olla 15 min tarkkuudella)
    const sameDay = d => d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    const hourly = PriceUtil.hourlyAverages(prices).filter(h => sameDay(h.startTime));
    const todaySlots = prices.filter(p => sameDay(p.startTime));

    // Kellotaulun 12 tuntia: aamupuoli (0–11) tai iltapuoli (12–23)
    const hours = [];
    for (let clockHour = 1; clockHour <= 12; clockHour++) {
      const target24h = (currentHour < 12) ? (clockHour === 12 ? 0 : clockHour) : (clockHour === 12 ? 12 : clockHour + 12);
      const item = hourly.find(h => h.startTime.getHours() === target24h);
      hours.push({ clockHour, target24h, price: item ? item.price : null });
    }

    // Yhteinen hinta-asteikko: rajat ja säteet samalla akselilla.
    const maxShown = Math.max(0, ...hours.map(h => (h.price === null ? 0 : h.price)));
    const scaleMax = Math.max(expensiveLimit * 1.4, Math.ceil(maxShown), 1);
    const greenR = this.priceToRadius(cheapLimit, scaleMax);
    const redR = this.priceToRadius(Math.max(expensiveLimit, cheapLimit), scaleMax);
    this.orbitR = { green: greenR, red: Math.max(redR, greenR + 6) };

    // Hover-tiedot
    this.hourInfo = {};
    hours.forEach(h => {
      if (h.price === null) return;
      this.hourInfo[h.target24h] = {
        price: h.price,
        slots: todaySlots.filter(p => p.startTime.getHours() === h.target24h)
      };
    });

    let svg = '';

    // 1. Rajojen hover-alueet (näkymättömät renkaat rajojen säteillä) ja pyrstötähdet, jotka merkitsevät rajat
    svg += `
      <circle cx="${cx}" cy="${cy}" r="${this.orbitR.green}" class="hit-area" data-limit="cheap" />
      <circle cx="${cx}" cy="${cy}" r="${this.orbitR.red}" class="hit-area" data-limit="expensive" />
    `;
    svg += this.cometMarkup('cmG', 'var(--color-cheap)');
    svg += this.cometMarkup('cmR', 'var(--color-expensive)');
    this._comets = null;   // elementit luodaan uudelleen -> haetaan viitteet uudelleen

    // 3. Tuntisäteet, hintanumerot ja kellonajat
    hours.forEach(h => {
      const angleRad = ((h.clockHour * 30 - 90) * Math.PI) / 180;
      const cos = Math.cos(angleRad), sin = Math.sin(angleRad);
      const isCurrent = h.target24h === currentHour;
      const opacity = isCurrent ? 1 : (h.target24h < currentHour ? 0.4 : 0.9);
      const price = h.price;

      if (price !== null) {
        let color = 'var(--color-cheap)';
        if (price >= expensiveLimit) color = 'var(--color-expensive)';
        else if (price >= cheapLimit) color = 'var(--color-moderate)';

        // Säteen pituus on suoraan hinnan mukainen (sama asteikko kuin kiertoradoilla)
        const end = Math.max(this.priceToRadius(price, scaleMax), this.RAY_START + 12);
        svg += `<line x1="${cx + this.RAY_START * cos}" y1="${cy + this.RAY_START * sin}" x2="${cx + end * cos}" y2="${cy + end * sin}"
                      stroke="${color}" stroke-width="${isCurrent ? 9 : 5}" stroke-linecap="round" opacity="${opacity}" />`;

        // Hintanumero säteen päässä
        const lr = end + 15;
        svg += `<text x="${cx + lr * cos}" y="${cy + lr * sin}" fill="${color}" font-size="11" font-family="var(--font-mono)"
                      font-weight="600" text-anchor="middle" dominant-baseline="central" opacity="${opacity}">${PriceUtil.fmt(price)}</text>`;
      }

      // Kellonaika ulkokehällä: isompi ja selkeämpi, kuluva tunti korostettu
      const hx = cx + this.HOUR_LABEL_R * cos;
      const hy = cy + this.HOUR_LABEL_R * sin;
      svg += `<text x="${hx}" y="${hy}" class="hour-label${isCurrent ? ' current' : ''}" text-anchor="middle" dominant-baseline="central">${h.target24h}</text>`;

      // Läpinäkyvä hover-/kosketusalue koko tunnin sektorille (säde keskipallosta kellonaikaan)
      svg += `<line x1="${cx + this.RAY_START * cos}" y1="${cy + this.RAY_START * sin}" x2="${cx + (this.HOUR_LABEL_R + 12) * cos}" y2="${cy + (this.HOUR_LABEL_R + 12) * sin}"
                    class="hit-area hit-wedge" data-hour="${h.target24h}" />`;
    });

    // 4. Kellonviisari: pallo yltää lähes kellonaikoihin
    const exactHours = (currentHour % 12) + (currentMinutes / 60);
    const handRad = ((exactHours * 30 - 90) * Math.PI) / 180;
    const hx2 = cx + this.HAND_R * Math.cos(handRad);
    const hy2 = cy + this.HAND_R * Math.sin(handRad);

    svg += `
      <line x1="${cx}" y1="${cy}" x2="${hx2}" y2="${hy2}" stroke="var(--accent-cyan)" class="clock-hand" />
      <circle cx="${hx2}" cy="${hy2}" r="6.5" fill="var(--accent-cyan)" class="hand-ball" />
    `;

    this.svg.innerHTML = svg;
  }
};
