// Förhandsversion utan server: bokningens anrop besvaras här och inget sparas.
(() => {
  const real = window.fetch.bind(window);
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  let info;
  const load = async () => {
    if (!info) info = await (await real('demo-info.json')).json();
    const now = new Date();
    return { ...info, today: iso(now), now: { weekday: (now.getDay() + 6) % 7, min: now.getHours() * 60 + now.getMinutes() } };
  };
  window.fetch = async (url, opts) => {
    if (typeof url !== 'string' || !url.startsWith('/api/')) return real(url, opts);
    const u = new URL(url, window.location.href);
    const data = await load();
    if (u.pathname === '/api/info') return json(data);
    if (u.pathname === '/api/slots') {
      const sv = data.services.find((s) => s.id === Number(u.searchParams.get('service')));
      const [y, m, d] = u.searchParams.get('date').split('-').map(Number);
      const wd = (new Date(y, m - 1, d).getDay() + 6) % 7;
      const h = data.hours.find((x) => x.weekday === wd);
      if (!sv || !h || h.closed || (sv.weekdays_only && wd > 4)) return json([]);
      const earliest = u.searchParams.get('date') === data.today ? data.now.min + 30 : 0;
      const slots = [];
      for (let t = h.open_min; t + sv.duration_min <= h.close_min; t += 15) {
        if (t < earliest || t < (sv.from_min ?? 0) || t >= (sv.to_min ?? Infinity)) continue;
        slots.push({ start_min: t, label: fmt(t) });
      }
      return json(slots);
    }
    if (u.pathname === '/api/bookings') {
      const b = JSON.parse(opts.body);
      const sv = data.services.find((s) => s.id === b.serviceId);
      return json({ id: 0, demo: true, status: 'confirmed', date: b.date, service: sv.name, barber: '', price_sek: sv.price_sek, due: sv.price_sek, rest: 0, start: fmt(b.startMin), end: fmt(b.startMin + sv.duration_min) }, 201);
    }
    return json({ error: 'Finns inte i förhandsversionen' }, 404);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Förhandsversion: bokningen går att prova, men inget sparas.';
    const book = document.getElementById('book');
    if (book) book.before(note);
  });
})();
