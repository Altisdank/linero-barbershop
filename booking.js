import crypto from 'node:crypto';
// Bokningslogik: tider räknas i minuter sedan midnatt, lokal salongstid.
export const SLOT_STEP = 15;       // minuter mellan möjliga starttider
export const MIN_LEAD_MIN = 30;    // tidigast bokning från nu
export const MAX_DAYS_AHEAD = 60;
export const MAX_PER_PHONE = 3;     // kommande tider per telefonnummer
// Det som betalas vid bokningen: depositionen om en är satt, annars hela priset.
export const amountDue = (priceSek, depositSek) => (depositSek > 0 ? Math.min(depositSek, priceSek) : priceSek);
export const SWISH_HOLD_MIN = 30;   // så länge hålls en tid som väntar på att salongen ser Swish-betalningen
export const HOLD_MIN = 35;         // hur länge en obetald bokning håller tiden (> Stripes 31 min)

export const pad = (n) => String(n).padStart(2, '0');
export const fmt = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}
export const weekdayOf = (dt) => (dt.getDay() + 6) % 7; // 0 = måndag

export function dateInRange(dateStr, now = new Date()) {
  const dt = parseDate(dateStr);
  if (!dt) return false;
  const t0 = parseDate(todayStr(now));
  const diff = Math.round((dt - t0) / 86400000);
  return diff >= 0 && diff <= MAX_DAYS_AHEAD;
}

/** Returnerar lediga starttider: [{ start_min, label, barber_ids: [...] }] */
export function availableSlots(db, { date, serviceId, barberId = null, now = new Date() }) {
  if (!dateInRange(date, now)) return [];
  const service = db.prepare('SELECT * FROM services WHERE id=? AND active=1').get(serviceId);
  if (!service) return [];
  const wd = weekdayOf(parseDate(date));
  if (service.weekdays_only && wd > 4) return [];
  const hours = db.prepare('SELECT * FROM hours WHERE weekday=?').get(wd);
  if (!hours || hours.closed) return [];
  const from = Math.max(hours.open_min, service.from_min ?? 0);   // t.ex. pensionärspris 10–13
  const before = service.to_min ?? Infinity;                      // sista starttid ligger före denna

  const barbers = barberId
    ? db.prepare('SELECT id FROM barbers WHERE id=? AND active=1').all(barberId)
    : db.prepare('SELECT id FROM barbers WHERE active=1 ORDER BY id').all();
  if (!barbers.length) return [];

  const booked = db.prepare(
    "SELECT barber_id, start_min, end_min FROM bookings WHERE date=? AND (status='confirmed' OR (status='pending' AND expires_at > ?))"
  ).all(date, now.getTime());

  const isToday = date === todayStr(now);
  const earliest = isToday ? now.getHours() * 60 + now.getMinutes() + MIN_LEAD_MIN : 0;

  const slots = [];
  for (let start = hours.open_min; start + service.duration_min <= hours.close_min; start += SLOT_STEP) {
    if (start < earliest || start < from || start >= before) continue;
    const end = start + service.duration_min;
    const free = barbers
      .filter((b) => !booked.some((x) => x.barber_id === b.id && x.start_min < end && x.end_min > start))
      .map((b) => b.id);
    if (free.length) slots.push({ start_min: start, label: fmt(start), barber_ids: free });
  }
  return slots;
}

/** Skapar bokning atomärt. Kastar Error med .code = 'TAKEN' | 'INVALID'. */
export function createBooking(db, { date, serviceId, barberId = null, startMin, name, phone, email, pending = false, payment = 'salong', holdMin = HOLD_MIN, depositSek = 0 }, now = new Date()) {
  const fail = (code, msg) => Object.assign(new Error(msg), { code });
  name = String(name || '').trim();
  phone = String(phone || '').trim();
  email = String(email || '').trim();
  if (name.length < 2 || name.length > 80) throw fail('INVALID', 'Ange ditt namn.');
  if (!/^[+\d][\d\s\-()]{5,19}$/.test(phone)) throw fail('INVALID', 'Ange ett giltigt telefonnummer.');
  if (email && (email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) throw fail('INVALID', 'Ogiltig e-postadress.');

  // Högst tre kommande tider per telefonnummer, så att ingen kan fylla kalendern.
  const digits = (v) => String(v).replace(/\D/g, '').replace(/^46/, '0');
  const mine = db.prepare("SELECT phone FROM bookings WHERE date >= ? AND (status='confirmed' OR (status='pending' AND expires_at > ?))").all(todayStr(now), now.getTime())
    .filter((r) => digits(r.phone) === digits(phone)).length;
  if (mine >= MAX_PER_PHONE) throw fail('INVALID', 'Du har redan tre bokade tider. Ring oss om du vill boka fler.');

  db.exec('BEGIN IMMEDIATE');
  try {
    const slots = availableSlots(db, { date, serviceId, barberId, now });
    const slot = slots.find((s) => s.start_min === startMin);
    if (!slot) throw fail('TAKEN', 'Tiden är tyvärr inte längre ledig. Välj en annan tid.');
    const chosen = barberId ? barberId : slot.barber_ids[0];
    const service = db.prepare('SELECT * FROM services WHERE id=?').get(serviceId);
    const token = crypto.randomBytes(16).toString('hex');
    const r = db.prepare(
      'INSERT INTO bookings (service_id, barber_id, date, start_min, end_min, name, phone, email, status, expires_at, token, payment, due_sek) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ).run(serviceId, chosen, date, startMin, startMin + service.duration_min, name, phone, email || null,
      pending ? 'pending' : 'confirmed', pending ? now.getTime() + holdMin * 60000 : null, token, payment, amountDue(service.price_sek, depositSek));
    db.exec('COMMIT');
    return db.prepare(`
      SELECT b.id, b.token, b.status, b.payment, b.paid, b.due_sek, b.expires_at, b.date, b.start_min, b.end_min, b.name, b.email, s.name AS service, s.id AS service_id, s.price_sek, br.name AS barber
      FROM bookings b JOIN services s ON s.id=b.service_id JOIN barbers br ON br.id=b.barber_id
      WHERE b.id=?`).get(Number(r.lastInsertRowid));
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}

export function getBooking(db, id) {
  return db.prepare(`
    SELECT b.id, b.token, b.status, b.payment, b.paid, b.due_sek, b.expires_at, b.date, b.start_min, b.end_min, b.name, b.email, b.stripe_session,
           s.name AS service, s.price_sek, br.name AS barber
    FROM bookings b JOIN services s ON s.id=b.service_id JOIN barbers br ON br.id=b.barber_id WHERE b.id=?`).get(id);
}

/** Bekräftar en betald bokning. Returnerar 'confirmed' | 'already' | 'conflict' | 'missing'. */
export function confirmBooking(db, id) {
  const bk = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
  if (!bk) return 'missing';
  if (bk.status === 'confirmed') return 'already';
  const clash = db.prepare(
    "SELECT 1 FROM bookings WHERE id<>? AND barber_id=? AND date=? AND status='confirmed' AND start_min<? AND end_min>?"
  ).get(id, bk.barber_id, bk.date, bk.end_min, bk.start_min);
  if (clash) return 'conflict'; // betald men tiden hann tas – kräver manuell återbetalning
  db.prepare("UPDATE bookings SET status='confirmed', expires_at=NULL, paid=1 WHERE id=?").run(id);
  return 'confirmed';
}

export const cancelPending = (db, id) =>
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=? AND status='pending'").run(id);
