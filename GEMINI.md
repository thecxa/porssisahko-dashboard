# Pörssisähkö & Sää Dashboard — Arkkitehtuuri ja Kehityssäännöt

Tämä projekti on seinätabletille (iPad/Android) ja työpöydälle optimoitu, yhden tiedoston (Single-File) reaaliaikainen pörssisähkön ja sään seurantasovellus.

## 1. Tekninen arkkitehtuuri
- **Yksi tiedosto:** Kaikki HTML-, CSS- ja JavaScript-koodi pidetään suoraan tiedostossa `index.html`. Ulkoisia node-moduuleita, kääntäjiä (build step) tai erillisiä bundle-vaiheita ei käytetä.
- **Riippuvuudet (CDN):**
  - Chart.js (kaaviot laajassa näkymässä)
  - Google Fonts (Inter- ja Roboto Mono -fontit)
- **Käyttöympäristö:** Cloudflare Pages (staattinen hosting), seinätabletti jatkuvassa kiosk-tilassa (iOS PWA / Android Fullscreen).

## 2. Päänäkymät
1. **☀️ Sunburst -kellotaulunäkymä (Oletus):**
   - 12 tunnin perinteinen analoginen kellotaulu (12 ylhäällä, 3 oikealla, 6 alhaalla, 9 vasemmalla).
   - Tuntikohtaiset hintapylväät/säteet, joiden pituus ja väri reflektoivat sähkön hintaa.
   - Tasatuntimerkinnät (`12:00`, `13:00`, `14:00`...) sekä tuntihinnat numeroina.
   - Kaksi läpikuultavaa kiertorataa (Orbit):
     - Sisempi vihertävä rata = Halvan hinnan yläraja (asetuksista).
     - Ulompi punertava rata = Kalliin hinnan alaraja (asetuksista).
     - Molemmilla radoilla kiertää oma animoitu satelliitti.
   - Kellonviisari: Vahva, hehkuva viisari, joka ulottuu punaisen kiertoradan yli ja osoittaa reaaliajassa tarkkaa minuuttiaikaa.
   - Keskuspallo: Näyttää kuluvan hetken pörssihinnan (snt/kWh), varttitiedon, trendinuolen ja suunta-arvion kellonaikoineen.

2. **📊 Dashboard -näkymä:**
   - Kattavat Chart.js -graafit: 24h/48h pörssisähkön hintahistoria ja -ennuste sekä lämpötila- ja sääkäyrät.
   - Tilastolaatikot: Vuorokauden alin, ylin ja keskihinta sekä seuraavan päivän tiedot.

## 3. Rajapinnat (API)
- **Pörssisähkön hinta:**
  1. Ensisijainen: `https://api.spot-hinta.fi/TodayAndDayForward` (CORS-vapaa JSON).
  2. Toissijainen / varayhteys: `https://api.porssisahko.net/v1/latest-prices.json` (tarvittaessa AllOrigins-proxyn kautta).
  3. Vikasietoisuus: Jos yhteys katkeaa, käytetään determinististä fallback-dataa (ei satunnaislukuja, jotta hinta pysyy samana saman tunnin ajan).
- **Säätiedot:** Open-Meteo API (`https://api.open-meteo.com/v1/forecast`), parametreina Helsinki tai käyttäjän koordinaatit.
- **Päivityssyklit:**
  - Hintadata noudetaan taustalla 5 minuutin välein.
  - Kello ja varttihinta tarkistetaan minuutin välein ilman koko sivun latausta.
  - Huomisen hinnat julkaistaan Nord Poolissa n. klo 13:45–14:00, jolloin uusi data tulee automaattisesti mukaan.

## 4. Tyyli- ja värisäännöt
- **Teema:** Tumma tila oletuksena (`#0a0f1d`), taustalla laitteistokiihdytetty HTML5 Canvas -virtapiirianimaatio.
- **Hintavärit:**
  - Halpa ($< 8.0$ snt): Pastellivihreä (`#86efac` / `--color-green`)
  - Kohtuullinen ($8.0 - 15.0$ snt): Pastellikeltainen (`#fef08a` / `--color-yellow`)
  - Kallis ($> 15.0$ snt): Korallinpunainen (`#fca5a5` / `--color-red`)
- Käyttäjä voi muokata hintarajoja asetuspaneelista (⚙️), jolloin arvot tallentuvat selaimeen (`localStorage`).

## 5. Kehityssäännöt muokkauksille
- Älä poista tai riko yhtä tiedostoa (`index.html`) useammaksi tiedostoksi ilman käyttäjän pyyntöä.
- Älä lisää koodiin keinotekoisia demo-ajureita tai satunnaislukugeneraattoreita reaaliaikatilaan.
- Varmista aina, että koodi on mobiili- ja PWA-yhteensopiva (ei Safarin osoitepalkkiongelmia iOS:llä).