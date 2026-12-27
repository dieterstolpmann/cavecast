// Fassung von js/cast.js fuer die Android-App: Google Cast laeuft hier nativ ueber das Plugin CaveCast
// (Google Cast Android SDK). Die Web-Sender-Bibliothek von Google wird dort NICHT geladen.
// Im Browser tut diese Datei nichts.
// Gleiche Schnittstelle wie js/cast.js: window.cast_ mit aktiv, geraet, stand, oeffne,
// laeuft, spiele, umschalten, stelle, springeZu, springe, weiter, zurueck; Ereignis "player".
(function () {
  const CC = window.Capacitor?.Plugins?.CaveCast; // Plugin ist in der APK fest eingebunden
  if (!CC) return;
  let zustand = 'laedt', geraet = '', laeuft = false, stelle = 0, audio = '', spielZustand = '', grund = '';
  let letzterStand = '', letzteFolge = '', gesichert = 0, laut = null;

  const melde = () => window.dispatchEvent(new Event('player'));
  const meldeLaut = taste => window.dispatchEvent(new CustomEvent('cast-laut', { detail: { taste } }));
  const neuLaut = (v, taste) => { const neu = typeof v === 'number' ? v : null; if (neu === laut && !taste) return; laut = neu; meldeLaut(taste); };

  // Alles vor der laufenden Folge gilt als gehoert (auch wenn das Handy zwischendurch schlief).
  function abgleich() {
    if (!audio) return;
    const liste = player.reihe();
    const i = liste.findIndex(f => f.audio === audio);
    if (i < 0) return;
    liste.slice(0, i).forEach(f => { if (!store.folge(f.key).gehoert) store.setzeFolge(f.key, { gehoert: true, gehoertAm: Date.now(), pos: 0 }); });
    if (spielZustand === 'IDLE' && grund === 'FINISHED') store.setzeFolge(liste[i].key, { gehoert: true, gehoertAm: Date.now(), pos: 0 });
    player.setzeNr(i);
  }

  function spiele(liste, start) {
    const eintraege = liste.map(f => ({
      audio: f.audio,
      typ: f.typ,
      titel: f.titel,
      podcast: f.podcast,
      bild: f.bild || '',
      pos: store.folge(f.key).pos || 0
    }));
    return CC.spiele({ eintraege, start }).catch(() => window.dispatchEvent(new Event('abspiel-fehler')));
  }

  function neuerStand(o) {
    const schluessel = [o.zustand, o.geraet, o.laeuft].join('|');
    const alt = letzterStand;
    letzterStand = schluessel;
    zustand = o.zustand; geraet = o.geraet || ''; laeuft = !!o.laeuft; stelle = o.stelle || 0;
    const folgeNeu = o.audio || '';
    spielZustand = o.spielerZustand || ''; grund = o.grund || '';
    audio = folgeNeu;
    if (audio) abgleich();
    // Position sichern (alle 5 Sekunden, wie bisher), wenn die Folge der Reihe spielt
    const f = player.aktuell();
    if (f && stelle > 5 && audio === f.audio && Date.now() - gesichert > 5000) {
      gesichert = Date.now();
      store.setzeFolge(f.key, { pos: Math.floor(stelle) });
    }
    neuLaut(o.laut);
    if (alt !== schluessel) melde();
  }

  window.cast_ = {
    aktiv: () => zustand === 'verbunden',
    geraet: () => geraet,
    // Fuer die Anzeige im Menue: woran haengt es?
    stand() {
      if (zustand === 'fehlt') return 'fehlt';
      if (zustand === 'laedt') return 'laedt';
      return zustand === 'verbunden' ? 'verbunden' : zustand === 'keine' ? 'keine' : 'bereit';
    },
    // Oeffnet die Geraeteauswahl. Liefert '' wenn alles gut ging, sonst den Grund.
    oeffne() {
      return CC.oeffne().then(r => (r && r.fehler) || '', e => String((e && e.message) || 'fehler'));
    },
    laeuft: () => laeuft,
    spiele,
    trenne() {
      const f = player.aktuell();
      if (f && audio === f.audio && stelle > 5) store.setzeFolge(f.key, { pos: Math.floor(stelle) });
      return CC.trenne();
    },
    laut: () => zustand === 'verbunden' ? laut : null,
    setzeLaut(v) { neuLaut(Math.min(1, Math.max(0, v))); CC.setzeLaut({ wert: laut }); },
    umschalten: () => CC.umschalten(),
    stelle: () => stelle,
    springeZu(s) { stelle = Math.max(0, s); CC.springeZu({ sek: stelle }); },
    springe(s) { stelle = Math.max(0, stelle + s); CC.springe({ sek: s }); },
    weiter: () => CC.weiter(),
    zurueck: () => CC.zurueck()
  };

  // Wiedergabe am Handy an den Android-Dienst melden (Hintergrund, Sperrbildschirm, Kopfhörertasten).
  const toene = [document.getElementById('ton'), document.getElementById('bild')];
  const spielt = () => toene.some(el => !el.paused);
  let gemeldet = '';
  function meldeWiedergabe() {
    const f = player.aktuell();
    const stand = { laeuft: spielt(), titel: f?.titel || 'CAVEcast', podcast: f?.podcast || '' };
    const s = JSON.stringify(stand);
    if (s === gemeldet) return;
    gemeldet = s;
    CC.wiedergabe(stand);
  }
  for (const el of toene) for (const art of ['play', 'pause']) el.addEventListener(art, meldeWiedergabe);
  addEventListener('player', () => { if (gemeldet) meldeWiedergabe(); });

  // Tasten vom Sperrbildschirm oder Kopfhörer.
  CC.addListener('taste', ({ was }) => {
    if (was === 'play' && !spielt() || was === 'pause' && spielt()) player.umschalten();
    else if (was === 'weiter') player.weiter();
    else if (was === 'zurueck') player.zurueck();
    else if (was === 'vor') player.springe(store.daten.einstellungen.sprungV);
    else if (was === 'rueck') player.springe(-store.daten.einstellungen.sprungZ);
  });

  // Sicherung als Datei (ein Download geht in der App nicht).
  window.apk = { speichere: (name, inhalt) => CC.speichere({ name, inhalt }).then(r => !!r.ok, () => false) };

  CC.addListener('status', neuerStand);
  CC.addListener('sitzung', o => {
    if (o.ereignis === 'gestartet' && player.aktuell()) {
      player.ton.pause();
      spiele(player.reihe(), player.nr());
    }
    if (o.ereignis === 'fortgesetzt') abgleich();
    melde();
  });
  CC.addListener('laut', o => neuLaut(o.laut, o.taste));
  CC.addListener('fehler', () => window.dispatchEvent(new Event('abspiel-fehler')));
  CC.stand().then(o => { zustand = o.zustand; geraet = o.geraet || ''; neuLaut(o.laut); melde(); }, () => { zustand = 'fehlt'; melde(); });
})();
