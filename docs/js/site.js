import { mountPole } from './pole.js';
import { startBooking } from './boka.js';

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const fmt = (m) => (m % 60 ? `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}` : String(m / 60));
const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];

/* ---------- Barberstolpen ---------- */
const hero = $('top');
const wide = window.matchMedia('(min-width: 900px)');
const pole = mountPole($('stolpe'), {
  still: calm.matches,
  centre: () => (wide.matches ? 0.9 : 0.82),             // stolpen står till höger, klottret får väggen till vänster
  limit: () => (!wide.matches ? 0 : window.innerWidth < 1200 ? 0.4 : 0.3),   // så långt till vänster får klottret nå: aldrig in under texten
  tag: { word: 'Vikingavägen', family: 'Mr Dafoe' },
});
// Granskning: /?scen=6000 hoppar sex sekunder in i scenen.
const scen = new URLSearchParams(window.location.search).get('scen');
if (pole && scen) {
  window.setTimeout(() => pole.seek(Number(scen) || 0), 600);
  window.scen = (ms) => { pole.pause(true); pole.seek(ms); };   // stega scenen bildruta för bildruta
}
if (!pole) hero.classList.add('no-gl');
else if (!calm.matches) {
  const btn = $('paus');
  btn.hidden = false;
  btn.addEventListener('click', () => {
    const paused = !pole.paused;
    pole.pause(paused);
    btn.setAttribute('aria-pressed', String(paused));
    btn.textContent = paused ? 'Starta rörelsen' : 'Pausa rörelsen';
  });
}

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

/* ---------- Bildraden ---------- */
const rail = $('rail');
const prev = $('rail-prev');
const next = $('rail-next');
const step = () => rail.querySelector('li').getBoundingClientRect().width * 2 + 24;
const ends = () => {
  prev.disabled = rail.scrollLeft < 8;
  next.disabled = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 8;
};
prev.addEventListener('click', () => rail.scrollBy({ left: -step(), behavior: calm.matches ? 'auto' : 'smooth' }));
next.addEventListener('click', () => rail.scrollBy({ left: step(), behavior: calm.matches ? 'auto' : 'smooth' }));
rail.addEventListener('scroll', ends, { passive: true });
ends();

/* ---------- Mobilens knapprad: syns mellan första skärmen och bokningen ---------- */
const bar = $('bar');
const seen = new Set();
const barObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => (e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id)));
  bar.classList.toggle('is-on', seen.size === 0);
}, { threshold: 0.12 });
[hero, $('boka')].forEach((el) => barObserver.observe(el));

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
    text = `Stängt nu, öppnar ${fmt(today.open_min)}`;
  } else {
    let found = null;
    for (let i = 1; i <= 7 && !found; i++) {
      const h = info.hours.find((x) => x.weekday === (weekday + i) % 7);
      if (h && !h.closed) found = { h, i };
    }
    if (!found) return;
    text = `Stängt nu, öppnar ${found.i === 1 ? 'i morgon' : 'på ' + DAYS[found.h.weekday]} ${fmt(found.h.open_min)}`;
  }
  el.textContent = text;
  el.hidden = false;
}

fetch('/api/info').then((r) => r.json()).then((info) => {
  showStatus(info);
  startBooking(info);
}).catch(() => {
  $('val-behandling').innerHTML = '<p class="hint">Bokningen går inte att nå just nu. Ring 076 266 75 50 så bokar vi åt dig.</p>';
});
