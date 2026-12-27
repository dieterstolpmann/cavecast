// Zwei feste Elemente: <audio> für alles, was nur zu hören ist, <video> für Videofolgen mit Bild. Es spielt immer nur eines (el).
// Bewusst ohne crossorigin und ohne Web Audio: die meisten Anbieter erlauben das nicht, dann bliebe es stumm.
(function () {
  const ton = document.getElementById('ton'), bild = document.getElementById('bild');
  let el = ton, reihe = [], nr = -1, gesichert = 0, geladen = '', gemerkt = '';
  const aktuell = () => reihe[nr] || null;
  // Tempo: das eigene des Podcasts, sonst der Standard aus dem Menü.
  const tempoFuer = f => store.daten.abos.find(a => a.url === f?.feed)?.tempo ?? store.daten.einstellungen.tempo;
  const melde = () => window.dispatchEvent(new Event('player'));
  // Mit Bild? wahl: true = „▶ Video“, false = „▶ Audio“, ohne Angabe (Routine, nächste Folge) entscheidet der Schalter im Menü.
  // Je Podcast wählbar (abo.nurTon); wo nichts gewählt ist, gilt der Schalter im Menü.
  const nurTon = url => store.daten.abos.find(a => a.url === url)?.nurTon ?? store.daten.einstellungen.videoNurTon !== false;
  const mitBild = (f, wahl) => !!f?.typ?.startsWith('video') && (wahl ?? !nurTon(f.feed));
  function wechsle(neu) {
    if (neu === el) return;
    const alt = el;
    el = neu;
    el.volume = alt.volume;
    alt.pause();
    alt.removeAttribute('src');
    alt.load();
  }

  function merkeStelle() {
    const f = aktuell();
    if (!f || window.cast_.aktiv() || !(el.currentTime > 5) || el.ended) return;
    // Nur merken, wenn seit dem letzten Mal gehört wurde: sonst überschriebe ein angehaltenes Gerät die neuere Stelle vom anderen.
    const pos = Math.floor(el.currentTime);
    if (gemerkt === f.key + '|' + pos) return;
    gemerkt = f.key + '|' + pos;
    store.setzeFolge(f.key, { pos });
  }

  // „Weiterhören“: die zuletzt gestartete Folge merken (Titel, Bild, Adresse), den Hörstand führt merkeStelle.
  function merkeZuletzt(f) {
    const e = store.daten.einstellungen;
    if (!f) return;
    e.zuletzt = { key: f.key, feed: f.feed, guid: f.guid, titel: f.titel, podcast: f.podcast, bild: f.bild, dauer: f.dauer, datum: f.datum, audio: f.audio, typ: f.typ, ts: Date.now() };
    store.sichern('einstellungen');
  }

  // ---- Schlaf-Timer ----
  // { art: 'zeit', bis, min } = in so vielen Minuten anhalten (zum Schluss leiser werden); { art: 'folge' } = nach der laufenden Folge.
  // Die Frist wird mit der Uhr geprüft, nicht mit einem langen Zeitgeber: der kann im Hintergrund zu spät kommen.
  const LEISER = 8000;
  let schlaf = null;
  const lautstaerke = v => { try { el.volume = v; } catch {} };
  function schlafAus() { schlaf = null; lautstaerke(1); }
  function schlafStop() {
    schlafAus();
    if (window.cast_.aktiv()) { if (window.cast_.laeuft()) window.cast_.umschalten(); } else el.pause();
    melde();
  }
  function schlafPruefe() {
    if (schlaf?.art !== 'zeit') return;
    const rest = schlaf.bis - Date.now();
    if (rest <= 0) return schlafStop();
    if (rest < LEISER && !window.cast_.aktiv() && !el.paused) lautstaerke(Math.max(0.05, rest / LEISER));
  }
  setInterval(schlafPruefe, 1000);   // trägt auch Cast (dort kommt kein timeupdate)

  function lade(i, los, wahl) {
    nr = i;
    const f = aktuell();
    if (!f) return;
    wechsle(mitBild(f, wahl) ? bild : ton);
    const ziel = el;
    merkeZuletzt(f);
    const starte = quelle => {
      if (ziel !== el) return;   // inzwischen zwischen Bild und Ton gewechselt
      el.src = quelle;
      geladen = f.key;
      el.defaultPlaybackRate = el.playbackRate = tempoFuer(f);
      const pos = store.folge(f.key).pos;
      if (pos && (!f.dauer || pos < f.dauer - 20)) {
        ziel.addEventListener('loadedmetadata', () => { if (aktuell() === f && ziel === el) ziel.currentTime = pos; }, { once: true });
      }
      if (los) el.play().catch(() => melde());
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
    get ton() { return el; },   // das Element, das gerade abspielt
    bild, aktuell,
    mitBild: () => el === bild && !window.cast_.aktiv(),
    reihe: () => reihe,
    // Liegt diese Folge bereit, sodass Anhalten und Fortsetzen genügt?
    bereit: key => geladen === key && !!el.getAttribute('src') && !el.ended && !el.error,
    nr: () => nr,
    // Gleiche Folge, die Reihe bleibt: zwischen Bild und Ton wechseln (oder einfach weiterspielen).
    schalte(wahl) {
      const f = aktuell();
      if (!f || window.cast_.aktiv()) return;
      if (el.getAttribute('src') && mitBild(f, wahl) === (el === bild)) { if (el.paused) el.play().catch(() => melde()); return; }
      merkeStelle();
      lade(nr, true, wahl);
    },
    spiele(liste, start = 0, wahl) {
      merkeStelle();
      reihe = liste;
      if (window.cast_.aktiv()) { nr = start; merkeZuletzt(aktuell()); window.cast_.spiele(reihe, start); melde(); }
      else lade(start, true, wahl);
    },
    umschalten() {
      if (window.cast_.aktiv()) return window.cast_.umschalten();
      if (el.paused) el.play().catch(() => melde()); else el.pause();
    },
    // Aktuelle Stelle in Sekunden (am Lautsprecher oder hier) und gezielt dorthin springen.
    stelle: () => window.cast_.aktiv() ? window.cast_.stelle() : el.currentTime,
    springeZu(sek) { if (window.cast_.aktiv()) window.cast_.springeZu(sek); else el.currentTime = Math.max(0, sek); },
    // Nach einem Abgleich: die angehaltene Folge an die neuere Stelle vom anderen Gerät setzen.
    uebernimmStelle() {
      const f = aktuell();
      if (!f || !el.paused || window.cast_.aktiv() || geladen !== f.key || !el.getAttribute('src')) return;
      const pos = store.folge(f.key).pos;
      if (pos && Math.abs(el.currentTime - pos) > 3) { gemerkt = f.key + '|' + pos; el.currentTime = pos; }
    },
    springe(s) {
      if (window.cast_.aktiv()) return window.cast_.springe(s);
      el.currentTime = Math.max(0, el.currentTime + s);
    },
    weiter() {
      if (window.cast_.aktiv()) return window.cast_.weiter();
      merkeStelle();
      if (nr < reihe.length - 1) lade(nr + 1, true);
    },
    zurueck() {
      if (window.cast_.aktiv()) return window.cast_.zurueck();
      merkeStelle();
      if (nr > 0) lade(nr - 1, true); else el.currentTime = 0;
    },
    tempo(t) {
      store.daten.einstellungen.tempo = t;
      store.sichern('einstellungen');
      player.neuTempo();
    },
    // Nach einer Änderung (Standard oder Podcast) das passende Tempo für die laufende Folge setzen.
    neuTempo() { el.defaultPlaybackRate = el.playbackRate = tempoFuer(aktuell()); },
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

  function zuEnde() {
    const f = aktuell();
    if (f) store.setzeFolge(f.key, { gehoert: true, gehoertAm: Date.now(), pos: 0 });
    if (schlaf?.art === 'folge') { schlafAus(); return melde(); }   // Schlaf-Timer „nach dieser Folge“: nicht weiterspielen
    if (nr < reihe.length - 1) lade(nr + 1, true); else melde();
  }
  function zeitLaeuft() {
    if (Date.now() - gesichert > 5000) { gesichert = Date.now(); merkeStelle(); }
    schlafPruefe();
    window.dispatchEvent(new Event('zeit'));
  }
  function fehlerBeimSpielen() {
    if (!el.getAttribute('src')) return;
    window.dispatchEvent(new Event('abspiel-fehler'));
    if (nr < reihe.length - 1) lade(nr + 1, true); else melde();
  }
  // Ereignisse zählen nur vom Element, das gerade dran ist.
  for (const m of [ton, bild]) {
    const bei = (name, tun) => m.addEventListener(name, () => { if (m === el) tun(); });
    bei('ended', zuEnde);
    bei('timeupdate', zeitLaeuft);
    bei('pause', () => { merkeStelle(); melde(); });
    bei('play', () => { merkeZuletzt(aktuell()); melde(); });
    bei('error', fehlerBeimSpielen);
  }
  window.addEventListener('pagehide', merkeStelle);

  // Nach dem Casten liegt hier noch der Stand von davor. Sonst liefe das Handy dort weiter und überschriebe die
  // neuere Stelle vom Lautsprecher. Deshalb die laufende Folge angehalten an der gemerkten Stelle neu laden.
  let amLautsprecher = false;
  window.addEventListener('player', () => {
    const an = !!window.cast_?.aktiv();
    if (an === amLautsprecher) return;
    amLautsprecher = an;
    if (!an && aktuell()) lade(nr, false);
  });

  if ('mediaSession' in navigator) {
    const aktionen = {
      play: () => player.umschalten(), pause: () => player.umschalten(),
      previoustrack: () => player.zurueck(), nexttrack: () => player.weiter(),
      seekbackward: e => player.springe(-(e?.seekOffset || store.daten.einstellungen.sprungZ)), seekforward: e => player.springe(e?.seekOffset || store.daten.einstellungen.sprungV),
      seekto: e => { el.currentTime = e.seekTime; }
    };
    for (const [name, tun] of Object.entries(aktionen)) {
      try { navigator.mediaSession.setActionHandler(name, tun); } catch {}
    }
  }
})();
