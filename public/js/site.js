import { mountPole } from './pole.js';
import { startBooking } from './boka.js';
import { mountLogoFilm } from './loggafilm.js';

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const fmt = (m) => (m % 60 ? `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}` : String(m / 60));
const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];

/* ---------- Årstidens bus ----------
   Scenen har alltid en busunge. Till jul (1-25 december) är det en nisse som sprejar och det snöar.
   Till nyår (26 december-6 januari) tänder ungen raketer. Resten av året sprejar en unge i luvtröja.
   /?tema=jul, nyar eller bus visar ett tema oavsett datum. */
function season() {
  const asked = new URLSearchParams(window.location.search).get('tema');
  if (['jul', 'nyar', 'bus'].includes(asked)) return asked;
  const d = new Date(), month = d.getMonth() + 1, day = d.getDate();
  if (month === 12 && day <= 25) return 'jul';
  if ((month === 12 && day >= 26) || (month === 1 && day <= 6)) return 'nyar';
  return 'bus';
}
const tema = season();
document.documentElement.dataset.tema = tema;

/* ---------- Barberstolpen ---------- */
const hero = $('top');
/* ---------- Snön: några lugna flingor över sidan, tätast på första skärmen ---------- */
const snow = (() => {
  const canvas = $('sno');
  if (tema !== 'jul' || calm.matches) return { pause() {}, seek() {} };
  canvas.hidden = false;
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, raf = 0, last = 0, stopped = false;
  const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.2, v: 0.03 + Math.random() * 0.05, sway: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5 }));
  const size = () => { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; };
  let time = 0;
  // Var varje flinga är bestäms av klockan, så att snön kan stegas fram bildruta för bildruta.
  function paint() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'white';
    for (const f of flakes) {
      const y = ((f.y + f.v * (0.6 + f.r / 3) * time) % 1.04) - 0.02;
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc((f.x + Math.sin(f.sway + time * 0.8) * 0.012) * w, y * h, f.r, 0, 6.2832); ctx.fill();
    }
  }
  function frame(now) {
    raf = 0;
    time += Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    paint();
    if (!stopped && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const go = () => { if (!raf && !stopped && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  window.addEventListener('resize', () => { size(); paint(); });
  document.addEventListener('visibilitychange', go);
  window.addEventListener('scroll', () => canvas.classList.toggle('is-low', window.scrollY > window.innerHeight * 0.6), { passive: true });
  size(); go();
  return { pause(v) { stopped = v; go(); }, seek(ms) { stopped = true; time = ms / 1000; paint(); } };
})();

const wide = window.matchMedia('(min-width: 900px)');
const pole = mountPole($('stolpe'), {
  still: calm.matches,
  centre: () => (wide.matches ? 0.9 : 0.82),             // stolpen står till höger, klottret får väggen till vänster
  limit: () => (!wide.matches ? 0 : window.innerWidth < 1200 ? 0.4 : 0.3),   // så långt till vänster får klottret nå: aldrig in under texten
  tag: { word: 'Vikingavägen', family: 'Mr Dafoe' },
  theme: tema,
  paint: tema === 'jul' ? [1.0, 0.09, 0.11] : [1, 1, 1],   // röd sprejfärg till jul, vit annars
});
// Granskning: /?scen=6000 hoppar sex sekunder in i scenen.
const scen = new URLSearchParams(window.location.search).get('scen');
if (pole && scen) {
  window.setTimeout(() => pole.seek(Number(scen) || 0), 600);
  window.scen = (ms) => { pole.pause(true); pole.seek(ms); snow.seek(ms); };   // stega scenen och snön bildruta för bildruta
}
if (!pole) hero.classList.add('no-gl');
else if (!calm.matches) {
  const btn = $('paus');
  btn.hidden = false;
  btn.addEventListener('click', () => {
    const paused = !pole.paused;
    pole.pause(paused);
    snow.pause(paused);
    btn.setAttribute('aria-pressed', String(paused));
    btn.textContent = paused ? 'Starta rörelsen' : 'Pausa rörelsen';
  });
}

/* ---------- Logga-filmen, utan ljud ---------- */
mountLogoFilm($('marke'), $('logga-film'), $('logga-vila'), $('logga-paus'), { still: calm.matches });

/* ---------- Skaparraden står alltid kvar ----------
   Sidan är gjord av AltisDank. Raden sätts tillbaka om den tas bort eller göms. */
(function keepMaker() {
  const TEXT = 'Skapad av AltisDank';
  const check = () => {
    const foot = document.querySelector('.foot .wrap') || document.body;
    let el = $('skapare');
    if (!el || !foot.contains(el)) { el = document.createElement('p'); el.id = 'skapare'; el.className = 'foot__maker'; foot.append(el); }
    if (el.textContent !== TEXT) el.textContent = TEXT;
    if (el.hidden) el.hidden = false;
    const shown = getComputedStyle(el);
    if (shown.display === 'none' || shown.visibility === 'hidden' || Number(shown.opacity) < 0.4) el.className = 'foot__maker';
  };
  check();
  new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'id'] });
})();

/* ---------- Meny ---------- */
const nav = $('nav');
const toggle = nav.querySelector('.nav__toggle');
const solid = () => nav.classList.toggle('is-solid', window.scrollY > 24);
window.addEventListener('scroll', solid, { passive: true });
solid();
const setMenu = (open) => {
  nav.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Stäng' : 'Meny';
  document.body.style.overflow = open ? 'hidden' : '';
};
toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
nav.querySelectorAll('.nav__links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

/* ---------- Filmerna: spelar bara när de syns, och aldrig av sig själva vid minskad rörelse ---------- */
document.querySelectorAll('[data-film]').forEach((fig) => {
  const video = fig.querySelector('video');
  const btn = fig.querySelector('.film__btn');
  let wanted = !calm.matches;   // vill besökaren att filmen går?
  const sync = () => {
    btn.textContent = video.paused ? 'Spela filmen' : 'Pausa filmen';
    btn.setAttribute('aria-pressed', String(!video.paused));
  };
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
  btn.addEventListener('click', () => {
    wanted = video.paused;
    if (wanted) video.play().catch(() => {}); else video.pause();
  });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && wanted) video.play().catch(() => {});
    else video.pause();
  }, { threshold: 0.35 }).observe(fig);
});

/* ---------- Bildraden: den man har bläddrat till står i mitten, störst, och ett klipp spelas bara där ---------- */
const rail = $('rail');
const prev = $('rail-prev');
const next = $('rail-next');
const cards = [...rail.children];
let railFrame = 0, railSeen = false, current = cards[0];
const middle = (li) => li.offsetLeft + li.offsetWidth / 2;
function focusRail() {
  railFrame = 0;
  const mid = rail.scrollLeft + rail.clientWidth / 2;
  let nearest = Infinity;
  for (const li of cards) {
    const away = Math.abs(middle(li) - mid), k = Math.min(1, away / li.offsetWidth);
    li.style.transform = `scale(${(1 - 0.2 * k).toFixed(3)})`;
    li.style.opacity = (1 - 0.5 * k).toFixed(2);
    if (away < nearest) { nearest = away; current = li; }
  }
  for (const li of cards) {
    const on = li === current, film = li.querySelector('video');
    li.classList.toggle('is-on', on);
    if (film) { if (on && railSeen && !calm.matches) film.play().catch(() => {}); else film.pause(); }
  }
  prev.disabled = current === cards[0];
  next.disabled = current === cards[cards.length - 1];
}
const showCard = (li) => rail.scrollTo({ left: middle(li) - rail.clientWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' });
const stepRail = (by) => { const to = cards[cards.indexOf(current) + by]; if (to) showCard(to); };
if (cards.length) {
  prev.addEventListener('click', () => stepRail(-1));
  next.addEventListener('click', () => stepRail(1));
  rail.addEventListener('scroll', () => { if (!railFrame) railFrame = requestAnimationFrame(focusRail); }, { passive: true });
  rail.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); stepRail(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); stepRail(-1); } });
  cards.forEach((li) => li.addEventListener('click', () => { if (li !== current) showCard(li); }));
  window.addEventListener('resize', focusRail);
  new IntersectionObserver(([e]) => { railSeen = e.isIntersecting; focusRail(); }, { threshold: 0.2 }).observe(rail);
  focusRail();
}

/* ---------- Mobilens knapprad: syns mellan första skärmen och bokningen ---------- */
const bar = $('bar');
const seen = new Set();
const barObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => (e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id)));
  bar.classList.toggle('is-on', seen.size === 0);
}, { threshold: 0.12 });
[hero, $('boka')].filter(Boolean).forEach((el) => barObserver.observe(el));   // bokningen finns bara när den är påslagen

/* ---------- Sprejstrecket under adressen dras en gång, när sidfoten syns ---------- */
const spray = $('spray');
new IntersectionObserver(([e], io) => {
  if (e.isIntersecting) { spray.classList.add('is-seen'); io.disconnect(); }
}, { threshold: 0.6 }).observe(spray);

/* ---------- Öppet just nu ---------- */
function showStatus(info) {
  const { weekday, min } = info.now;
  const today = info.hours.find((h) => h.weekday === weekday);
  const el = $('status');
  let text;
  if (today && !today.closed && min >= today.open_min && min < today.close_min) {
    el.classList.add('is-open');
    text = `Öppet nu till ${fmt(today.close_min)}`;
  } else if (today && !today.closed && min < today.open_min) {
    text = `Tyvärr, vi har stängt just nu. Vi öppnar klockan ${fmt(today.open_min)}. Hoppas vi ses!`;
  } else {
    let found = null;
    for (let i = 1; i <= 7 && !found; i++) {
      const h = info.hours.find((x) => x.weekday === (weekday + i) % 7);
      if (h && !h.closed) found = { h, i };
    }
    if (!found) return;
    text = `Tyvärr, vi har stängt just nu. Vi öppnar igen ${found.i === 1 ? 'i morgon' : 'på ' + DAYS[found.h.weekday]} klockan ${fmt(found.h.open_min)}. Hoppas vi ses!`;
  }
  el.textContent = text;
  el.hidden = false;
}

fetch('/api/info').then((r) => r.json()).then((info) => {
  showStatus(info);
  if ($('book')) startBooking(info);
}).catch(() => {
  if ($('val-behandling')) $('val-behandling').innerHTML = '<p class="hint">Bokningen går inte att nå just nu. Ring 076 266 75 50 så bokar vi åt dig.</p>';
});
