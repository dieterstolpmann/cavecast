// Ein festes <audio>-Element für alles. Bewusst ohne crossorigin und ohne Web Audio:
// die meisten Anbieter erlauben das nicht, dann bliebe es stumm.
(function () {
  const ton = document.getElementById('ton');
  let reihe = [], nr = -1, gesichert = 0;
  const aktuell = () => reihe[nr] || null;
  // Tempo: das eigene des Podcasts, sonst der Standard aus dem Menü.
  const tempoFuer = f => store.daten.abos.find(a => a.url === f?.feed)?.tempo ?? store.daten.einstellungen.tempo;
  const melde = () => window.dispatchEvent(new Event('player'));

  function merkeStelle() {
    const f = aktuell();
    if (f && !window.cast_.aktiv() && ton.currentTime > 5 && !ton.ended) store.setzeFolge(f.key, { pos: Math.floor(ton.currentTime) });
  }

  // „Weiterhören“: die zuletzt gestartete Folge merken (Titel, Bild, Adresse), den Hörstand führt merkeStelle.
  function merkeZuletzt(f) {
    const e = store.daten.einstellungen;
    if (!f || e.zuletzt?.key === f.key) return;
    e.zuletzt = { key: f.key, feed: f.feed, guid: f.guid, titel: f.titel, podcast: f.podcast, bild: f.bild, dauer: f.dauer, datum: f.datum, audio: f.audio, typ: f.typ };
    store.sichern('einstellungen');
  }

  // ---- Schlaf-Timer ----
  // { art: 'zeit', bis, min } = in so vielen Minuten anhalten (zum Schluss leiser werden); { art: 'folge' } = nach der laufenden Folge.
  // Die Frist wird mit der Uhr geprüft, nicht mit einem langen Zeitgeber: der kann im Hintergrund zu spät kommen.
  const LEISER = 8000;
  let schlaf = null;
  const lautstaerke = v => { try { ton.volume = v; } catch {} };
  function schlafAus() { schlaf = null; lautstaerke(1); }
  function schlafStop() {
    schlafAus();
    if (window.cast_.aktiv()) { if (window.cast_.laeuft()) window.cast_.umschalten(); } else ton.pause();
    melde();
  }
  function schlafPruefe() {
    if (schlaf?.art !== 'zeit') return;
    const rest = schlaf.bis - Date.now();
    if (rest <= 0) return schlafStop();
    if (rest < LEISER && !window.cast_.aktiv() && !ton.paused) lautstaerke(Math.max(0.05, rest / LEISER));
  }
  setInterval(schlafPruefe, 1000);   // trägt auch Cast (dort kommt kein timeupdate)

  function lade(i, los) {
    nr = i;
    const f = aktuell();
    if (!f) return;
    merkeZuletzt(f);
    const starte = quelle => {
      ton.src = quelle;
      ton.defaultPlaybackRate = ton.playbackRate = tempoFuer(f);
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
      if (window.cast_.aktiv()) { nr = start; merkeZuletzt(aktuell()); window.cast_.spiele(reihe, start); melde(); }
      else lade(start, true);
    },
    umschalten() {
      if (window.cast_.aktiv()) return window.cast_.umschalten();
      if (ton.paused) ton.play().catch(() => melde()); else ton.pause();
    },
    // Aktuelle Stelle in Sekunden (am Lautsprecher oder hier) und gezielt dorthin springen.
    stelle: () => window.cast_.aktiv() ? window.cast_.stelle() : ton.currentTime,
    springeZu(sek) { if (window.cast_.aktiv()) window.cast_.springeZu(sek); else ton.currentTime = Math.max(0, sek); },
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
      player.neuTempo();
    },
    // Nach einer Änderung (Standard oder Podcast) das passende Tempo für die laufende Folge setzen.
    neuTempo() { ton.defaultPlaybackRate = ton.playbackRate = tempoFuer(aktuell()); },
    tempoFuer,
    // Vom Cast gemeldet: welche Folge läuft gerade auf dem Lautsprecher.
    setzeNr(i) {
      const neu = i !== nr;
      nr = i;
      if (aktuell()) { sperrbildschirm(aktuell()); merkeZuletzt(aktuell()); }
      // Am Lautsprecher läuft die Reihe von allein weiter: „nach dieser Folge“ heißt hier, die nächste gleich wieder anhalten.
      if (neu && schlaf?.art === 'folge') schlafStop();
      melde();
    },
    // art: 'aus', 'zeit' (min Minuten, auch gebrochen) oder 'folge'.
    schlaf(art, min) {
      if (art === 'zeit') { schlaf = { art, min, bis: Date.now() + min * 60000 }; lautstaerke(1); }
      else if (art === 'folge') { schlaf = { art }; lautstaerke(1); }
      else schlafAus();
      melde();
    },
    schlafStand: () => schlaf && { art: schlaf.art, min: schlaf.min, rest: schlaf.art === 'zeit' ? Math.max(0, schlaf.bis - Date.now()) : 0 }
  };

  ton.addEventListener('ended', () => {
    const f = aktuell();
    if (f) store.setzeFolge(f.key, { gehoert: true, gehoertAm: Date.now(), pos: 0 });
    if (schlaf?.art === 'folge') { schlafAus(); return melde(); }   // Schlaf-Timer „nach dieser Folge“: nicht weiterspielen
    if (nr < reihe.length - 1) lade(nr + 1, true); else melde();
  });
  ton.addEventListener('timeupdate', () => {
    if (Date.now() - gesichert > 5000) { gesichert = Date.now(); merkeStelle(); }
    schlafPruefe();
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
      seekbackward: e => player.springe(-(e?.seekOffset || store.daten.einstellungen.sprungZ)), seekforward: e => player.springe(e?.seekOffset || store.daten.einstellungen.sprungV),
      seekto: e => { ton.currentTime = e.seekTime; }
    };
    for (const [name, tun] of Object.entries(aktionen)) {
      try { navigator.mediaSession.setActionHandler(name, tun); } catch {}
    }
  }
})();
