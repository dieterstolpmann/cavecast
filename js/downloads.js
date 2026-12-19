// Heruntergeladene Folgen (IndexedDB). Erst direkt beim Anbieter, sonst über den Vermittler.
(function () {
  const einst = () => store.daten.einstellungen.vermittler;
  window.vermittler = {
    hat: () => !!einst(),
    adresse: url => einst() ? `${einst().adresse}?key=${encodeURIComponent(einst().schluessel)}&url=${encodeURIComponent(url)}` : null
  };

  const info = new Map(), laufend = new Set();
  let db = null, objekt = '';
  const melde = () => dispatchEvent(new Event('downloads'));

  const bereit = new Promise(fertig => {
    const a = indexedDB.open((store.test ? 'pp-test' : 'pp') + '-dateien', 1);
    a.onupgradeneeded = () => { a.result.createObjectStore('dateien'); a.result.createObjectStore('info'); };
    a.onerror = () => fertig();
    a.onsuccess = () => {
      db = a.result;
      db.onversionchange = () => db.close();
      const z = db.transaction('info').objectStore('info').openCursor();
      z.onsuccess = () => {
        const c = z.result;
        if (c) { info.set(c.key, c.value); c.continue(); } else { fertig(); melde(); }
      };
    };
  });

  const schreibe = tun => new Promise((ok, nein) => {
    const t = db.transaction(['dateien', 'info'], 'readwrite');
    tun(t.objectStore('dateien'), t.objectStore('info'));
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => nein(t.error);
  });

  async function hole(url) {
    let antwort;
    try {
      antwort = await fetch(url);
    } catch (fehler) {
      if (!navigator.onLine) throw fehler;
      const umweg = vermittler.adresse(url);
      if (!umweg) throw Object.assign(new Error('gesperrt'), { gesperrt: true });
      antwort = await fetch(umweg);
    }
    if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
    const datei = await antwort.blob();
    if (datei.type.startsWith('text/html')) throw new Error('keine Mediendatei');
    return datei;
  }

  window.downloads = {
    bereit,
    hat: key => info.has(key),
    laedt: key => laufend.has(key),
    eintraege: () => [...info],
    groesse: () => [...info.values()].reduce((s, i) => s + i.groesse, 0),
    // warArchiviert: von Hand aus dem Archiv geladen, dann räumt die Automatik sie nicht gleich weg.
    async lade(f, warArchiviert) {
      await bereit;
      if (info.has(f.key) || laufend.has(f.key)) return;
      laufend.add(f.key);
      melde();
      try {
        const datei = await hole(f.audio);
        const eintrag = { groesse: datei.size, war: !!warArchiviert, feed: f.feed };
        await schreibe((d, i) => { d.put(datei, f.key); i.put(eintrag, f.key); });
        info.set(f.key, eintrag);
        navigator.storage?.persist?.();
      } finally {
        laufend.delete(f.key);
        melde();
      }
    },
    async loesche(key) {
      if (!info.has(key)) return;
      info.delete(key);
      await schreibe((d, i) => { d.delete(key); i.delete(key); }).catch(() => {});
      melde();
    },
    async alleLoeschen() {
      for (const key of [...info.keys()]) await this.loesche(key);
    },
    // Adresse zum Abspielen der gespeicherten Datei; leer, wenn sie fehlt.
    quelle: key => new Promise(fertig => {
      if (!db) return fertig('');
      const a = db.transaction('dateien').objectStore('dateien').get(key);
      a.onerror = () => fertig('');
      a.onsuccess = () => {
        if (!a.result) return fertig('');
        if (objekt) URL.revokeObjectURL(objekt);
        fertig(objekt = URL.createObjectURL(a.result));
      };
    })
  };
})();
