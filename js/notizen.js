// Shownotes je Folge (IndexedDB): im gemeinsamen Browser-Speicher (localStorage) wäre dafür nur für wenige Folgen Platz.
// Gespeichert wird der Text aus dem Feed; gefiltert wird er erst beim Anzeigen (feeds.sauber).
(function () {
  let db = null;
  const bereit = new Promise(fertig => {
    const a = indexedDB.open((store.test ? 'pp-test' : 'pp') + '-notizen', 1);
    a.onupgradeneeded = () => a.result.createObjectStore('notizen');
    a.onsuccess = () => { db = a.result; db.onversionchange = () => db.close(); fertig(); };
    a.onerror = () => fertig();
  });

  window.notizen = {
    async merke(feed, folgen) {
      // Sofort abschreiben: der Aufrufer leert die Texte danach, noch bevor hier gespeichert ist.
      const paare = folgen.map(f => [f.html || '', feed + '|' + f.guid]);
      await bereit;
      if (!db) return;
      const ablage = db.transaction('notizen', 'readwrite').objectStore('notizen');
      for (const [html, key] of paare) ablage.put(html, key);
    },
    // undefined = noch nie gesehen, '' = die Folge hat keine Shownotes.
    async lies(key) {
      await bereit;
      if (!db) return undefined;
      return new Promise(fertig => {
        const a = db.transaction('notizen').objectStore('notizen').get(key);
        a.onsuccess = () => fertig(a.result);
        a.onerror = () => fertig(undefined);
      });
    }
  };
})();
