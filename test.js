import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from './db.js';
import { availableSlots, createBooking, todayStr } from './booking.js';

const db = openDb(':memory:');
const base = new Date(); base.setDate(base.getDate() + 1);
const date = todayStr(base);
const now = new Date(); const cust = { name: 'Test Testsson', phone: '070-123 45 67' };

const slots = availableSlots(db, { date, serviceId: 1, now });
assert.ok(slots.length > 0, 'borde finnas tider');
assert.equal(slots[0].barber_ids.length, 2);

// Två barberare = två bokningar på samma tid funkar, den tredje nekas
const t = slots[0].start_min;
createBooking(db, { date, serviceId: 1, startMin: t, ...cust }, now);
createBooking(db, { date, serviceId: 1, startMin: t, ...cust }, now);
assert.throws(() => createBooking(db, { date, serviceId: 1, startMin: t, ...cust }, now), { code: 'TAKEN' });

// Överlappande tid (t+15 med 30 min behandling) ska också vara upptagen
assert.ok(!availableSlots(db, { date, serviceId: 1, now }).some((s) => s.start_min === t + 15));
// Specifik barberare
assert.ok(availableSlots(db, { date, serviceId: 1, barberId: 1, now }).every((s) => s.start_min !== t));
// Stängd dag ger inga tider
db.prepare('UPDATE hours SET closed=1 WHERE weekday=6').run();
const sun = new Date(base); while (sun.getDay() !== 0) sun.setDate(sun.getDate() + 1);
assert.deepEqual(availableSlots(db, { date: todayStr(sun), serviceId: 1, now }), []);
db.prepare('UPDATE hours SET closed=0 WHERE weekday=6').run();
// Dåliga indata
assert.throws(() => createBooking(db, { date, serviceId: 1, startMin: t + 60, name: 'X', phone: '123' }, now), { code: 'INVALID' });
assert.deepEqual(availableSlots(db, { date: '2020-01-01', serviceId: 1, now }), []);
assert.deepEqual(availableSlots(db, { date: 'nonsense', serviceId: 1, now }), []);
console.log('Alla tester gick igenom');

// Pensionärspriset gäller bara vardagar 10–13
{
  const db2 = openDb(':memory:');
  const pens = db2.prepare("SELECT id FROM services WHERE name='Pensionär'").get().id;
  const day = new Date(); day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);       // en vardag
  const s = availableSlots(db2, { date: todayStr(day), serviceId: pens, now: new Date() });
  assert.ok(s.length > 0 && s.every((x) => x.start_min >= 600 && x.start_min < 780), 'pensionär: bara 10–13');
  const sat = new Date(day); while (sat.getDay() !== 6) sat.setDate(sat.getDate() + 1);
  assert.deepEqual(availableSlots(db2, { date: todayStr(sat), serviceId: pens, now: new Date() }), [], 'pensionär: inte lördag');
  // Söndag är öppen hos Linero
  const sun2 = new Date(day); while (sun2.getDay() !== 0) sun2.setDate(sun2.getDate() + 1);
  assert.ok(availableSlots(db2, { date: todayStr(sun2), serviceId: 1, now: new Date() }).length > 0, 'söndag öppet');
  console.log('Fönstertester gick igenom');
}

// Galleriet: lista, uppladdning och borttagning
{
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const { listGallery, saveGallery, addToGallery, removeFromGallery } = await import('./gallery.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galleri-'));
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(40)]);
  assert.deepEqual(listGallery(dir), []);
  assert.equal(addToGallery(dir, 'Skin Fade åäö.JPG', jpg), 'skin-fade-aao.jpg');
  assert.equal(addToGallery(dir, 'skin fade åäö.jpg', jpg), 'skin-fade-aao-2.jpg', 'samma namn får ett nummer');
  assert.equal(addToGallery(dir, 'klipp.mp4', mp4), 'klipp.mp4');
  assert.deepEqual(listGallery(dir).map((g) => g.typ + ':' + g.fil), ['film:klipp.mp4', 'bild:skin-fade-aao-2.jpg', 'bild:skin-fade-aao.jpg'], 'nytt först');
  assert.throws(() => addToGallery(dir, 'virus.exe', jpg), { code: 'INVALID' });
  assert.throws(() => addToGallery(dir, 'falsk.jpg', Buffer.from('<script>alert(1)</script>....')), { code: 'INVALID' }, 'innehållet måste stämma med ändelsen');
  assert.throws(() => addToGallery(dir, '../../ute.jpg', Buffer.alloc(9 * 1024 * 1024, 1)), { code: 'INVALID' }, 'för stor bild');
  assert.equal(addToGallery(dir, '../../ute.jpg', jpg), 'ute.jpg', 'sökvägar i namnet tas bort');
  assert.ok(fs.existsSync(path.join(dir, 'ute.jpg')));
  fs.writeFileSync(path.join(dir, '03-egen-bild.webp'), Buffer.concat([Buffer.from('RIFF0000WEBP'), Buffer.alloc(20)]));   // lagd direkt i mappen
  const all = listGallery(dir);
  assert.equal(all[all.length - 1].fil, '03-egen-bild.webp'); assert.equal(all[all.length - 1].text, 'Egen bild');
  saveGallery(dir, [{ fil: 'klipp.mp4', text: 'Fade på en minut' }, { fil: 'finns-inte.jpg', text: 'x' }]);
  assert.equal(listGallery(dir)[0].text, 'Fade på en minut'); assert.equal(listGallery(dir).length, 5, 'filer utanför listan kommer med ändå');
  assert.equal(removeFromGallery(dir, '../klipp.mp4'), true); assert.equal(removeFromGallery(dir, 'klipp.mp4'), false);
  assert.equal(listGallery(dir).length, 4);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Galleritester gick igenom');
}

// Swish: nummer, QR-innehåll och länk
{
  const { cleanSwishNumber, prettySwishNumber, swishPayment } = await import('./swish.js');
  assert.equal(cleanSwishNumber('123 456 78 90'), '1234567890');
  assert.equal(cleanSwishNumber('070-123 45 67'), '0701234567');
  assert.equal(cleanSwishNumber('+46 70 123 45 67'), '0701234567');
  for (const bad of ['', '12345', '0812345678', '123456789012', 'abc']) assert.equal(cleanSwishNumber(bad), null, bad);
  assert.equal(prettySwishNumber('1234567890'), '123 456 78 90');
  const p = swishPayment('1234567890', 200, 'Bokning 42');
  assert.equal(p.qr, 'C1234567890;200;Bokning 42;0');
  const data = JSON.parse(decodeURIComponent(p.link.replace('swish://payment?data=', '')));
  assert.deepEqual(data, { version: 1, payee: { value: '1234567890', editable: false }, amount: { value: 200, editable: false }, message: { value: 'Bokning 42', editable: false } });
  console.log('Swishtester gick igenom');
}

// Högst tre kommande tider per telefonnummer, hur numret än skrivs
{
  const db3 = openDb(':memory:');
  const day = new Date(); day.setDate(day.getDate() + 2);
  const date = todayStr(day), who = { name: 'Test Testsson' };
  createBooking(db3, { date, serviceId: 1, startMin: 600, phone: '070-123 45 67', ...who });
  createBooking(db3, { date, serviceId: 1, startMin: 660, phone: '0701234567', ...who });
  createBooking(db3, { date, serviceId: 1, startMin: 720, phone: '+46 70 123 45 67', ...who, payment: 'swish' });
  assert.throws(() => createBooking(db3, { date, serviceId: 1, startMin: 780, phone: '070 123 45 67', ...who }), { code: 'INVALID' });
  const row = db3.prepare("SELECT payment, paid FROM bookings WHERE payment='swish'").get();
  assert.deepEqual({ ...row }, { payment: 'swish', paid: 0 });
  assert.equal(createBooking(db3, { date, serviceId: 1, startMin: 780, phone: '070 999 99 99', ...who }).status, 'confirmed', 'ett annat nummer går bra');
  console.log('Spärrtester gick igenom');
}

// Deposition, och en tid som väntar på Swish
{
  const { amountDue, confirmBooking, SWISH_HOLD_MIN } = await import('./booking.js');
  assert.equal(amountDue(200, 0), 200, 'ingen deposition: hela priset');
  assert.equal(amountDue(200, 100), 100);
  assert.equal(amountDue(160, 500), 160, 'depositionen blir aldrig högre än priset');
  const db4 = openDb(':memory:');
  const day = new Date(); day.setDate(day.getDate() + 3);
  const date = todayStr(day), now = new Date();
  const wait = createBooking(db4, { date, serviceId: 1, barberId: 1, startMin: 600, name: 'Vera Väntar', phone: '0705555555', pending: true, payment: 'swish', holdMin: SWISH_HOLD_MIN, depositSek: 100 }, now);
  assert.equal(wait.status, 'pending'); assert.equal(wait.due_sek, 100);
  assert.ok(!availableSlots(db4, { date, serviceId: 1, barberId: 1, now }).some((s) => s.start_min === 600), 'tiden hålls medan kunden swishar');
  const later = new Date(now.getTime() + (SWISH_HOLD_MIN + 1) * 60000);
  assert.ok(availableSlots(db4, { date, serviceId: 1, barberId: 1, now: later }).some((s) => s.start_min === 600), 'obetald tid släpps efter 30 minuter');
  assert.equal(confirmBooking(db4, wait.id), 'confirmed');
  assert.deepEqual({ ...db4.prepare('SELECT status, paid FROM bookings WHERE id=?').get(wait.id) }, { status: 'confirmed', paid: 1 });
  // släppt tid som någon annan hann ta: salongen får veta det i stället för en dubbelbokning
  const lost = createBooking(db4, { date, serviceId: 1, barberId: 1, startMin: 720, name: 'Sena Sara', phone: '0706666666', pending: true, payment: 'swish', holdMin: SWISH_HOLD_MIN }, now);
  createBooking(db4, { date, serviceId: 1, barberId: 1, startMin: 720, name: 'Snabba Sven', phone: '0707777777' }, later);
  assert.equal(confirmBooking(db4, lost.id), 'conflict');
  console.log('Depositionstester gick igenom');
}

// Bokningen kan vara avstängd: då finns ingen bokning på sidan, bara telefon, och priserna är inga länkar.
{
  process.env.DB_FILE = ':memory:';
  const { renderIndex } = await import('./server.js');
  const off = renderIndex();
  assert.ok(!off.includes('id="boka"') && !off.includes('href="#boka"') && !off.includes('data-service'), 'ingen bokning ska synas när den är avstängd');
  assert.ok(off.includes('Ring och boka') && off.includes('class="price__row"'));
  assert.ok(!/OM_BOKNING|ANNARS|SLUT-->/.test(off), 'inga märken får bli kvar i sidan');
  const on = renderIndex({ booking: true });
  assert.ok(on.includes('id="boka"') && on.includes('data-service="1"') && !on.includes('Ring och boka'));
  assert.ok(!/OM_BOKNING|ANNARS|SLUT-->/.test(on));
  assert.ok(!off.includes('id="ljud"') && !off.includes('id="volym"'), 'inga ljudreglage');
  console.log('Avstängningstester gick igenom');
}
