# Linero Barbershop

Hemsida med bokning och betalning vid bokning. Kräver Node 22.13 eller senare. Inga paket behöver installeras.

## Starta
    ADMIN_PASSWORD=ditt-lösen npm start

Öppna http://localhost:3000. Admin finns på /admin (användare `admin`).

## Betalning vid bokning (Stripe: kort, Klarna, Swish)
    ADMIN_PASSWORD=ditt-lösen \
    STRIPE_SECRET_KEY=sk_live_... \
    STRIPE_WEBHOOK_SECRET=whsec_... \
    BASE_URL=https://www.linerobarbershop.se \
    npm start

1. Skapa ett Stripe-konto och slå på Klarna och Swish under Settings, Payment methods.
2. Skapa en webhook mot `BASE_URL/api/stripe/webhook` med händelserna `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` och `checkout.session.async_payment_failed`.
3. Utan nycklarna står det "Du betalar i salongen" och bokningen bekräftas direkt.

Tiden hålls i 35 minuter medan kunden betalar. Obetalda och avbrutna bokningar släpper tiden. Återbetalning görs i Stripes dashboard.

## Ändra innehåll
- Priser, behandlingar, barberare och öppettider: i admin. Hemsidan visar det som står där.
- Byt "Stol 1" och "Stol 2" till barberarnas namn, så får kunden välja barberare.
- Bilder: `public/img`. Filmer: `public/media`.

## Bra att veta
- Bokningarna sparas i filen `barber.db`. Webbhotellet måste ha lagring som finns kvar mellan omstarter.
- Filmerna är beskurna skärminspelningar från Instagram. Originalfilerna ger bättre skärpa.
- `/?scen=6000` hoppar sex sekunder in i scenen på första skärmen, för granskning.
- Gamla sidans undersidor (`/fade.html` med flera) skickas vidare till prislistan.

Test: `npm test`. Designen beskrivs i `design.md`.
