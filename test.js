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
