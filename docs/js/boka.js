import qrcode from './vendor/qrcode.js';

// Bokningen: behandling, dag, tid, uppgifter. Tiderna kommer alltid från servern,
// som också är den som avgör om en tid fortfarande är ledig när bokningen skickas.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const WD = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'];
const WD_LONG = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const MON = ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
const DAYS_SHOWN = 21;

const json = async (url, opts) => {
  const r = await fetch(url, opts);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Något gick fel. Försök igen.');
  return d;
};
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weekday = (d) => (d.getDay() + 6) % 7;
const longDate = (s, today) => {
  const d = parse(s); const diff = Math.round((d - parse(today)) / 86400000);
  const base = `${WD_LONG[weekday(d)]} ${d.getDate()} ${MON[d.getMonth()]}`;
  return diff === 0 ? `i dag, ${base}` : diff === 1 ? `i morgon, ${base}` : base;
};

export function startBooking(info) {
  const state = { service: null, barber: null, date: null, slot: null };
  const form = $('bokning');
  const submit = $('boka-knapp');
  const book = $('book');

  // Ingen tid bokas utan betalning: kort (Stripe) eller Swish till salongens nummer. Hela priset eller en deposition.
  const pay = info.pay || (info.payOnline ? 'kort' : 'salong');
  const deposit = info.deposit_sek || 0;
  const dueFor = (s) => (deposit > 0 ? Math.min(deposit, s.price_sek) : s.price_sek);
  const how = deposit > 0 ? `en deposition på ${deposit} kr när du bokar och resten i salongen` : 'när du bokar';
  if (pay === 'stangd') {
    $('boka-intro').textContent = 'Bokningen på nätet öppnar snart. Ring 076 266 75 50 så bokar vi din tid.';
    book.hidden = true;
    return;
  }
  if (pay === 'kort') {
    $('boka-intro').textContent = `Välj behandling, dag och tid. Du betalar ${how}, med kort, Klarna eller Swish.`;
    $('betalrad').textContent = 'Tiden hålls åt dig medan du betalar och är bokad när betalningen har gått igenom.';
    submit.textContent = 'Gå till betalningen';
  } else if (pay === 'swish') {
    $('boka-intro').textContent = `Välj behandling, dag och tid. Du betalar ${how}, med Swish.`;
    $('betalrad').textContent = 'Du får Swish-uppgifterna direkt. Tiden är bokad när salongen har sett betalningen.';
    submit.textContent = 'Boka och betala med Swish';
  }
  if (deposit > 0 && pay !== 'salong') $('betalrad').textContent += ' Depositionen dras av från priset och betalas inte tillbaka om du uteblir.';

  /* ----- Behandling ----- */
  const box = $('val-behandling');
  info.services.forEach((s) => {
    const label = el('label', 'choice');
    const input = el('input'); input.type = 'radio'; input.name = 'service'; input.value = s.id;
    const what = el('span');
    what.append(el('b', null, s.name), el('small', null, `${s.duration_min} min${s.weekdays_only ? ', vardagar' : ''}${s.from_min != null && s.to_min != null ? ` ${s.from_min / 60}-${s.to_min / 60}` : ''}`));
    label.append(input, what, el('span', null, `${s.price_sek} kr`));
    input.addEventListener('change', () => chooseService(s));
    box.append(label);
  });

  /* ----- Barberare (visas först när salongen har lagt in namn i admin) ----- */
  if (info.barbers.length) {
    $('steg-barberare').hidden = false;
    const chips = $('val-barberare');
    const add = (name, barber) => {
      const b = el('button', 'chip', name); b.type = 'button'; b.setAttribute('aria-pressed', String(barber === null));
      b.addEventListener('click', () => {
        state.barber = barber;
        chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        if (state.service) pickFirstFreeDay();
      });
      chips.append(b);
    };
    add('Första lediga', null);
    info.barbers.forEach((b) => add(b.name, b));
  }

  /* ----- Dag ----- */
  const days = $('val-dag');
  const dayButtons = new Map();
  for (let i = 0; i < DAYS_SHOWN; i++) {
    const d = parse(info.today); d.setDate(d.getDate() + i);
    const key = iso(d);
    const b = el('button', 'day'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', longDate(key, info.today));
    b.append(el('span', null, i === 0 ? 'i dag' : WD[weekday(d)]), el('b', null, String(d.getDate())), el('span', null, MON[d.getMonth()]));
    b.addEventListener('click', () => chooseDay(key));
    days.append(b);
    dayButtons.set(key, b);
  }
  const dayOpen = (key) => {
    const wd = weekday(parse(key));
    const h = info.hours.find((x) => x.weekday === wd);
    return h && !h.closed && !(state.service?.weekdays_only && wd > 4);
  };

  const slotQuery = (date) => {
    const qs = new URLSearchParams({ date, service: state.service.id });
    if (state.barber) qs.set('barber', state.barber.id);
    return `/api/slots?${qs}`;
  };

  function chooseService(s) {
    state.service = s; state.slot = null;
    $('steg-dag').disabled = false; $('steg-tid').disabled = false;
    dayButtons.forEach((b, key) => { b.disabled = !dayOpen(key); });
    summary();
    pickFirstFreeDay();
  }

  // Hoppa till första dagen som har en ledig tid, så att ingen möts av en tom lista.
  let run = 0;
  async function pickFirstFreeDay() {
    const mine = ++run;
    const times = $('val-tid');
    times.replaceChildren(el('p', 'hint', 'Letar efter lediga tider …'));
    for (const key of dayButtons.keys()) {
      if (!dayOpen(key)) continue;
      let slots;
      try { slots = await json(slotQuery(key)); } catch (e) { times.replaceChildren(el('p', 'hint', e.message)); return; }
      if (mine !== run) return;
      if (slots.length) { showDay(key, slots); return; }
    }
    times.replaceChildren(el('p', 'hint', 'Inga lediga tider de närmaste tre veckorna. Ring 076 266 75 50.'));
  }

  async function chooseDay(key) {
    const mine = ++run;
    try {
      const slots = await json(slotQuery(key));
      if (mine === run) showDay(key, slots);
    } catch (e) { $('val-tid').replaceChildren(el('p', 'hint', e.message)); }
  }

  function showDay(key, slots) {
    state.date = key; state.slot = null;
    dayButtons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === key)));
    dayButtons.get(key).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const times = $('val-tid');
    times.replaceChildren();
    if (!slots.length) times.append(el('p', 'hint', 'Inga lediga tider den här dagen. Välj en annan dag.'));
    slots.forEach((s) => {
      const b = el('button', 'time', s.label.replace(':', '.')); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        state.slot = s;
        times.querySelectorAll('.time').forEach((t) => t.setAttribute('aria-pressed', String(t === b)));
        summary();
      });
      times.append(b);
    });
    summary();
  }

  function summary() {
    $('sum-behandling').textContent = state.service ? state.service.name : 'Inte vald';
    $('sum-pris').textContent = `${state.service ? state.service.price_sek : 0} kr`;
    const split = state.service && pay !== 'salong' && dueFor(state.service) < state.service.price_sek;
    $('sum-nu-rad').hidden = !split;
    if (split) $('sum-nu').textContent = `${dueFor(state.service)} kr`;
    $('sum-tid').textContent = state.slot ? `${longDate(state.date, info.today)} kl. ${state.slot.label.replace(':', '.')}` : 'Inte vald';
    submit.disabled = !(state.service && state.slot);
  }

  /* ----- Uppgifter och bokning ----- */
  const rules = {
    name: (v) => (v.trim().length >= 2 ? '' : 'Skriv ditt namn.'),
    phone: (v) => (/^[+\d][\d\s\-()]{5,19}$/.test(v.trim()) ? '' : 'Skriv ett mobilnummer, till exempel 070 123 45 67.'),
    email: (v) => (!v.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? '' : 'Kontrollera e-postadressen.'),
  };
  const check = (name) => {
    const input = form.elements[name];
    const msg = rules[name](input.value);
    $(`err-${name}`).textContent = msg;
    input.setAttribute('aria-invalid', String(!!msg));
    return !msg;
  };
  Object.keys(rules).forEach((n) => form.elements[n].addEventListener('blur', () => { if (form.elements[n].value) check(n); }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('boka-fel').textContent = '';
    const ok = Object.keys(rules).map(check);
    if (ok.includes(false)) { form.querySelector('[aria-invalid="true"]').focus(); return; }
    submit.disabled = true;
    const before = submit.textContent; submit.textContent = 'Bokar …';
    try {
      const r = await json('/api/bookings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: state.date, serviceId: state.service.id, barberId: state.barber?.id ?? null, startMin: state.slot.start_min,
          name: form.elements.name.value, phone: form.elements.phone.value, email: form.elements.email.value,
        }),
      });
      if (r.checkout_url) { window.location.href = r.checkout_url; return; }   // vidare till betalningen
      done(r);
    } catch (err) {
      $('boka-fel').textContent = err.message;
      submit.textContent = before; submit.disabled = false;
      if (state.date) chooseDay(state.date);   // visa vilka tider som finns kvar
    }
  });

  function done(r, { title = 'Tiden är bokad', paid = false } = {}) {
    book.classList.add('is-done');
    $('klar-rubrik').textContent = title;
    const when = `${r.service} ${longDate(r.date, info.today)} kl. ${r.start.replace(':', '.')}-${r.end.replace(':', '.')} på Vikingavägen 17E.`;
    const rest = r.rest > 0 ? ` Resten, ${r.rest} kr, betalar du i salongen.` : '';
    if (r.demo) {
      $('klar-rubrik').textContent = 'Förhandsversion';
      $('klar-text').textContent = `${when} På den riktiga sidan går du nu vidare och betalar. Här sparas ingenting.`;
    } else if (r.swish) {
      $('klar-rubrik').textContent = 'Betala med Swish så är tiden din';
      $('klar-text').textContent = `${when} Tiden hålls åt dig i ${r.hold_min} minuter. Swisha ${r.swish.amount} kr nu. Bokningen är klar när salongen har sett betalningen.${rest}`;
      $('swish-nummer').textContent = r.swish.pretty;
      $('swish-belopp').textContent = `${r.swish.amount} kr`;
      $('swish-meddelande').textContent = r.swish.message;
      $('swish-lank').href = r.swish.link;
      drawQr($('swish-qr'), r.swish.qr);
      $('swish').hidden = false;
    } else {
      $('klar-text').textContent = `${when} ` + (paid ? `Betalt: ${r.due ?? r.price_sek} kr.${rest}` : `Du betalar ${r.price_sek} kr i salongen.`);
    }
    $('klar').hidden = false;
    $('klar').focus();
  }
  // Ritar QR-koden som Swish-appen läser: svarta rutor på vit botten med fri kant runt om.
  function drawQr(canvas, text) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, cell = Math.floor(canvas.width / (n + quiet * 2)), off = Math.floor((canvas.width - cell * n) / 2);
    const c = canvas.getContext('2d');
    c.fillStyle = 'white'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = 'black';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) c.fillRect(off + x * cell, off + y * cell, cell, cell);
  }
  function message(title, text) {
    book.classList.add('is-done');
    $('klar-rubrik').textContent = title; $('klar-text').textContent = text;
    $('klar').hidden = false;
  }

  // Börja om från början: ladda om sidan vid bokningen, så att tiderna är färska.
  $('klar-ny').addEventListener('click', () => { window.location.hash = 'boka'; window.location.reload(); });

  /* ----- Förvald behandling från prislistan ----- */
  document.querySelectorAll('[data-service]').forEach((a) => a.addEventListener('click', () => {
    const input = box.querySelector(`input[value="${a.dataset.service}"]`);
    if (input && !input.checked) { input.checked = true; input.dispatchEvent(new Event('change')); }
  }));

  /* ----- Tillbaka från betalningen ----- */
  const params = new URLSearchParams(window.location.search);
  if (params.get('booking') || params.get('cancelled')) {
    history.replaceState(null, '', window.location.pathname + '#boka');
    $('boka').scrollIntoView();
  }
  if (params.get('cancelled')) {
    $('boka-fel').textContent = 'Betalningen avbröts, så ingen tid är bokad. Välj en tid och försök igen.';
  } else if (params.get('booking')) {
    message('Väntar på betalningen', 'Vi kontrollerar att betalningen har gått igenom.');
    (async () => {
      const url = `/api/bookings/status?id=${encodeURIComponent(params.get('booking'))}&token=${encodeURIComponent(params.get('token') || '')}`;
      for (let i = 0; i < 12; i++) {
        try {
          const r = await json(url);
          if (r.status === 'confirmed') return done(r, { title: 'Tiden är bokad och betald', paid: true });
          if (r.status === 'cancelled') break;
        } catch { break; }
        await new Promise((res) => setTimeout(res, 2000));
      }
      message('Betalningen kunde inte bekräftas', 'Ring 076 266 75 50 om pengar har dragits, så reder vi ut det.');
    })();
  }
}
