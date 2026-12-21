// Playlisten: mehrere benannte Listen, eine davon Standard (dorthin geht das Wischen nach rechts).
// Jeder Eintrag trägt eine Kopie der Angaben der Folge, damit er auch bleibt, wenn der Anbieter sie nicht mehr listet.
(function () {
  const D = store.daten;
  const STANDARD = 'standard';   // feste Kennung der ersten Liste: zwei Geräte legen so dieselbe an, nicht zwei
  const sichern = () => store.sichern('playlists');
  const finde = id => D.playlists.find(p => p.id === id);
  const standardId = () => finde(D.einstellungen.standardPlaylist)?.id || D.playlists[0]?.id || '';

  function neu(name, id) {
    const p = { id: id || 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.slice(0, 60), eintraege: [] };
    D.playlists.push(p);
    sichern();
    return p;
  }

  window.playlisten = {
    alle: () => D.playlists,
    finde, neu, standardId,
    // Gibt es noch keine, wird die Standard-Liste beim ersten Gebrauch angelegt.
    standard: name => finde(standardId()) || neu(name, STANDARD),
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
      if (!p || p.eintraege.some(e => e.key === key)) return false;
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
      if (!p || !name.trim()) return;
      p.name = name.trim().slice(0, 60);
      sichern();
    },
    loesche(id) {
      const stelle = D.playlists.findIndex(p => p.id === id);
      if (stelle < 0) return null;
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
      D.einstellungen.standardPlaylist = id;
      store.sichern('einstellungen');
    }
  };
})();
