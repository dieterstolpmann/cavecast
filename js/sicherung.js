// Sicherung als Datei: Abos, Morgenroutine, Einstellungen, Hörstände, Favoriten und Lesezeichen.
// Nicht dabei: der Zwischenspeicher der Feeds (wird neu geladen), heruntergeladene Folgen (zu groß) und der Zugang zum
// Vermittler (Adresse und Schlüssel sind Geheimnisse und gehören nicht in eine Datei, die man verschickt oder ablegt).
// Eine Sicherungsdatei zählt als fremde Daten: beim Einspielen wird jedes Feld geprüft und auf bekannte Felder beschränkt.
(function () {
  const D = store.daten;
  const FORMAT = 'cavecast-sicherung', VERSION = 1;
  const kopie = x => JSON.parse(JSON.stringify(x));
  const einfach = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const zahl = (x, min, max) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
  const text = (x, max) => typeof x === 'string' ? x.slice(0, max) : undefined;
  const netz = u => typeof u === 'string' && u.length < 2000 && /^https?:\/\//i.test(u);
  const MAX_ABOS = 500, MAX_FOLGEN = 20000, MAX_LZ = 200;

  function erzeuge() {
    const e = Object.assign({}, D.einstellungen);
    for (const k of ['vermittler', 'schluessel', 'letzteSicherung', 'zuletzt', 'abgleich']) delete e[k];
    return {
      format: FORMAT, version: VERSION, app: MARKE.version, erstellt: new Date().toISOString(),
      daten: kopie({ abos: D.abos, routine: D.routine, folgen: D.folgen, einstellungen: e, playlists: D.playlists })
    };
  }

  function bereinigeAbo(x) {
    const a = { url: x.url, titel: text(x.titel, 300) || x.url, regel: ['news', 'normal', 'serie'].includes(x.regel) ? x.regel : 'normal', ts: zahl(x.ts, 0, 4e12) ? x.ts : Date.now() };
    if (einfach(x.sicht) && ['neueste', 'tage', 'alle'].includes(x.sicht.art)) {
      a.sicht = { art: x.sicht.art };
      for (const k of ['n', 't', 'max']) if (zahl(x.sicht[k], 0, 3650)) a.sicht[k] = x.sicht[k];
    }
    if (zahl(x.gehoertTage, -1, 3650)) a.gehoertTage = x.gehoertTage;
    if (zahl(x.tempo, 0.5, 3)) a.tempo = x.tempo;
    if (x.eigen === true) a.eigen = true;
    if (x.auto === true) a.auto = true;
    if (typeof x.nurTon === 'boolean') a.nurTon = x.nurTon;
    if (Array.isArray(x.reihe)) a.reihe = schluesselListe(x.reihe);
    if (x.sort === 'alt') a.sort = 'alt';
    return a;
  }

  function bereinigeFolge(x) {
    const z = {};
    if (zahl(x.pos, 0, 1e6)) z.pos = x.pos;
    if (zahl(x.gehoertAm, 0, 4e12)) z.gehoertAm = x.gehoertAm;
    if (zahl(x.ts, 0, 4e12)) z.ts = x.ts;
    for (const k of ['gehoert', 'arch', 'weg', 'fav']) if (typeof x[k] === 'boolean') z[k] = x[k];
    if (Array.isArray(x.lz)) {
      z.lz = x.lz.slice(0, MAX_LZ).filter(l => einfach(l) && zahl(l.pos, 0, 1e6))
        .map(l => ({ id: zahl(l.id, 0, 4e15) ? l.id : Date.now() + Math.random(), pos: l.pos, notiz: text(l.notiz, 120) || '', ts: zahl(l.ts, 0, 4e12) ? l.ts : 0 }));
    }
    const k = x.kopie;
    if (einfach(k) && netz(k.feed) && netz(k.audio) && typeof k.guid === 'string') {
      z.kopie = { feed: k.feed, guid: text(k.guid, 1000), titel: text(k.titel, 300) || '', podcast: text(k.podcast, 300) || '', bild: netz(k.bild) ? k.bild : '',
        dauer: zahl(k.dauer, 0, 1e6) ? k.dauer : 0, datum: zahl(k.datum, 0, 4e12) ? k.datum : 0, audio: k.audio, typ: text(k.typ, 60) || 'audio/mpeg',
        text: text(k.text, 600) || '', html: text(k.html, 8000) || '' };
    }
    return z;
  }

  // Playlisten: jeder Eintrag wird wie die Kopie einer Folge geprüft, der Schlüssel entsteht daraus neu.
  function bereinigePlaylists(liste) {
    const ids = new Set(), aus = [];
    for (const p of liste.slice(0, 100)) {
      const id = einfach(p) && /^[a-z0-9]{1,40}$/.test(p.id) ? p.id : '';
      if (!id || ids.has(id)) continue;
      ids.add(id);
      const da = new Set(), eintraege = [];
      for (const e of (Array.isArray(p.eintraege) ? p.eintraege : []).slice(0, 1000)) {
        const k = einfach(e) && einfach(e.kopie) ? bereinigeFolge({ kopie: e.kopie }).kopie : null;
        if (!k) continue;
        const key = k.feed + '|' + k.guid;
        if (da.has(key)) continue;
        da.add(key);
        delete k.text; delete k.html;
        eintraege.push({ key, kopie: k });
      }
      const regel = einfach(p.regel) ? playlisten.regelSauber(p.regel) : null;
      aus.push(Object.assign({ id, name: text(p.name, 60) || 'Playlist', eintraege: regel ? [] : eintraege }, regel ? { regel } : {}));
    }
    return aus;
  }
  const schluesselListe = x => Array.isArray(x) ? x.filter(k => typeof k === 'string' && k.length < 3000).slice(0, 500) : [];

  function bereinigeEinstellungen(x) {
    const e = {};
    if (typeof x.sprache === 'string' && SPRACHEN[x.sprache]) e.sprache = x.sprache;
    if (zahl(x.tempo, 0.5, 3)) e.tempo = x.tempo;
    if (zahl(x.alter, 1, 720)) e.alter = x.alter;
    if (zahl(x.sprungZ, 1, 300)) e.sprungZ = x.sprungZ;
    if (zahl(x.sprungV, 1, 300)) e.sprungV = x.sprungV;
    if (Array.isArray(x.suchsprachen)) e.suchsprachen = x.suchsprachen.filter(s => typeof s === 'string' && /^[a-z]{2}$/.test(s)).slice(0, 10);
    if (x.abosAnsicht === 'kompakt' || x.abosAnsicht === 'kacheln') e.abosAnsicht = x.abosAnsicht;
    if (typeof x.videoNurTon === 'boolean') e.videoNurTon = x.videoNurTon;
    if (typeof x.startbild === 'boolean') e.startbild = x.startbild;
    if (typeof x.standardPlaylist === 'string' && /^[a-z0-9]{1,40}$/.test(x.standardPlaylist)) e.standardPlaylist = x.standardPlaylist;
    if (Array.isArray(x.neuReihe)) e.neuReihe = schluesselListe(x.neuReihe);
    return e;
  }

  // „Weiterhören“ für den Geräte-Abgleich: dieselbe Prüfung wie für die Kopie einer Folge.
  function nurZuletzt(x) {
    if (!einfach(x)) return null;
    const k = bereinigeFolge({ kopie: x }).kopie;
    if (!k) return null;
    delete k.text; delete k.html;
    return Object.assign(k, { key: k.feed + '|' + k.guid, ts: zahl(x.ts, 0, 4e12) ? x.ts : 0 });
  }

  // Liefert { daten, zahlen } oder { fehler: 'falsch' | 'neuer' }. Verändert nichts.
  function pruefe(roh) {
    if (!einfach(roh) || roh.format !== FORMAT || !einfach(roh.daten) || typeof roh.version !== 'number') return { fehler: 'falsch' };
    if (roh.version > VERSION) return { fehler: 'neuer' };
    const d = roh.daten;
    if (!Array.isArray(d.abos) || !Array.isArray(d.routine) || !einfach(d.folgen) || !einfach(d.einstellungen)) return { fehler: 'falsch' };
    const abos = [], da = new Set();
    for (const x of d.abos.slice(0, MAX_ABOS)) {
      if (!einfach(x) || !netz(x.url) || da.has(x.url)) continue;
      da.add(x.url);
      abos.push(bereinigeAbo(x));
    }
    const routine = [...new Set(d.routine.filter(u => da.has(u)))];
    const folgen = {};
    for (const key of Object.keys(d.folgen).slice(0, MAX_FOLGEN)) {
      // Schlüssel sind „Feed-Adresse|Kennung“; alles andere (auch __proto__) fällt weg.
      const i = key.lastIndexOf('|');
      if (i < 0 || !netz(key.slice(0, i)) || !einfach(d.folgen[key])) continue;
      const z = bereinigeFolge(d.folgen[key]);
      if (Object.keys(z).length) folgen[key] = z;
    }
    const vals = Object.values(folgen);
    // Ältere Dateien und Geräte kennen keine Playlisten: dann bleibt das Feld weg und nichts wird überschrieben.
    const playlists = Array.isArray(d.playlists) ? bereinigePlaylists(d.playlists) : undefined;
    return {
      daten: { abos, routine, folgen, einstellungen: bereinigeEinstellungen(d.einstellungen), playlists },
      zahlen: { abos: abos.length, fav: vals.filter(z => z.fav).length, lz: vals.reduce((n, z) => n + (z.lz?.length || 0), 0), hoer: vals.filter(z => z.pos || z.gehoert).length, listen: playlists?.length || 0 },
      erstellt: typeof roh.erstellt === 'string' ? roh.erstellt : '', verworfen: d.abos.length - abos.length
    };
  }

  // Ersetzt Abos, Routine, Hörstände und Einstellungen. Zugang zum Vermittler und Zwischenspeicher bleiben, wie sie sind.
  function einspielen(daten) {
    D.abos = daten.abos; D.routine = daten.routine; D.folgen = daten.folgen;
    Object.assign(D.einstellungen, daten.einstellungen);
    if (daten.playlists) D.playlists = daten.playlists;
    store.sichern('abos', 'routine', 'folgen', 'einstellungen', 'playlists');
  }

  // Für „Rückgängig“: Stand vorher ganz festhalten (auch Vermittler, nur im Arbeitsspeicher) und wieder zurückspielen.
  const momentaufnahme = () => kopie({ abos: D.abos, routine: D.routine, folgen: D.folgen, einstellungen: D.einstellungen, playlists: D.playlists });
  function zurueck(m) {
    D.abos = m.abos; D.routine = m.routine; D.folgen = m.folgen; D.einstellungen = m.einstellungen; D.playlists = m.playlists;
    store.sichern('abos', 'routine', 'folgen', 'einstellungen', 'playlists');
  }

  window.sicherung = { FORMAT, VERSION, erzeuge, pruefe, einspielen, momentaufnahme, zurueck, nurEinstellungen: bereinigeEinstellungen, nurZuletzt };
})();
