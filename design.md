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

## Färger (står i `public/css/tokens.css`)
Svart och vitt från salongen, rött och blått från stolpen, mossgrönt och lyktgult från väggmålningen. Rött används bara för huvudknappen och sprejstrecket.

## Typsnitt (alla fria, OFL, filerna ligger i `public/fonts`)
- Grenze Gotisch: stora rubriker, priser och "Vikingavägen" i sidfoten. Gotisk Chicano-skrift ur Stencil-repot. (Först var rubrikerna i Besley. Byt tillbaka med `--rubrik` i `tokens.css`.)
- Familjen Grotesk: text. Svenskt typsnitt.
- Mr Dafoe: klottret och rubriken om väggmålningen. Penselskrift i Chicano-stil, hämtad ur Stencil-repot.

## Upplägg
1. Första skärmen: rubrik, pris och öppettider, Boka tid och Ring, scenen med stolpen.
2. Priser: varje rad är en länk som väljer behandlingen i bokningen.
3. Klippningar: rad med salongens egna bilder.
4. Öppettider och adress, med filmen från luften in i salongen.
5. Väggmålningen: hela väggen på bild och närbilder på film.
6. Boka tid: behandling, dag, tid, uppgifter.
7. Frågor och svar: alltid utfällda.
8. Sidfot: "Vikingavägen" i gotisk skrift med ett sprejstreck.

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
