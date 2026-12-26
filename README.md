# Pörssisähkö & Sää Dashboard

Moderni, minimalistinen ja reaaliaikainen seinätablettisovellus pörssisähkön hintojen ja sääennusteiden seurantaan.

## Ominaisuudet
- **Sunburst-kellotaulu:** 12 tunnin analoginen kellotaulu, jossa tuntihinnat visualisoituvat säteinä, tasatunteina ja numeerisina arvoina.
- **Hintaradat (Orbits):** Visuaaliset vihreät ja punaiset kiertoradat animoituine satelliitteineen auttavat hahmottamaan hinnan leikkauspisteet heti.
- **Laaja Dashboard:** Chart.js -hintakuvaajat ja Open-Meteo -sääennusteet.
- **Täysi automaatio:** Päivittää pörssihinnat 5 minuutin välein ja huomioi 15 minuutin varttihinnat.
- **iOS PWA & Kiosk:** Voidaan tallentaa kotinäyttöön täyden ruudun sovellukseksi ilman selaimen reunoja.

## Paikallinen kehitys
Koska sovellus on yhdessä `index.html`-tiedostossa, voit käynnistää sen paikallisesti millä tahansa staattisella palvelimella:

```bash
# Pythonilla:
python3 -m http.server 8080

# Tai Npx / Node:
npx serve .