// Logga-filmen: går runt utan skarv, alltid utan ljud (filen har inget ljudspår).
// Den spelas bara när den syns, kan pausas med knappen, och visas som stillbild vid minskad rörelse.

export function mountLogoFilm(section, video, pauseBtn, { still = false } = {}) {
  if (still) return;        // stillbilden (poster) visas och inget spelas
  pauseBtn.hidden = false;
  let visible = false, userPaused = false;

  const label = () => {
    pauseBtn.textContent = userPaused ? 'Spela filmen' : 'Pausa filmen';
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
  };
  function sync() {
    const should = visible && !userPaused && !document.hidden;
    if (should && video.paused) video.play().catch(() => {});
    else if (!should && !video.paused) video.pause();
  }
  pauseBtn.addEventListener('click', () => { userPaused = !userPaused; label(); sync(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.01 }).observe(section);
  document.addEventListener('visibilitychange', sync);
  label();
}
