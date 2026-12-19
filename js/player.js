// Ein festes <audio>-Element für alles. Bewusst ohne crossorigin und ohne Web Audio:
// die meisten Anbieter erlauben das nicht, dann bliebe es stumm.
(function () {
  const ton = document.getElementById('ton');
  let reihe = [], nr = -1, gesichert = 0;
  const aktuell = () => reihe[nr] || null;
  const melde = () => window.dispatchEvent(new Event('player'));

  function merkeStelle() {
    const f = aktuell();
    if (f && !window.cast_.aktiv() && ton.currentTime > 5 && !ton.ended) store.setzeFolge(f.key, { pos: Math.floor(ton.currentTime) });
  }

  function lade(i, los) {
    nr = i;
    const f = aktuell();
    if (!f) return;
    const starte = quelle => {
      ton.src = quelle;
      ton.defaultPlaybackRate = ton.playbackRate = store.daten.einstellungen.tempo;
      const pos = store.folge(f.key).pos;
      if (pos && (!f.dauer || pos < f.dauer - 20)) {
        ton.addEventListener('loadedmetadata', () => { if (aktuell() === f) ton.currentTime = pos; }, { once: true });
      }
      if (los) ton.play().catch(() => melde());
    };
    // Gespeicherte Datei zuerst, sonst live aus dem Netz.
    if (downloads.hat(f.key)) downloads.quelle(f.key).then(q => { if (aktuell() === f) starte(q || f.audio); });
    else starte(f.audio);
    sperrbildschirm(f);
    melde();
  }

  function sperrbildschirm(f) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: f.titel, artist: f.podcast, artwork: f.bild ? [{ src: f.bild }] : []
    });
  }

  const player = window.player = {
    ton, aktuell,
    reihe: () => reihe,
    nr: () => nr,
    spiele(liste, start = 0) {
      merkeStelle();
      reihe = liste;
      if (window.cast_.aktiv()) { nr = start; window.cast_.spiele(reihe, start); melde(); }
      else lade(start, true);
    },
    umschalten() {
      if (window.cast_.aktiv()) return window.cast_.umschalten();
      if (ton.paused) ton.play().catch(() => melde()); else ton.pause();
    },
    springe(s) {
      if (window.cast_.aktiv()) return window.cast_.springe(s);
      ton.currentTime = Math.max(0, ton.currentTime + s);
    },
    weiter() {
      if (window.cast_.aktiv()) return window.cast_.weiter();
      merkeStelle();
      if (nr < reihe.length - 1) lade(nr + 1, true);
    },
    zurueck() {
      if (window.cast_.aktiv()) return window.cast_.zurueck();
      merkeStelle();
      if (nr > 0) lade(nr - 1, true); else ton.currentTime = 0;
    },
    tempo(t) {
      store.daten.einstellungen.tempo = t;
      store.sichern('einstellungen');
      ton.defaultPlaybackRate = ton.playbackRate = t;
    },
    // Vom Cast gemeldet: welche Folge läuft gerade auf dem Lautsprecher.
    setzeNr(i) { nr = i; if (aktuell()) sperrbildschirm(aktuell()); melde(); }
  };

  ton.addEventListener('ended', () => {
    const f = aktuell();
    if (f) store.setzeFolge(f.key, { gehoert: true, pos: 0 });
    if (nr < reihe.length - 1) lade(nr + 1, true); else melde();
  });
  ton.addEventListener('timeupdate', () => {
    if (Date.now() - gesichert > 5000) { gesichert = Date.now(); merkeStelle(); }
    window.dispatchEvent(new Event('zeit'));
  });
  ton.addEventListener('pause', () => { merkeStelle(); melde(); });
  ton.addEventListener('play', melde);
  ton.addEventListener('error', () => {
    if (!ton.getAttribute('src')) return;
    window.dispatchEvent(new Event('abspiel-fehler'));
    if (nr < reihe.length - 1) lade(nr + 1, true); else melde();
  });
  window.addEventListener('pagehide', merkeStelle);

  if ('mediaSession' in navigator) {
    const aktionen = {
      play: () => player.umschalten(), pause: () => player.umschalten(),
      previoustrack: () => player.zurueck(), nexttrack: () => player.weiter(),
      seekbackward: () => player.springe(-15), seekforward: () => player.springe(30),
      seekto: e => { ton.currentTime = e.seekTime; }
    };
    for (const [name, tun] of Object.entries(aktionen)) {
      try { navigator.mediaSession.setActionHandler(name, tun); } catch {}
    }
  }
})();
