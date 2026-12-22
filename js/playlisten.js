// Playlisten: mehrere benannte Listen, eine davon Standard (dorthin geht das Wischen nach rechts).
// „My Playlist“ gibt es immer (auch leer); sie lässt sich nicht löschen oder umbenennen.
// Jeder Eintrag trägt eine Kopie der Angaben der Folge, damit er auch bleibt, wenn der Anbieter sie nicht mehr listet.
(function () {
  const D = store.daten;
  const FEST = 'standard', FEST_NAME = 'My Playlist';   // feste Kennung: zwei Geräte haben so dieselbe Liste, nicht zwei
  const sichern = () => store.sichern('playlists');
  // Sorgt nur im Arbeitsspeicher dafür, dass es die feste Liste gibt. Das ist keine eigene Änderung: gespeichert wird sie
  // mit der nächsten echten, sonst hielte der Abgleich eine leere Liste für neuer als die vom anderen Gerät.
  function sorge() {
    let p = D.playlists.find(x => x.id === FEST);
    if (!p) D.playlists.unshift(p = { id: FEST, name: FEST_NAME, eintraege: [] });
    p.name = FEST_NAME;
  }
  const istFestName = name => name.trim().toLowerCase() === FEST_NAME.toLowerCase();
  const finde = id => { sorge(); return D.playlists.find(p => p.id === id); };
  // Eine Smart-Playlist (mit Regel) kann nicht Standard sein: dorthin wird von Hand nichts gelegt.
  const standardId = () => { const p = finde(D.einstellungen.standardPlaylist); return p && !p.regel ? p.id : FEST; };

  // Regel einer Smart-Playlist, immer in gültiger Form: Quelle „neu“ (wie Heute/Neu), „alle“ oder eine Liste von Podcast-Adressen.
  const SORTEN = ['heute', 'neu', 'alt', 'kurz'], VORLAGEN = ['neu', 'angefangen', 'kurz', 'lang', 'geladen', 'eigen'];
  const zahl = (x, max) => { const n = Math.floor(Number(x)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
  function regelSauber(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    const quelle = Array.isArray(x.quelle) ? x.quelle.filter(u => typeof u === 'string' && u.length < 2000).slice(0, 200) : x.quelle === 'neu' ? 'neu' : 'alle';
    const r = {
      quelle, ungehoert: !!x.ungehoert, angefangen: !!x.angefangen, geladen: !!x.geladen, fav: !!x.fav,
      minMin: zahl(x.minMin, 600), maxMin: zahl(x.maxMin, 600),
      sortierung: SORTEN.includes(x.sortierung) ? x.sortierung : 'neu', max: zahl(x.max, 100) || 20
    };
    if (VORLAGEN.includes(x.vorlage)) r.vorlage = x.vorlage;
    return r;
  }
  // Nach Abgleich oder eingespielter Sicherung gleich wieder ergänzen.
  window.addEventListener('gesichert', e => { if (e.detail.includes('playlists')) sorge(); });
  sorge();

  function neu(name, regel) {
    if (istFestName(name)) return finde(FEST);
    const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.slice(0, 60), eintraege: [] };
    if (regel) p.regel = regelSauber(regel);
    D.playlists.push(p);
    sichern();
    return p;
  }

  window.playlisten = {
    alle: () => { sorge(); return D.playlists; },
    finde, neu, standardId, regelSauber,
    smart: id => !!finde(id)?.regel,
    // Neue Regel für eine Smart-Playlist (die Vorlagen-Kennung bleibt).
    setzeRegel(id, regel) {
      const p = finde(id);
      if (!p?.regel) return;
      p.regel = regelSauber(Object.assign({ vorlage: p.regel.vorlage }, regel));
      sichern();
    },
    standard: () => finde(standardId()),
    fest: id => id === FEST,
    hat: key => D.playlists.some(p => p.eintraege.some(e => e.key === key)),
    kopie(key) {
      for (const p of D.playlists) {
        const e = p.eintraege.find(x => x.key === key);
        if (e) return Object.assign({}, e.kopie, { key, nr: 99, rang: 99 });
      }
      return null;
    },
    // false = stand schon drauf.
    dazu(id, key, kopie) {
      const p = finde(id);
      if (!p || p.regel || p.eintraege.some(e => e.key === key)) return false;
      p.eintraege.push({ key, kopie });
      sichern();
      return true;
    },
    // Liefert, was fürs Rückgängig nötig ist: die entfernten Einträge samt Platz.
    raus(id, keys) {
      const p = finde(id);
      if (!p) return [];
      const weg = p.eintraege.map((e, stelle) => ({ e, stelle })).filter(x => keys.includes(x.e.key));
      p.eintraege = p.eintraege.filter(e => !keys.includes(e.key));
      sichern();
      return weg;
    },
    wiederRein(id, weg) {
      const p = finde(id);
      if (!p) return;
      weg.forEach(x => { if (!p.eintraege.some(e => e.key === x.e.key)) p.eintraege.splice(x.stelle, 0, x.e); });
      sichern();
    },
    ordne(id, keys) {
      const p = finde(id);
      if (!p) return;
      p.eintraege.sort((x, y) => keys.indexOf(x.key) - keys.indexOf(y.key));
      sichern();
    },
    benenne(id, name) {
      const p = finde(id);
      if (!p || id === FEST || !name.trim() || istFestName(name)) return;
      p.name = name.trim().slice(0, 60);
      sichern();
    },
    loesche(id) {
      const stelle = D.playlists.findIndex(p => p.id === id);
      if (stelle < 0 || id === FEST) return null;
      const [p] = D.playlists.splice(stelle, 1);
      sichern();
      return { p, stelle };
    },
    wiederher(weg) {
      if (!weg || finde(weg.p.id)) return;
      D.playlists.splice(weg.stelle, 0, weg.p);
      sichern();
    },
    setzeStandard(id) {
      if (finde(id)?.regel) return;
      D.einstellungen.standardPlaylist = id;
      store.sichern('einstellungen');
    }
  };
})();
