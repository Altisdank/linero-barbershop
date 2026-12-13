# Linero Barbershop: designriktning

Skriven 2026-12-13. Ny sida för linerobarbershop.se med bokning och betalning vid bokning.

## Vad sidan ska göra
Folk på Linero och i Lund ska se pris och öppettider direkt och kunna boka en tid. Huvudhandlingen är "Boka tid".

## Det som är Lineros eget
- Barberstolpen (finns i deras Instagram-profil och material).
- Väggmålningen i salongen: hela Linero målat, med Vikingavägen, husen, bussen och fotbollsplanen.
- De sexkantiga lysrören i taket.
- Loggan: svartvit, med rakkniv och sax.

## Riktning: stolpen på en klottrad vägg
- Första skärmen är en scen ritad med kod (WebGL, `public/js/pole.js`): en upplyst barberstolpe i glas och krom framför en mörk vägg. Salongens sexkantiga taklampor speglas i kromet.
- På väggen sprejas ordet "Vikingavägen" fram medan man tittar, i ett enda ord, med sprejdimma och rinningar. Ett svagt blåljus blinkar förbi en kort stund. Vikingavägen är vägen genom Linero, inte adressen.
- Scrollen vrider stolpens ränder. Farten har ett tak, så rörelsen är lugn hur fort man än scrollar.
- Resten av sidan växlar mellan svart och vitt, med mossgrönt för avsnittet om väggmålningen.

## Bakgrundsbilden genom hela sidan (tillagd 2026-12-13, på prov)
- Väggmålningens del med texten "VIKINGAVÄGEN", vägen, bussen och gatlyktorna ligger fast bakom alla avsnitt efter första skärmen. Bilden är ihopsydd av tolv bildrutor ur salongens film (`public/media/vikingavagen-bred.webp` och `-hog.webp`).
- De ljusa avsnitten blir mörka ovanpå bilden. Det görs med ett enda attribut: `data-bakgrund="vaggen"` på `<html>` i `public/index.html`. Tas attributet bort är sidan ljus som förut.

## Busungen och årstiderna (2026-12-13)
Ägarens idé: scenen har alltid en busunge som gör något busigt, och blåljuset får honom att springa. Scenen går runt utan skarv: väggen är tom och busungen utanför bild både i början och i slutet av varje varv.
- 1-25 december: en nisse går in från vänster, vänder sig mot väggen och sprejar "Vikingavägen" i röd färg. När ordet är färdigt börjar blåljuset blinka: han rycker till, tittar bakåt mot ljuset och springer ut till höger bakom stolpen. Ordet står kvar en stund, bleknar sedan bort fläckvis och rinner en aning, och så börjar det om (24 sekunder per varv). Det snöar över sidan.
- 26 december-6 januari: ordet står kvar hela tiden. En unge i luvtröja går in, tänder fyra raketer och springer när blåljuset kommer (17 sekunder per varv).
- Resten av året: en unge i luvtröja sprejar ordet i vit färg, med samma förlopp som nissen men utan snö.
- Figuren är ritad med kod, med lår och smalben, över- och underarmar och ett huvud som vrids för sig, så att han går, vänder sig och springer med hela kroppen.
- `/?tema=jul`, `nyar` eller `bus` visar ett tema oavsett datum. Datumen står i `season()` i `public/js/site.js`, förloppen i `story()` i `public/js/pole.js`.

## Logga-filmen (2026-12-13)
Salongens logga-film (`public/media/linero-logga.mp4`, 720x1280, 31,4 s med ljud, gjord för att gå runt sömlöst) ligger direkt efter första skärmen. Filen är oförändrad. Hur den beter sig står i `public/js/loggafilm.js`:
- Den går runt, startar tyst och spelas bara när den syns. Vid minskad rörelse visas stillbilden.
- Ljudet följer scrollen: 30 % av vald volym när avsnittet är en skärm bort, hela den valda volymen när det är mitt i bild. Filmen börjar strax innan den syns, så att musiken hinner tona in.
- På iPhone får en sida inte ändra en films volym, så ljudet går genom en volymratt i Web Audio.
- Musiken: ägaren behöver ha rätt att använda den på hemsidan.

## Bildraden (2026-12-13)
Den man har bläddrat till står i mitten och är störst, de andra är mindre och dämpade. Man bläddrar med pilknapparna, genom att dra, med piltangenterna eller genom att klicka på en bild. Ett klipp spelas bara när det står i mitten. Bilder och klipp ligger i `public/galleri/` och sköts från adminsidan (se README).

## Musiken i logga-filmen (ändrat 2026-12-13)
Ägaren vill att musiken är igång från början men låg, med en volymkontroll på loggan. Volymen börjar på 30 %, och reglaget höjer. Webbläsare släpper inte fram ljud förrän besökaren har rört sidan, så ljudet kommer vid första tryck eller klick var som helst, eller direkt där webbläsaren tillåter det. Valet (av, på, volym) sparas till nästa besök.

## Betalning (2026-12-13)
Ägarens krav: ingen tid ska gå att boka utan att kunden betalar hela priset eller en deposition, så att ingen kan boka upp kalendern och utebli. Se README för lägena (Stripe, Swish till numret med avprickning inom 30 minuter, annars stängt). Swish-formaten (QR-kodens text och `swish://`-länken) är hämtade ur öppen källkod (paketen swish-qr och swish_qr) och inte provade mot Swish-appen: prova med en riktig telefon innan sidan går skarpt.

## Skaparraden
"Skapad av AltisDank" står alltid i sidfoten, liten och dämpad. Den står i sidan, och `site.js` sätter tillbaka den om den tas bort eller göms. Den ska inte tas bort.

## Färger (står i `public/css/tokens.css`)
Svart och vitt från salongen, rött och blått från stolpen, mossgrönt och lyktgult från väggmålningen. Rött används bara för huvudknappen och sprejstrecket.

## Typsnitt (alla fria, OFL, filerna ligger i `public/fonts`)
- Great Vibes: stora rubriker och "Vikingavägen" i sidfoten. Kalligrafi ur Stencil-repot, vald av ägaren bland sex alternativ (bilden `visning/6-valj-rubrikfont.jpg`).
- Mr Dafoe: klottret på väggen och rubriken om väggmålningen. Penselskrift ur Stencil-repot.
- Aldrig gotisk skrift: ägaren har sagt nej till den.
- Familjen Grotesk: text, små rubriker och priser. Svenskt typsnitt.

## Upplägg
1. Första skärmen: rubrik, pris och öppettider, Boka tid och Ring, scenen med stolpen och busungen.
1b. Logga-filmen, med ljud som följer scrollen.
2. Priser: varje rad är en länk som väljer behandlingen i bokningen.
3. Klippningar: rad med salongens egna bilder.
4. Öppettider och adress, med filmen från luften in i salongen.
5. Väggmålningen: hela väggen på bild och närbilder på film.
6. Boka tid: behandling, dag, tid, uppgifter.
7. Frågor och svar: alltid utfällda.
8. Sidfot: "Vikingavägen" i stor penselskrift med ett sprejstreck.

## Avsteg från designsamlingens regler, och varför
- taste-skill säger att en "plats" (kafé, butik, salong) inte ska ha mörk första skärm, WebGL eller rörelse kopplad till scroll. Ägaren bad uttryckligen om rörliga delar, en renderad sak och graffiti, så det vinner.
- taste-skill vill inte ha gatunummer och riktigt telefonnummer (regeln är gjord för påhittade exempelsidor). Det här är en riktig salong, så adressen och numret står med.
- hallmark vill inte ha rent svart och vitt. Här är det ett val: Koenigsegg-svart och salongens vita väggar.
- hallmark vill ha en stämpelkommentar först i CSS-filen. Den hör till hallmarks eget arbetsflöde och finns inte här.

## Antaganden som ägaren behöver bekräfta
- Öppettider: Instagram säger alla dagar 10-19, gamla hemsidan mån-fre 10-18 och lör 10-16. Sidan använder Instagram.
- Hur lång tid varje behandling tar (30, 45, 20, 30, 30 minuter).
- Antal stolar: två.
- Rakning har inget pris på gamla sidan och går därför inte att boka.
