# Linero Barbershop

Hemsida med bokning för Linero Barbershop, Vikingavägen 17E i Lund. Gränssnittet är på svenska.
Läs `design.md` innan du ändrar utseendet.

## Hur den är byggd
- Node 22.13 eller senare, inga paket. `npm start` startar servern, `npm test` kör testerna.
- `server.js`: webbserver och API. Startsidan fylls i med priser och öppettider ur databasen varje gång den hämtas, så admin är enda källan.
- `db.js`: SQLite (inbyggd i Node). `booking.js`: lediga tider och bokning. `stripe.js`: betalning.
- `public/index.html`, `public/css/tokens.css` (färger, typsnitt, mått), `public/css/linero.css`.
- `public/js/pole.js`: scenen på första skärmen. `site.js`: meny, filmer, bildrad. `boka.js`: bokningen.
- `public/admin.html`: bokningar, behandlingar, barberare, öppettider. Skyddad med lösenord (`ADMIN_PASSWORD`).

## Förhandsversionen
- `npm run forhandsvisning` bygger en statisk kopia i `docs/` för GitHub Pages. Där går bokningen i demoläge och inget sparas. Ändra aldrig i `docs/` för hand: bygg om.
- Den riktiga sidan med bokning och betalning behöver en Node-server.

## Regler
- "Vikingavägen" i klottret är vägen genom Linero. Skriv det som ett ord och utan husnummer. Adressen 17E står bara som kontaktuppgift.
- Scenen: stolpens fart har ett tak (`PACE`), ordet sprejas en gång, blåljuset är svagt, blinkar under tre gånger i sekunden och går över. Allt står stilla vid `prefers-reduced-motion` och när man trycker på Pausa rörelsen.
- Inga små etiketter över rubriker, inga spärrade versaler, inga rader med mittpunkter, inga tankstreck i texten.
- Rubrikerna är i penselskriften Mr Dafoe. Ingen gotisk skrift: ägaren har sagt nej till den.
- Bakgrundsbilden och det mörka temat slås på med `data-bakgrund="vaggen"` på `<html>`.
- Inga färger utanför `tokens.css`. Inga inline-stilar: sidan har en strikt Content-Security-Policy.
- Kunder kan inte avboka själva. Betalning sker vid bokning när Stripe-nycklarna är satta, annars i salongen.
- Lägg aldrig nycklar eller lösenord i repot.
- Commit och push bara när ägaren ber om det.
