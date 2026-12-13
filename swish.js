// Swish direkt till salongens nummer. Sidan hanterar inga pengar: kunden betalar i sin Swish-app,
// med nummer, belopp och meddelande ifyllda. Salongen ser betalningen i sin egen Swish och bockar av den i admin.
// (Automatisk avprickning kräver Swish Handel med certifikat från banken, eller Stripe.)

// Godkänner mobilnummer (07x, även skrivet +46 7x) och Swish Företag (123 xxx xx xx). Ger tio siffror eller null.
export function cleanSwishNumber(value) {
  let d = String(value || '').replace(/\D/g, '');
  if (/^467\d{8}$/.test(d)) d = '0' + d.slice(2);
  return /^(07\d{8}|123\d{7})$/.test(d) ? d : null;
}
export const prettySwishNumber = (d) => `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;

/** Det kunden behöver för att betala: text att läsa, QR-kodens innehåll och länken som öppnar Swish-appen. */
export function swishPayment(number, amountSek, message) {
  const data = { version: 1, payee: { value: number, editable: false }, amount: { value: amountSek, editable: false }, message: { value: message, editable: false } };
  return {
    number, pretty: prettySwishNumber(number), amount: amountSek, message,
    qr: `C${number};${amountSek};${message};0`,                         // sista siffran 0: inget fält går att ändra i appen
    link: `swish://payment?data=${encodeURIComponent(JSON.stringify(data))}`,
  };
}
