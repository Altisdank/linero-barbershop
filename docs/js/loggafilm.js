// Logga-filmen, alltid utan ljud. Loggan växer fram ur väggen när man scrollar ner
// och går tillbaka in i väggen när man scrollar upp: scrollen styr scroll-filmens tid
// (varje bildruta i den filen är en nyckelruta, så den går att spola åt båda hållen).
// När loggan är helt framme tar vilo-filmen över; dess första bildruta är scroll-filmens sista.
// Vid minskad rörelse visas bara stillbilden.

const clamp = (x) => Math.min(1, Math.max(0, x));

export function mountLogoFilm(section, scrub, idle, pauseBtn, { still = false } = {}) {
  if (still) { section.classList.add('mark--still'); return; }
  section.classList.add('mark--scroll');
  pauseBtn.hidden = false;

  let target = 0, shown = 0, visible = false, userPaused = false, raf = 0;

  // Hur långt loggan har kommit fram: 0 när sektionens överkant når 60 % ner i fönstret,
  // 1 när man har scrollat 60 % av fönsterhöjden in i den fästa delen.
  function measure() {
    const vh = window.innerHeight || 1;
    const top = section.getBoundingClientRect().top;
    target = clamp((vh * 0.6 - top) / (vh * 1.2));
  }

  function showIdle(on) {
    section.classList.toggle('mark--vila', on);
    if (on && !userPaused && !document.hidden) idle.play().catch(() => {});
    else if (!idle.paused) { idle.pause(); }
    if (!on) idle.currentTime = 0;
  }

  function tick() {
    raf = 0;
    shown += (target - shown) * 0.22;                     // mjukt efter scrollen
    if (Math.abs(target - shown) < 0.002) shown = target;
    const d = scrub.duration;
    let behind = false;
    if (d && Number.isFinite(d)) {
      const t = Math.min(d - 0.001, shown * d);
      if (Math.abs(scrub.currentTime - t) > 1 / 60) {
        if (scrub.seeking) behind = true;          // vänta tills förra spolningen är klar, annars köas de
        else scrub.currentTime = t;
      }
    }
    showIdle(shown >= 0.999 && visible);
    if (shown !== target || behind) raf = requestAnimationFrame(tick);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const onScroll = () => { measure(); kick(); };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; onScroll(); }, { threshold: 0 }).observe(section);
  scrub.addEventListener('loadedmetadata', onScroll);
  scrub.addEventListener('seeked', kick);

  // Hämta hela scroll-filmen till minnet först, så att spolningen aldrig väntar på nätet.
  const url = scrub.currentSrc || scrub.querySelector('source')?.src;
  if (url && window.fetch && window.URL?.createObjectURL) {
    fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject())).then((b) => {
      const t = scrub.currentTime;
      scrub.src = URL.createObjectURL(b);
      scrub.addEventListener('loadedmetadata', () => { scrub.currentTime = t; onScroll(); }, { once: true });
    }).catch(() => {});
  }

  // iOS: filmen måste ha startats en gång av användaren innan den går att spola.
  const unlock = () => {
    scrub.play().then(() => scrub.pause()).catch(() => {});
    window.removeEventListener('touchstart', unlock);
    window.removeEventListener('pointerdown', unlock);
  };
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('pointerdown', unlock);

  const label = () => {
    pauseBtn.textContent = userPaused ? 'Spela filmen' : 'Pausa filmen';
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
  };
  pauseBtn.addEventListener('click', () => { userPaused = !userPaused; label(); showIdle(section.classList.contains('mark--vila')); });
  document.addEventListener('visibilitychange', () => showIdle(section.classList.contains('mark--vila')));
  label();
  onScroll();
}
