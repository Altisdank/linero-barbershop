# Linero Barbershop

Hemsida med bokning och betalning vid bokning. Kräver Node 22.13 eller senare. Inga paket behöver installeras.

## Starta
    ADMIN_PASSWORD=ditt-lösen npm start

Öppna http://localhost:3000. Admin finns på /admin (användare `admin`).

## Betalning: tre lägen
Sidan väljer själv läge efter vad som är inställt.

1. **I salongen** (från början). Kunden bokar och betalar på plats.
2. **Swish till salongens nummer.** Skriv numret under Betalning i admin. Efter bokningen får kunden numret, beloppet och meddelandet "Bokning" och bokningens nummer, en knapp som öppnar Swish med allt ifyllt (mobil) och en QR-kod (dator). Pengarna går rakt till salongens Swish. Hemsidan kan inte se om pengarna har kommit: salongen tittar i sin Swish och trycker Markera betald på bokningen, eller Avboka om inget kommer.
3. **Kort, Klarna och Swish via Stripe**, med automatisk avprickning. Sätt nycklarna nedan, så går Stripe före Swish-numret. Tiden hålls i 35 minuter medan kunden betalar. Obetalda och avbrutna bokningar släpper tiden. Återbetalning görs i Stripes dashboard.

        STRIPE_SECRET_KEY=sk_live_...  STRIPE_WEBHOOK_SECRET=whsec_...  BASE_URL=https://www.linerobarbershop.se

   Skapa ett Stripe-konto, slå på Klarna och Swish under Settings, Payment methods, och skapa en webhook mot `BASE_URL/api/stripe/webhook` med händelserna `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` och `checkout.session.async_payment_failed`.

Automatisk avprickning av Swish utan Stripe kräver Swish Handel: ett avtal med salongens bank och ett certifikat. Det är inte inbyggt.

## Lägga upp sidan på riktigt
Bokningen behöver en server som kör Node och en mapp som finns kvar mellan omstarter. GitHub Pages räcker inte: där går bara förhandsversionen, som inte sparar något.

Sätt de här på webbhotellet:

| Inställning | Vad den gör |
|---|---|
| `ADMIN_PASSWORD` | Lösenordet till `/admin` (användare `admin`). Utan det går admin bara att nå från samma dator. |
| `DATA_DIR` | Mappen som finns kvar. Där hamnar databasen och galleriets bilder. |
| `TRUST_PROXY=1` | Sätts när webbhotellet har en proxy framför (det vanliga), så att spärren mot massbokning ser rätt adress. |
| `PORT` | Sätts oftast av webbhotellet. |

`Dockerfile` finns för webbhotell som bygger från en sådan. `/api/health` svarar när sidan lever.

Domänen: `www.linerobarbershop.se` pekar idag (DNS hos simply.com) på en GitHub Pages-sida. När den nya sidan är uppe ändras den posten till webbhotellets adress.

Skydd som är inbyggda: högst sex bokningsförsök per adress på tio minuter, högst tre kommande tider per telefonnummer, och ingen dubbelbokning.

## Byta bilder och klipp på klippningar
Enklast är adminsidan (`/admin`, avsnittet Bilder och klipp): ladda upp, skriv en beskrivning, flytta med Tidigare och Senare, ta bort. Det syns direkt på hemsidan.

Det går också att göra direkt i mappen `public/galleri/`:
- Lägg en bild (jpg, png, webp) eller ett kort klipp (mp4, webm) i mappen, så kommer den med, sist i raden.
- Ordning och beskrivningar står i `public/galleri/galleri.json`. En rad per fil, överst visas först.
- Ta bort en bild genom att ta bort filen.
- Stående format (4:5) passar bäst. Håll bilder under 1 MB och klipp under 10 sekunder, så laddar sidan snabbt.
- Förhandsversionen på GitHub Pages byggs inte om av sig själv: kör `npm run forhandsvisning` efter en ändring och pusha.

På ett webbhotell sätts `GALLERY_DIR` till en mapp som finns kvar mellan omstarter, annars försvinner uppladdade bilder.

## Ändra innehåll
- Priser, behandlingar, barberare och öppettider: i admin. Hemsidan visar det som står där.
- Byt "Stol 1" och "Stol 2" till barberarnas namn, så får kunden välja barberare.
- Swish-numret: i admin under Betalning.
- Bilder: `public/img`. Filmer: `public/media`.

## Bra att veta
- Bokningarna sparas i filen `barber.db`. Webbhotellet måste ha lagring som finns kvar mellan omstarter.
- Filmerna är beskurna skärminspelningar från Instagram. Originalfilerna ger bättre skärpa.
- `/?scen=6000` hoppar sex sekunder in i scenen på första skärmen, för granskning.
- Gamla sidans undersidor (`/fade.html` med flera) skickas vidare till prislistan.

Test: `npm test`. Designen beskrivs i `design.md`.
