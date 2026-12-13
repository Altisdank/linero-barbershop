// Logga-filmen: går runt utan skarv, startar tyst, och ljudet följer scrollen när besökaren har slagit på det.
// Filmen spelas bara när den syns (eller, med ljudet på, när den är på väg in), och står still vid minskad rörelse.

const QUIET = 0.05;     // volymen när avsnittet är en skärm bort
const NEAR = 0.12;      // inom så här många skärmhöjder från mitten är volymen full
const FAR = 1.15;       // och härifrån och utåt är den som lägst

export function mountLogoFilm(section, video, soundBtn, pauseBtn, { still = false } = {}) {
  if (still) return;    // stillbilden (poster) visas och inget spelas
  soundBtn.hidden = false; pauseBtn.hidden = false;

  let visible = false, approaching = false, userPaused = false, soundOn = false;
  let level = 0, raf = 0, last = 0, ctx = null, gain = null;

  // Hur starkt det ska låta just nu: fullt när avsnittet är mitt i bild, svagare ju längre bort det är.
  const wanted = () => {
    const r = section.getBoundingClientRect(), vh = window.innerHeight;
    const away = Math.abs(r.top + r.height / 2 - vh / 2) / vh;
    const k = Math.min(1, Math.max(0, (FAR - away) / (FAR - NEAR)));
    return QUIET + (1 - QUIET) * k * k * (3 - 2 * k);
  };
  // iPhone låter inte en sida ändra video.volume, så ljudet går genom en volymratt i Web Audio där den finns.
  const apply = (v) => {
    video.dataset.level = v.toFixed(3);
    if (gain) gain.gain.value = v; else { try { video.volume = v; } catch { /* volymen är låst på den här enheten */ } }
  };
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const goal = soundOn && !video.paused ? wanted() : 0;
    level += (goal - level) * Math.min(1, dt * 4);          // mjuk följning, så att volymen aldrig hackar
    if (Math.abs(goal - level) < 0.002) level = goal;
    apply(level);
    if (soundOn && !video.paused) raf = requestAnimationFrame(frame);
  }
  const follow = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const label = () => {
    soundBtn.textContent = soundOn ? 'Ljud av' : 'Ljud på';
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    pauseBtn.textContent = userPaused ? 'Spela filmen' : 'Pausa filmen';
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
  };
  // Med ljudet på börjar filmen strax innan den syns, så att musiken hinner tona in.
  function sync() {
    const should = !userPaused && !document.hidden && (visible || (soundOn && approaching));
    if (should && video.paused) {
      video.play().then(follow).catch(() => {
        if (!soundOn) return;
        soundOn = false; video.muted = true; label();       // webbläsaren släppte inte fram ljudet: spela tyst
        video.play().catch(() => {});
      });
    } else if (!should && !video.paused) {
      video.pause();
    }
  }

  soundBtn.addEventListener('click', async () => {
    soundOn = !soundOn;
    if (soundOn) {
      if (!ctx) {
        try {
          if (navigator.audioSession) navigator.audioSession.type = 'playback';   // hörs även med iPhonens ljudlös-knapp
          const AC = window.AudioContext || window.webkitAudioContext;
          ctx = new AC(); gain = ctx.createGain(); gain.gain.value = 0;
          ctx.createMediaElementSource(video).connect(gain).connect(ctx.destination);
        } catch { ctx = null; gain = null; }
      }
      if (ctx && ctx.state === 'suspended') await ctx.resume().catch(() => {});
      level = 0; apply(0);
      video.muted = false;
      userPaused = false;
    } else {
      video.muted = true;
    }
    label(); sync(); follow();
  });
  pauseBtn.addEventListener('click', () => { userPaused = !userPaused; label(); sync(); });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.01 }).observe(section);
  new IntersectionObserver(([e]) => { approaching = e.isIntersecting; sync(); }, { rootMargin: '70% 0px 70% 0px', threshold: 0 }).observe(section);
  document.addEventListener('visibilitychange', sync);
  label();
}
