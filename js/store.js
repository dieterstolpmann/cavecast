// Speicher. Nutzerdaten (abos, routine, folgen, einstellungen) getrennt vom Zwischenspeicher (cache),
// damit später nur die Nutzerdaten abgeglichen werden müssen. Jeder Eintrag trägt eine Änderungszeit (ts).
(function () {
  const test = localStorage.getItem('pp.testmodus') === '1';
  const raum = test ? 'pp-test:' : 'pp:';
  const lies = (k, leer) => {
    try { return JSON.parse(localStorage.getItem(raum + k)) ?? leer; } catch { return leer; }
  };
  const daten = {
    abos: lies('abos', []),
    routine: lies('routine', []),
    playlists: lies('playlists', []),
    folgen: lies('folgen', {}),
    einstellungen: Object.assign({ sprache: navigator.language.startsWith('de') ? 'de' : 'en', tempo: 1, alter: 36, sprungZ: 10, sprungV: 30 }, lies('einstellungen', {})),
    versatz: test ? lies('versatz', 0) : 0
  };
  const cache = lies('cache', {});

  function sichern(k, wert) {
    try { localStorage.setItem(raum + k, JSON.stringify(wert)); }
    catch { window.dispatchEvent(new Event('speicher-voll')); }
  }
  // Der Abgleich hört mit, was sich geändert hat.
  const gesichert = namen => window.dispatchEvent(new CustomEvent('gesichert', { detail: namen }));

  window.store = {
    test, daten, cache,
    // Die eine Uhr der App: alles, was Alter oder Datum prüft, fragt hier.
    jetzt: () => Date.now() + daten.versatz,
    sichern: (...namen) => { namen.forEach(n => sichern(n, n === 'cache' ? cache : daten[n])); gesichert(namen); },
    lokal: lies, lokalSichern: sichern,   // nur für dieses Gerät (z. B. wann zuletzt abgeglichen wurde)
    folge(key) { return daten.folgen[key] || {}; },
    setzeFolge(key, werte) {
      daten.folgen[key] = Object.assign({}, daten.folgen[key], werte, { ts: Date.now() });
      sichern('folgen', daten.folgen);
      gesichert(['folgen']);
    },
    testLoeschen() {
      Object.keys(localStorage).filter(k => k.startsWith('pp-test:')).forEach(k => localStorage.removeItem(k));
      indexedDB.deleteDatabase('pp-test-dateien');
      indexedDB.deleteDatabase('pp-test-notizen');
    }
  };
})();
