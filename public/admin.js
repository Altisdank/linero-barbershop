const $ = (id) => document.getElementById(id);
const DAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const parse = (s) => { if (!s) return null; const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const api = async (url, body) => {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Något gick fel');
  return d;
};
// Ett fält med synlig etikett
const field = (label, type, value, attrs = {}) => {
  const wrap = el('label', label, type === 'checkbox' ? 'check' : '');
  const input = el('input'); input.type = type;
  if (type === 'checkbox') { input.checked = !!value; wrap.prepend(input); } else { input.value = value ?? ''; wrap.append(input); }
  Object.assign(input, attrs);
  return { wrap, input };
};
// Spara-knapp som säger vad som hände, bredvid sig själv
const saver = (label, action) => {
  const btn = el('button', label, 'btn'); btn.type = 'button';
  const note = el('span', '', 'saved'); note.setAttribute('role', 'status');
  btn.addEventListener('click', async () => {
    try { await action(); note.textContent = 'Sparat'; } catch (e) { note.textContent = e.message; }
  });
  return [btn, note];
};

async function loadBookings() {
  const rows = await api('/api/admin/bookings'); const tb = $('bookings'); tb.replaceChildren();
  rows.forEach((r) => {
    const tr = el('tr', null, r.status === 'cancelled' ? 'cancelled' : '');
    const until = r.expires_at ? new Date(r.expires_at).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : '';
    const sum = r.due_sek != null ? ` ${r.due_sek} kr` : '';
    const paidText = r.payment === 'salong' ? 'I salongen' : r.payment === 'kort' ? `Kort, betalt${sum}` : r.status === 'pending' ? `Väntar på Swish${sum}, släpps ${until}` : `Swish, betalt${sum}`;
    [String(r.id), r.date, `${r.start}-${r.end}`, r.service, r.barber, r.name, r.phone, paidText].forEach((t) => tr.append(el('td', t)));
    const td = el('td');
    if (r.status === 'pending' && r.payment === 'swish') {
      const ok = el('button', 'Markera betald', 'btn'); ok.type = 'button';
      ok.addEventListener('click', async () => { try { await api(`/api/admin/bookings/${r.id}/paid`, {}); } catch (e) { window.alert(e.message); } loadBookings(); });
      td.append(ok, ' ');
    }
    if (r.status !== 'cancelled') {
      const b = el('button', 'Avboka', 'btn quiet'); b.type = 'button';
      b.addEventListener('click', async () => { if (window.confirm(`Avboka ${r.name} ${r.date} kl. ${r.start}?`)) { await api(`/api/admin/bookings/${r.id}/cancel`, {}); loadBookings(); } });
      td.append(b);
    }
    tr.append(td); tb.append(tr);
  });
  if (!rows.length) { const tr = el('tr'); const td = el('td', 'Inga kommande bokningar.'); td.colSpan = 9; tr.append(td); tb.append(tr); }
}

async function loadConfig() {
  const c = await api('/api/admin/config');
  $('swish-number').value = c.swish_number ? `${c.swish_number.slice(0, 3)} ${c.swish_number.slice(3, 6)} ${c.swish_number.slice(6, 8)} ${c.swish_number.slice(8)}` : '';
  $('booking-on').checked = !!c.booking_on;
  $('deposit').value = c.deposit_sek || 0;
  const dep = c.deposit_sek > 0 ? ` Kunden betalar en deposition på ${c.deposit_sek} kr vid bokningen och resten i salongen.` : ' Kunden betalar hela priset vid bokningen.';
  if (!c.booking_on) { $('pay-now').textContent = 'Just nu: bokningen visas inte på hemsidan. Sidan hänvisar till telefon och drop-in.'; } else
  $('pay-now').textContent = c.pay === 'stangd' ? 'Just nu: bokningen på nätet är stängd, eftersom ingen betalning är inkopplad. Lägg in ett Swish-nummer här, eller koppla in Stripe.' : (c.pay === 'kort' ? 'Just nu: kunden betalar med kort, Klarna eller Swish via Stripe när hen bokar.' : c.pay === 'swish' ? 'Just nu: kunden betalar med Swish till ert nummer direkt efter bokningen.' : 'Just nu: provläge, bokning utan betalning.') + (c.pay === 'salong' ? '' : dep);

  const sv = $('services'); sv.replaceChildren();
  const serviceRow = (s) => {
    const row = el('div', null, 'row');
    const name = field('Namn', 'text', s.name), note = field('Text under namnet', 'text', s.note, { className: 'wide' });
    const min = field('Minuter', 'number', s.duration_min, { min: 5, max: 480 }), price = field('Pris, kr', 'number', s.price_sek, { min: 0 });
    const wd = field('Bara vardagar', 'checkbox', s.weekdays_only);
    const from = field('Från', 'time', s.from_min != null ? fmt(s.from_min) : ''), to = field('Till', 'time', s.to_min != null ? fmt(s.to_min) : '');
    const active = field('Visas', 'checkbox', s.active ?? 1);
    const save = saver(s.id ? 'Spara' : 'Skapa', async () => {
      await api('/api/admin/services', { id: s.id, name: name.input.value, note: note.input.value, duration_min: min.input.value, price_sek: price.input.value,
        weekdays_only: wd.input.checked, from_min: parse(from.input.value), to_min: parse(to.input.value), active: active.input.checked });
      if (!s.id) loadConfig();
    });
    row.append(name.wrap, note.wrap, min.wrap, price.wrap, wd.wrap, from.wrap, to.wrap, ...(s.id ? [active.wrap] : []), ...save);
    return row;
  };
  c.services.forEach((s) => sv.append(serviceRow(s)));
  $('add-service').onclick = () => sv.append(serviceRow({ name: '', note: '', duration_min: 30, price_sek: 200 }));

  const bb = $('barbers'); bb.replaceChildren();
  const barberRow = (b) => {
    const row = el('div', null, 'row');
    const name = field('Namn', 'text', b.name), active = field('Arbetar', 'checkbox', b.active ?? 1);
    const save = saver(b.id ? 'Spara' : 'Skapa', async () => { await api('/api/admin/barbers', { id: b.id, name: name.input.value, active: active.input.checked }); if (!b.id) loadConfig(); });
    row.append(name.wrap, ...(b.id ? [active.wrap] : []), ...save);
    return row;
  };
  c.barbers.forEach((b) => bb.append(barberRow(b)));
  $('add-barber').onclick = () => bb.append(barberRow({ name: '' }));

  const hh = $('hours'); hh.replaceChildren();
  c.hours.forEach((h) => {
    const row = el('div', null, 'row');
    const open = field('Öppnar', 'time', fmt(h.open_min)), close = field('Stänger', 'time', fmt(h.close_min)), closed = field('Stängt', 'checkbox', h.closed);
    const save = saver('Spara', () => api('/api/admin/hours', { weekday: h.weekday, open_min: parse(open.input.value), close_min: parse(close.input.value), closed: closed.input.checked }));
    row.append(el('strong', DAYS[h.weekday]), open.wrap, close.wrap, closed.wrap, ...save);
    hh.append(row);
  });
}
// ---------- Bilder och klipp ----------
let gallery = [];
function drawGallery() {
  const box = $('gallery'); box.replaceChildren();
  gallery.forEach((g, i) => {
    const row = el('div', null, 'row');
    const thumb = el(g.typ === 'film' ? 'video' : 'img', null, 'thumb');
    thumb.src = `/galleri/${encodeURIComponent(g.fil)}`;
    if (g.typ === 'film') { thumb.muted = true; thumb.preload = 'metadata'; } else thumb.alt = '';
    const text = field('Beskrivning (läses upp för den som inte ser bilden)', 'text', g.text, { className: 'wide' });
    text.input.addEventListener('input', () => { g.text = text.input.value; });
    const move = (label, to) => { const b = el('button', label, 'btn quiet'); b.type = 'button'; b.disabled = to < 0 || to >= gallery.length; b.addEventListener('click', () => { gallery.splice(to, 0, gallery.splice(i, 1)[0]); drawGallery(); }); return b; };
    const del = el('button', 'Ta bort', 'btn quiet'); del.type = 'button';
    del.addEventListener('click', async () => { if (!window.confirm(`Ta bort ${g.fil}?`)) return; await api('/api/admin/gallery/delete', { fil: g.fil }); loadGallery(); });
    row.append(thumb, text.wrap, move('Tidigare', i - 1), move('Senare', i + 1), del);
    box.append(row);
  });
  if (!gallery.length) box.append(el('p', 'Inga bilder än.', 'help'));
}
async function loadGallery() { gallery = await api('/api/admin/gallery'); drawGallery(); }
$('gallery-save').addEventListener('click', async () => {
  try { await api('/api/admin/gallery/save', { rows: gallery.map(({ fil, text }) => ({ fil, text })) }); $('gallery-note').textContent = 'Sparat'; } catch (e) { $('gallery-note').textContent = e.message; }
});
$('gallery-file').addEventListener('change', async (e) => {
  const note = $('gallery-note');
  for (const file of e.target.files) {
    note.textContent = `Laddar upp ${file.name} …`;
    const r = await fetch('/api/admin/gallery/upload', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(file.name) }, body: file });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { note.textContent = `${file.name}: ${d.error || 'gick inte att ladda upp'}`; e.target.value = ''; loadGallery(); return; }
  }
  note.textContent = 'Uppladdat. Nya bilder hamnar först.'; e.target.value = ''; loadGallery();
});

$('swish-save').addEventListener('click', async () => {
  try { await api('/api/admin/settings', { swish_number: $('swish-number').value, deposit_sek: $('deposit').value, booking_on: $('booking-on').checked }); $('swish-note').textContent = 'Sparat'; loadConfig(); } catch (e) { $('swish-note').textContent = e.message; }
});

loadBookings(); loadConfig(); loadGallery();
