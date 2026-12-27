// Nur in der Android-App, nur einmal: Bis App 0.11.6 lag die Web-App in der APK und hatte ihren eigenen Speicher
// (Adresse https://localhost). Ab App 1.0 zeigt die APK diese Webseite. Die kleine Seite in der APK liest den alten
// Speicher und reicht ihn hinter dem „#“ hierher (das verlässt das Gerät nicht). Ab App 1.1 gepackt (#umzugz=),
// sonst wird die Adresse bei langem Hörverlauf zu lang. Muss als erstes Skript laufen.
(function () {
  if (!window.Capacitor || !/CAVEcast-Android\//.test(navigator.userAgent)) return;
  const da = /^#umzug(z?)=(.*)$/.exec(location.hash);
  if (!da) {
    if (!localStorage.getItem('pp.umzug') && !localStorage.getItem('pp:abos')) {
      location.replace('https://localhost/offline.html'); // genau so, sonst liefert die App die Seite nicht aus
    }
    return;
  }
  if (localStorage.getItem('pp.umzug')) return history.replaceState(history.state, '', location.pathname + location.search);
  window.stop(); // Kein weiteres Skript dieser Seite, bis die Daten da sind: Sie dürfen nichts überschreiben.
  (async () => {
    try {
      let text;
      if (da[1]) {
        const bytes = Uint8Array.from(atob(da[2]), c => c.charCodeAt(0));
        text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      } else text = decodeURIComponent(da[2]);
      for (const [name, wert] of Object.entries(JSON.parse(text))) localStorage.setItem(name, wert);
    } catch { /* unlesbar: die App startet leer, der alte Speicher bleibt unberührt */ }
    localStorage.setItem('pp.umzug', '1');
    location.replace(location.pathname + location.search); // neu laden, jetzt mit den Daten
  })();
})();
