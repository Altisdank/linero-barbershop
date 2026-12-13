// Logga-filmen: går runt utan skarv och har musik som följer scrollen.
// Musiken ska vara igång från början, men låg. Webbläsare släpper inte fram ljud förrän besökaren har rört sidan,
// så filmen startar tyst och ljudet kommer vid första tryck, klick eller tangent, var som helst på sidan.
// Där webbläsaren tillåter det (till exempel för återkommande besökare på dator) börjar ljudet direkt.
// På loggan finns en knapp för ljud av och på och ett volymreglage. Valet sparas till nästa besök.
// Filmen spelas bara när den syns eller är på väg in, och står still vid minskad rörelse.

const START_VOLUME = 0.3;   // låg från början; reglaget höjer
const LOW = 0.3;            // andel av vald volym när avsnittet är en skärm bort
const NEAR = 0.12;          // inom så här många skärmhöjder från mitten är volymen den valda
const FAR = 1.15;           // och härifrån och utåt är den som lägst
const KEY = 'linero-ljud';  // sparat val: { on, volume }

export function mountLogoFilm(section, video, soundBtn, pauseBtn, slider, { still = false } = {}) {
  if (still) return;        // stillbilden (poster) visas och inget spelas
  const controls = soundBtn.parentElement;
  controls.hidden = false; pauseBtn.hidden = false;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* inget sparat val */ }
  let wanted = saved.on !== false;                                  // besökarens val: ljud om inget annat sagts
  let volume = Number.isFinite(saved.volume) ? Math.min(1, Math.max(0, saved.volume)) : START_VOLUME;
  let live = false;                                                 // om webbläsaren har släppt fram ljudet
  let visible = false, approaching = false, userPaused = false;
  let level = 0, raf = 0, last = 0, ctx = null, gain = null;
  slider.value = String(Math.round(volume * 100));

  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ on: wanted, volume })); } catch { /* går inte att spara här */ } };

  // Hur starkt det ska låta just nu: den valda volymen när avsnittet är mitt i bild, svagare ju längre bort det är.
  const target = () => {
    const r = section.getBoundingClientRect(), vh = window.innerHeight;
    const away = Math.abs(r.top + r.height / 2 - vh / 2) / vh;
    const k = Math.min(1, Math.max(0, (FAR - away) / (FAR - NEAR)));
    return volume * (LOW + (1 - LOW) * k * k * (3 - 2 * k));
  };
  // iPhone låter inte en sida ändra video.volume, så ljudet går genom en volymratt i Web Audio där den finns.
  const apply = (v) => {
    video.dataset.level = v.toFixed(3);
    if (gain) gain.gain.value = v; else { try { video.volume = v; } catch { /* volymen är låst på den här enheten */ } }
  };
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const goal = live && wanted && !video.paused ? target() : 0;
    level += (goal - level) * Math.min(1, dt * 4);                  // mjuk följning, så att volymen aldrig hackar
    if (Math.abs(goal - level) < 0.002) level = goal;
    apply(level);
    if (live && wanted && !video.paused) raf = requestAnimationFrame(frame);
  }
  const follow = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const label = () => {
    const on = wanted && live;
    soundBtn.textContent = on ? 'Ljud av' : 'Ljud på';
    soundBtn.setAttribute('aria-pressed', String(on));
    pauseBtn.textContent = userPaused ? 'Spela filmen' : 'Pausa filmen';
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
  };

  // Med ljudet på börjar filmen strax innan den syns, så att musiken hinner tona in.
  function sync() {
    const should = !userPaused && !document.hidden && (visible || (wanted && approaching));
    if (should && video.paused) {
      video.muted = !(wanted && live);
      video.play().then(follow).catch(() => {
        live = false; video.muted = true; label();                  // ljudet släpptes inte fram: spela tyst så länge
        video.play().catch(() => {});
      });
    } else if (!should && !video.paused) {
      video.pause();
    }
  }

  // Slår på ljudet. Vid ett tryck eller klick kopplas volymratten in, annars provas det som webbläsaren tillåter utan.
  async function startSound(byGesture) {
    const already = live && !video.muted && !video.paused;          // spelar redan med ljud: byt bara väg, utan avbrott
    if (byGesture && !ctx) {
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'playback';   // hörs även med iPhonens ljudlös-knapp
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC(); gain = ctx.createGain(); gain.gain.value = already ? level : 0;
        ctx.createMediaElementSource(video).connect(gain).connect(ctx.destination);
        video.volume = 1;
      } catch { ctx = null; gain = null; }
    }
    if (ctx && ctx.state === 'suspended') await ctx.resume().catch(() => {});
    live = true;
    if (!already) { level = 0; apply(0); }
    if (!video.paused) {
      video.muted = false;
      if (video.paused) { live = false; video.muted = true; video.play().catch(() => {}); }   // somliga webbläsare pausar när ljudet slås på utan tryck
    }
    label(); sync(); follow();
  }

  // Första gången besökaren rör sidan kommer ljudet, om det inte redan är igång och inte har stängts av.
  const firstTouch = (e) => {
    if (controls.contains(e.target)) return;                        // knapparna på loggan sköter sig själva
    if (wanted && (!live || !ctx)) startSound(true);
    if (live) ['pointerdown', 'keydown', 'touchend'].forEach((t) => window.removeEventListener(t, firstTouch, true));
  };
  ['pointerdown', 'keydown', 'touchend'].forEach((t) => window.addEventListener(t, firstTouch, true));

  soundBtn.addEventListener('click', () => {
    wanted = !(wanted && live);
    remember();
    if (wanted) { userPaused = false; startSound(true); } else { video.muted = true; label(); follow(); }
  });
  slider.addEventListener('input', () => {
    volume = Number(slider.value) / 100;
    wanted = volume > 0; remember();
    if (wanted && (!live || !ctx)) startSound(true); else { label(); follow(); }
  });
  pauseBtn.addEventListener('click', () => { userPaused = !userPaused; label(); sync(); });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.01 }).observe(section);
  new IntersectionObserver(([e]) => { approaching = e.isIntersecting; sync(); }, { rootMargin: '70% 0px 70% 0px', threshold: 0 }).observe(section);
  document.addEventListener('visibilitychange', sync);

  // Prova direkt: har webbläsaren redan förtroende för sidan börjar musiken utan att besökaren behöver göra något.
  if (wanted) { live = true; sync(); }
  label();
}
