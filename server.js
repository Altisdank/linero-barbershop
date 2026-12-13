process.env.TZ ||= 'Europe/Stockholm'; // salongens tid, före all datumhantering
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { availableSlots, createBooking, confirmBooking, cancelPending, getBooking, fmt, todayStr, amountDue, SWISH_HOLD_MIN } from './booking.js';
import { paymentsEnabled, createCheckoutSession, retrieveSession, verifyWebhook } from './stripe.js';
import { listGallery, saveGallery, addToGallery, removeFromGallery, MAX_FILM } from './gallery.js';
import { cleanSwishNumber, swishPayment } from './swish.js';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dir, 'public');
// Galleriets mapp. På ett webbhotell pekas den mot lagring som finns kvar mellan omstarter.
const GALLERY = path.resolve(process.env.GALLERY_DIR || (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'galleri') : path.join(PUBLIC, 'galleri')));
// Första starten med en egen datamapp: börja med bilderna som följer med sidan.
if (GALLERY !== path.join(PUBLIC, 'galleri') && !fs.existsSync(GALLERY)) fs.cpSync(path.join(PUBLIC, 'galleri'), GALLERY, { recursive: true });
const PORT = Number(process.env.PORT || 3000);
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin';
const db = openDb();

const setting = (key) => db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value ?? '';
const saveSetting = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
// Ingen tid bokas utan betalning. Kort (Stripe) när nycklarna är satta, annars Swish till salongens nummer om det är inlagt.
// Finns ingetdera är bokningen på nätet stängd. ALLOW_UNPAID=1 släpper igenom obetalda bokningar, bara för provkörning.
const payMode = () => (paymentsEnabled() ? 'kort' : cleanSwishNumber(setting('swish_number')) ? 'swish' : process.env.ALLOW_UNPAID ? 'salong' : 'stangd');
// Bokningen på hemsidan kan stängas av helt (admin, Betalning). Då visas ingen bokning, bara telefon och drop-in.
const bookingOn = () => setting('booking_on') === '1';
const deposit = () => Math.max(0, Number.parseInt(setting('deposit_sek'), 10) || 0);

// Enkel spärr mot att någon fyller kalendern: högst sex bokningsförsök per adress på tio minuter.
const attempts = new Map();
const clientAddress = (req) => (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '';
function tooMany(req) {
  const now = Date.now(), key = clientAddress(req), recent = (attempts.get(key) || []).filter((t) => now - t < 600_000);
  recent.push(now); attempts.set(key, recent);
  if (attempts.size > 5000) for (const [k, v] of attempts) if (!v.some((t) => now - t < 600_000)) attempts.delete(k);
  return recent.length > 6;
}

const MIME = { '.webm': 'video/webm', '.jpeg': 'image/jpeg', '.json': 'application/json; charset=utf-8', '.mp4': 'video/mp4', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };

const send = (res, code, body, headers = {}) => {
  if (res.headersSent) return;
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
};

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 20_000) { reject(Object.assign(new Error('För stor'), { code: 'INVALID' })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch { reject(Object.assign(new Error('Ogiltig JSON'), { code: 'INVALID' })); } });
    req.on('error', reject);
  });
}

function readBuffer(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Filen är för stor.'), { code: 'INVALID' })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1_000_000) { reject(new Error('För stor')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const view = (b) => ({ id: b.id, status: b.status, payment: b.payment, paid: !!b.paid, due: b.due_sek ?? b.price_sek, rest: b.price_sek - (b.due_sek ?? b.price_sek), date: b.date, service: b.service, barber: b.barber, price_sek: b.price_sek, start: fmt(b.start_min), end: fmt(b.end_min) });

function isAdmin(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const [u, ...p] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
  // Standardlösenordet duger bara på den egna datorn. På nätet måste ADMIN_PASSWORD vara satt.
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'];
  if (ADMIN_PASSWORD === 'admin' && !local) return false;
  return crypto.timingSafeEqual(hash(u), hash(ADMIN_USER)) && crypto.timingSafeEqual(hash(p.join(':')), hash(ADMIN_PASSWORD));
}

const int = (v) => (Number.isInteger(Number(v)) && v !== '' && v !== null ? Number(v) : NaN);

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  const q = url.searchParams;

  // ---------- Publikt ----------
  if (route === 'GET /api/health') return send(res, 200, { ok: true });   // webbhotellets koll att sidan lever
  if (route === 'GET /api/info') {
    const barbers = db.prepare('SELECT id, name FROM barbers WHERE active=1 ORDER BY id').all();
    const named = barbers.filter((b) => !/^Stol \d+$/.test(b.name));   // platshållarnamn visas inte för kunden
    const now = new Date();
    return send(res, 200, {
      services: db.prepare('SELECT id, name, duration_min, price_sek, note, weekdays_only, from_min, to_min FROM services WHERE active=1 ORDER BY id').all(),
      barbers: named.length === barbers.length && barbers.length > 1 ? barbers : [],
      hours: db.prepare('SELECT weekday, open_min, close_min, closed FROM hours ORDER BY weekday').all(),
      today: todayStr(now),
      now: { weekday: (now.getDay() + 6) % 7, min: now.getHours() * 60 + now.getMinutes() },
      payOnline: paymentsEnabled(),
      pay: payMode(),
      deposit_sek: deposit(),
      booking: bookingOn(),
    });
  }
  if (route === 'GET /api/slots') {
    const barberId = q.get('barber') ? int(q.get('barber')) : null;
    const slots = availableSlots(db, { date: q.get('date'), serviceId: int(q.get('service')), barberId });
    return send(res, 200, slots.map(({ start_min, label }) => ({ start_min, label })));
  }
  if (route === 'POST /api/bookings') {
    if (!bookingOn()) return send(res, 503, { error: 'Bokningen på nätet är avstängd. Ring 076 266 75 50 så bokar vi din tid.' });
    if (tooMany(req)) return send(res, 429, { error: 'För många bokningar på kort tid. Vänta en stund eller ring 076 266 75 50.' });
    const b = await readJson(req);
    const pay = payMode();
    if (pay === 'stangd') return send(res, 503, { error: 'Bokningen på nätet är inte öppen än. Ring 076 266 75 50 så bokar vi din tid.' });
    const booking = createBooking(db, {
      date: b.date, serviceId: int(b.serviceId), barberId: b.barberId ? int(b.barberId) : null,
      startMin: int(b.startMin), name: b.name, phone: b.phone, email: b.email,
      pending: pay !== 'salong', payment: pay, depositSek: deposit(), holdMin: pay === 'swish' ? SWISH_HOLD_MIN : undefined,
    });
    if (pay === 'salong') return send(res, 201, view(booking));
    if (pay === 'swish') {
      // Tiden hålls medan kunden swishar. Den är bokad först när salongen har sett betalningen och prickat av den.
      return send(res, 201, { ...view(booking), hold_min: SWISH_HOLD_MIN, swish: swishPayment(cleanSwishNumber(setting('swish_number')), booking.due_sek, `Bokning ${booking.id}`) });
    }
    try {
      const session = await createCheckoutSession({
        bookingId: booking.id, token: booking.token,
        serviceName: `${booking.due_sek < booking.price_sek ? 'Deposition, ' : ''}${booking.service}, ${booking.date} ${fmt(booking.start_min)}`,
        priceSek: booking.due_sek, email: booking.email,
      });
      db.prepare('UPDATE bookings SET stripe_session=? WHERE id=?').run(session.id, booking.id);
      return send(res, 201, { ...view(booking), checkout_url: session.url });
    } catch (e) {
      console.error('Stripe:', e.message);
      cancelPending(db, booking.id); // släpp tiden direkt
      return send(res, 502, { error: 'Betalningen kunde inte startas. Försök igen om en stund.' });
    }
  }
  // Kunden landar här efter Stripe. Vi frågar Stripe själva, så det funkar även om webhooken är sen.
  if (route === 'GET /api/bookings/status') {
    const bk = getBooking(db, int(q.get('id')));
    const tok = String(q.get('token') || '');
    if (!bk || !bk.token || tok.length !== bk.token.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(bk.token))) return send(res, 404, { error: 'Hittades inte' });
    if (bk.status === 'pending' && bk.stripe_session && paymentsEnabled()) {
      try {
        const sess = await retrieveSession(bk.stripe_session);
        if (sess.payment_status === 'paid') confirmBooking(db, bk.id);
      } catch (e) { console.error('Stripe:', e.message); }
    }
    return send(res, 200, view(getBooking(db, bk.id)));
  }
  if (route === 'POST /api/stripe/webhook') {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return send(res, 503, { error: 'Webhook inte konfigurerad' });
    let ev;
    try { ev = verifyWebhook(await readRaw(req), req.headers['stripe-signature'], secret); }
    catch (e) { return send(res, 400, { error: e.message }); }
    const obj = ev.data?.object; const id = Number(obj?.metadata?.booking_id);
    if (id) {
      if ((ev.type === 'checkout.session.completed' && obj.payment_status === 'paid') || ev.type === 'checkout.session.async_payment_succeeded') {
        const r = confirmBooking(db, id);
        if (r === 'conflict') console.error(`ÅTERBETALNING KRÄVS: bokning ${id} betald men tiden är redan tagen (session ${obj.id})`);
      } else if (ev.type === 'checkout.session.expired' || ev.type === 'checkout.session.async_payment_failed') {
        cancelPending(db, id);
      }
    }
    return send(res, 200, { received: true });
  }

  // ---------- Admin ----------
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return send(res, 401, { error: 'Inte inloggad' }, { 'WWW-Authenticate': 'Basic realm="Admin"' });

    if (route === 'GET /api/admin/bookings') {
      const from = q.get('from') || todayStr();
      const rows = db.prepare(`
        SELECT b.id, b.date, b.start_min, b.end_min, b.name, b.phone, b.email, b.status, b.payment, b.paid, b.due_sek, b.expires_at,
               s.name AS service, s.price_sek, br.name AS barber
        FROM bookings b JOIN services s ON s.id=b.service_id JOIN barbers br ON br.id=b.barber_id
        WHERE b.date >= ? AND (b.status <> 'pending' OR (b.payment = 'swish' AND b.expires_at > ?)) ORDER BY b.date, b.start_min`).all(from, Date.now());
      return send(res, 200, rows.map((r) => ({ ...r, start: fmt(r.start_min), end: fmt(r.end_min) })));
    }
    let m;
    if ((m = url.pathname.match(/^\/api\/admin\/bookings\/(\d+)\/cancel$/)) && req.method === 'POST') {
      db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(Number(m[1]));
      return send(res, 200, { ok: true });
    }
    if ((m = url.pathname.match(/^\/api\/admin\/bookings\/(\d+)\/paid$/)) && req.method === 'POST') {
      // Salongen har sett Swish-betalningen: nu är tiden bokad på riktigt.
      const result = confirmBooking(db, Number(m[1]));
      if (result === 'conflict') return send(res, 409, { error: 'Tiden hann släppas och tas av någon annan. Ring kunden och boka en ny tid, eller swisha tillbaka.' });
      if (result === 'missing') return send(res, 404, { error: 'Bokningen finns inte.' });
      db.prepare('UPDATE bookings SET paid=1 WHERE id=?').run(Number(m[1]));
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/settings') {
      const b = await readJson(req);
      const raw = String(b.swish_number ?? '').trim();
      const number = raw ? cleanSwishNumber(raw) : '';
      if (number === null) return send(res, 400, { error: 'Skriv ett Swish-nummer: ett mobilnummer (07x) eller ett Swish Företag-nummer som börjar på 123.' });
      const dep = b.deposit_sek === undefined ? deposit() : int(b.deposit_sek === '' ? 0 : b.deposit_sek);
      if (!(dep >= 0 && dep <= 100000)) return send(res, 400, { error: 'Depositionen ska vara ett belopp i hela kronor, eller 0 för hela priset.' });
      saveSetting('swish_number', number); saveSetting('deposit_sek', dep);
      if (b.booking_on !== undefined) saveSetting('booking_on', b.booking_on ? '1' : '0');
      return send(res, 200, { ok: true, swish_number: number, deposit_sek: dep, pay: payMode(), booking_on: bookingOn() });
    }
    if (route === 'GET /api/admin/config') {
      return send(res, 200, {
        services: db.prepare('SELECT * FROM services ORDER BY id').all(),
        barbers: db.prepare('SELECT * FROM barbers ORDER BY id').all(),
        hours: db.prepare('SELECT * FROM hours ORDER BY weekday').all(),
        swish_number: setting('swish_number'), deposit_sek: deposit(), pay: payMode(), stripe: paymentsEnabled(), booking_on: bookingOn(),
      });
    }
    if (route === 'POST /api/admin/services') {
      const b = await readJson(req);
      const name = String(b.name || '').trim(); const d = int(b.duration_min); const p = int(b.price_sek);
      const note = String(b.note || '').trim().slice(0, 140);
      const from = b.from_min === null || b.from_min === '' || b.from_min === undefined ? null : int(b.from_min);
      const to = b.to_min === null || b.to_min === '' || b.to_min === undefined ? null : int(b.to_min);
      if (!name || name.length > 60 || !(d >= 5 && d <= 480) || !(p >= 0 && p <= 100000)) return send(res, 400, { error: 'Ogiltiga värden' });
      if ((from !== null && !(from >= 0 && from < 1440)) || (to !== null && !(to > 0 && to <= 1440)) || (from !== null && to !== null && from >= to)) return send(res, 400, { error: 'Ogiltigt tidsfönster' });
      const args = [name, d, p, note, b.weekdays_only ? 1 : 0, from, to];
      if (b.id) db.prepare('UPDATE services SET name=?, duration_min=?, price_sek=?, note=?, weekdays_only=?, from_min=?, to_min=?, active=? WHERE id=?').run(...args, b.active ? 1 : 0, int(b.id));
      else db.prepare('INSERT INTO services (name, duration_min, price_sek, note, weekdays_only, from_min, to_min) VALUES (?,?,?,?,?,?,?)').run(...args);
      return send(res, 200, { ok: true });
    }
    if (route === 'GET /api/admin/gallery') return send(res, 200, listGallery(GALLERY));
    if (route === 'POST /api/admin/gallery/upload') {
      const name = decodeURIComponent(String(req.headers['x-filename'] || ''));
      const file = addToGallery(GALLERY, name, await readBuffer(req, MAX_FILM + 1024));
      return send(res, 201, { fil: file });
    }
    if (route === 'POST /api/admin/gallery/save') { saveGallery(GALLERY, (await readJson(req)).rows); return send(res, 200, { ok: true }); }
    if (route === 'POST /api/admin/gallery/delete') { return send(res, 200, { ok: removeFromGallery(GALLERY, (await readJson(req)).fil) }); }
    if (route === 'POST /api/admin/barbers') {
      const b = await readJson(req);
      const name = String(b.name || '').trim();
      if (!name) return send(res, 400, { error: 'Ange namn' });
      if (b.id) db.prepare('UPDATE barbers SET name=?, active=? WHERE id=?').run(name, b.active ? 1 : 0, int(b.id));
      else db.prepare('INSERT INTO barbers (name) VALUES (?)').run(name);
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/hours') {
      const b = await readJson(req);
      const wd = int(b.weekday); const o = int(b.open_min); const c = int(b.close_min);
      if (!(wd >= 0 && wd <= 6) || !(o >= 0 && c <= 1440 && o < c)) return send(res, 400, { error: 'Ogiltiga tider' });
      db.prepare('UPDATE hours SET open_min=?, close_min=?, closed=? WHERE weekday=?').run(o, c, b.closed ? 1 : 0, wd);
      return send(res, 200, { ok: true });
    }
  }
  return send(res, 404, { error: 'Hittades inte' });
}

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};
const OLD_PAGES = { '/har-klippning.html': '/#priser', '/fade.html': '/#priser', '/skaggtrimning.html': '/#priser', '/rakning.html': '/#priser' };
const DAYS = ['Mån', 'Tis', 'Ons', 'Tors', 'Fre', 'Lör', 'Sön'];
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (m) => (m % 60 ? fmt(m).replace(/^0/, '').replace(':', '.') : String(m / 60));

/** Öppettiderna som grupper av dagar med samma tider: [{ label: 'Alla dagar', text: '10–19' }] */
function hourGroups() {
  const rows = db.prepare('SELECT * FROM hours ORDER BY weekday').all();
  const key = (h) => (h.closed ? 'Stängt' : `${clock(h.open_min)}-${clock(h.close_min)}`);
  const groups = [];
  for (const h of rows) {
    const last = groups[groups.length - 1];
    if (last && last.text === key(h)) last.to = h.weekday; else groups.push({ from: h.weekday, to: h.weekday, text: key(h) });
  }
  return groups.map((g) => ({
    text: g.text,
    label: g.from === 0 && g.to === 6 ? 'Alla dagar' : g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]}-${DAYS[g.to].toLowerCase()}`,
  }));
}

/** Startsidan med priser och öppettider ur databasen, så att admin är enda källan. */
export function renderIndex({ booking } = {}) {
  const on = booking ?? bookingOn();   // förhandsbygget kan välja själv, annars gäller admin
  // Delar som bara gäller med eller utan bokning står mellan märken i sidan: rätt halva behålls.
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')
    .replace(/<!--OM_BOKNING-->([\s\S]*?)<!--ANNARS-->([\s\S]*?)<!--SLUT-->/g, (_, yes, no) => (on ? yes : no));
  const services = db.prepare('SELECT * FROM services WHERE active=1 ORDER BY id').all();
  const groups = hourGroups();
  const sentence = groups.length === 1 && groups[0].label === 'Alla dagar'
    ? `Öppet alla dagar ${groups[0].text}`
    : 'Öppet ' + groups.filter((g) => g.text !== 'Stängt').map((g) => `${g.label.toLowerCase()} ${g.text}`).join(', ');
  const priceRows = services.map((sv) => `
        <li class="price">${on ? `<a href="#boka" data-service="${sv.id}">` : '<div class="price__row">'}
          <div class="price__what"><h3>${esc(sv.name)}</h3>${sv.note ? `<p>${esc(sv.note)}</p>` : ''}</div>
          <p class="price__sum">${sv.price_sek} kr</p>
        ${on ? '</a>' : '</div>'}</li>`).join('');
  const hoursRows = groups.map((g) => `<span class="hours__row"><span>${esc(g.label)}</span> <span>${esc(g.text)}</span></span>`).join('');
  const gallery = listGallery(GALLERY).map((g, i) => (g.typ === 'film'
    ? `<li><video src="/galleri/${encodeURIComponent(g.fil)}" muted loop playsinline preload="metadata" aria-label="${esc(g.text || 'Klipp från salongen')}"></video></li>`
    : `<li><img src="/galleri/${encodeURIComponent(g.fil)}" ${i > 1 ? 'loading="lazy" ' : ''}decoding="async" alt="${esc(g.text || 'Klippning hos Linero Barbershop')}"></li>`)).join('\n        ');
  const first = services[0];
  const EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const ld = {
    '@context': 'https://schema.org', '@type': 'HairSalon', name: 'Linero Barbershop', telephone: '+46762667550',
    address: { '@type': 'PostalAddress', streetAddress: 'Vikingavägen 17E', postalCode: '224 76', addressLocality: 'Lund', addressCountry: 'SE' },
    openingHoursSpecification: db.prepare('SELECT * FROM hours WHERE closed=0 ORDER BY weekday').all()
      .map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: EN[h.weekday], opens: fmt(h.open_min), closes: fmt(h.close_min) })),
    priceRange: services.length ? `${Math.min(...services.map((x) => x.price_sek))}-${Math.max(...services.map((x) => x.price_sek))} kr` : undefined,
  };
  return html
    .replace('<!--JSONLD-->', `\n  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
    .replaceAll('<!--PRISER-->', priceRows)
    .replaceAll('<!--GALLERI-->', gallery)
    .replaceAll('<!--OPPET_MENING-->', esc(sentence))
    .replaceAll('<!--OPPET_RADER-->', hoursRows)
    .replaceAll('<!--FORSTA_PRIS-->', first ? `${esc(first.name)} ${first.price_sek} kr` : '');
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (OLD_PAGES[p]) { res.writeHead(301, { Location: OLD_PAGES[p] }); return res.end(); }   // gamla sidans undersidor
  if (p === '/' || p === '/index.html') {
    const body = renderIndex();
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', ...SECURITY });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  if (p === '/admin') p = '/admin.html';
  const inGallery = p.startsWith('/galleri/');
  const root = inGallery ? GALLERY : PUBLIC;
  const file = path.normalize(path.join(root, inGallery ? p.slice('/galleri'.length) : p));
  if (!file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden');
  if (file.endsWith('admin.html') && !isAdmin(req)) {
    return send(res, 401, 'Inloggning krävs', { 'WWW-Authenticate': 'Basic realm="Admin"' });
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Hittades inte');
    const ext = path.extname(file).toLowerCase();
    const longLived = /^\/(fonts|img|media)\//.test(p);        // galleriet byts ofta och får därför ingen lång cache
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const head = {
      'Content-Type': MIME[ext] || 'application/octet-stream', 'Accept-Ranges': 'bytes', ETag: etag,
      'Cache-Control': longLived ? 'public, max-age=2592000' : 'no-cache', ...SECURITY,
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
    let start = 0, end = st.size - 1, code = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), end); } else start = Math.max(0, st.size - Number(m[2]));
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      code = 206; head['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
    head['Content-Length'] = end - start + 1;
    res.writeHead(code, head);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  });
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    if (e.code === 'TAKEN') return send(res, 409, { error: e.message });
    if (e.code === 'INVALID') return send(res, 400, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Något gick fel' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => {
    console.log(`Barber-bokning kör på http://localhost:${PORT}`);
    if (ADMIN_PASSWORD === 'admin') console.warn('VARNING: ADMIN_PASSWORD är inte satt. Admin går bara att nå från den här datorn.');
  });
}
