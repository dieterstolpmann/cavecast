// Gemeinsames Gerüst aller eigenen Apps. Original: Werkstatt-Projekt „App-Aussehen“, Ordner Grundlage.
// In jede App kopiert, damit sie eigenständig bleibt und ohne Netz startet. Änderungen zuerst im Original.
//
// Stellt window.Geruest bereit: Darstellung (Standard / Hell / Dunkel), Linien-Symbole, „Weitere Apps“.
// Gehört in den <head>, damit beim Start nichts aufblitzt:
//   <script src="js/geruest.js"></script>
//   <script>Geruest.start({ app: 'cirrus', farbe: { hell: '#cfe6fb', dunkel: '#1b2c4d' } });</script>
// Danach steht am <html> data-thema="hell" oder "dunkel"; die App legt dafür ihre Farben fest (siehe css/geruest.css).
(function () {
  var geraetDunkel = window.matchMedia('(prefers-color-scheme: dark)');
  var app = '', farbe = null;

  // Der App-Name steht vorne, weil sich die Web-Apps unter github.io den Browser-Speicher teilen.
  var schluessel = function () { return app + '.darstellung'; };
  function darstellung() {
    var w = null;
    try { w = localStorage.getItem(schluessel()); } catch (e) { /* kein Speicher */ }
    return w === 'hell' || w === 'dunkel' ? w : 'standard';
  }
  function thema() {
    var w = darstellung();
    return w !== 'standard' ? w : geraetDunkel.matches ? 'dunkel' : 'hell';
  }
  function anwenden() {
    var t = thema();
    document.documentElement.setAttribute('data-thema', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && farbe) meta.setAttribute('content', farbe[t]);
    document.dispatchEvent(new CustomEvent('geruest:thema', { detail: t }));
  }
  function setzeDarstellung(w) {
    try {
      if (w === 'hell' || w === 'dunkel') localStorage.setItem(schluessel(), w);
      else localStorage.removeItem(schluessel());
    } catch (e) { /* Speicher voll */ }
    anwenden();
  }
  function start(einstellungen) {
    app = einstellungen.app;
    farbe = einstellungen.farbe || null;
    anwenden();
    if (geraetDunkel.addEventListener) geraetDunkel.addEventListener('change', anwenden);
  }

  // ---------- Linien-Symbole (24er-Raster, Farbe wie die Schrift) ----------
  var PFADE = {
    hilfe: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01"/>',
    sprache: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18"/>',
    darstellung: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
    daten: '<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6"/>',
    zurueck: '<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-3"/>',
    besen: '<path d="M19 4l-7 7M9 10l5 5-3 5H4c3-2 3-4 5-10z"/>',
    stern: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2L6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>',
    quelle: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    laden: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
    hoch: '<path d="M12 20V9M7.5 13L12 8.5l4.5 4.5M5 4h14"/>',
    neu: '<path d="M19 8a8 8 0 1 0 1 5M20 3v5h-5"/>',
    pfeil: '<path d="M9 5l7 7-7 7"/>'
  };
  function symbol(name, groesse) {
    var g = groesse || 22;
    return '<svg viewBox="0 0 24 24" width="' + g + '" height="' + g + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PFADE[name] + '</svg>';
  }

  // ---------- Weitere Apps ----------
  // Die Liste steht nur hier. Kommt eine App dazu, ziehen die anderen mit ihrem nächsten Update nach.
  // Nur öffentliche Apps: Diese Datei liegt in öffentlichen Apps. Bilder: img/apps/<id>.png in der jeweiligen App.
  var SEITE = 'https://dieterstolpmann.github.io/';
  var FAMILIE = [
    { id: 'cirrus', name: 'Cirrus', text: { de: 'Wetter im Browser', en: 'Weather in the browser' },
      links: [[{ de: 'Öffnen und installieren', en: 'Open and install' }, SEITE + 'wetter-app/']] },
    { id: 'nimbus', name: 'Nimbus', text: { de: 'Wetter als Android-App', en: 'Weather as an Android app' },
      links: [[{ de: 'Herunterladen', en: 'Download' }, SEITE + 'nimbus-app/']] },
    { id: 'caveplanner', name: 'CAVEplanner', text: { de: 'Haushalt, Einkauf, To-dos', en: 'Household, shopping, to-dos' },
      links: [[{ de: 'Öffnen', en: 'Open' }, SEITE + 'caveplanner/'], [{ de: 'Selbst einrichten', en: 'Set up your own' }, SEITE + 'caveplanner/?einrichten=an']] },
    { id: 'cavecast', name: 'CAVEcast', text: { de: 'Podcasts und Videocasts', en: 'Podcasts and videocasts' },
      links: [[{ de: 'Öffnen und installieren', en: 'Open and install' }, SEITE + 'cavecast/']] }
  ];
  var ALLE = { id: 'alle', name: { de: 'Alle Apps', en: 'All apps' }, text: { de: 'Übersichtsseite', en: 'Overview page' },
    links: [[{ de: 'Ansehen', en: 'View' }, SEITE]] };
  // Liste ohne die eigene App, Texte in der gewünschten Sprache.
  function weitere(sprache) {
    var s = function (x) { return typeof x === 'string' ? x : x[sprache] || x.de; };
    return FAMILIE.filter(function (f) { return f.id !== app; }).concat([ALLE]).map(function (f) {
      return { id: f.id, name: s(f.name), text: s(f.text),
        links: f.links.map(function (l) { return [s(l[0]), l[1]]; }) };
    });
  }

  window.Geruest = { start: start, darstellung: darstellung, thema: thema, setzeDarstellung: setzeDarstellung, symbol: symbol, weitere: weitere };
})();
