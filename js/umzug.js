// Nur in der Android-App, nur einmal: Bis App 0.11.6 lag die Web-App in der APK und hatte ihren eigenen Speicher
// (Adresse https://localhost). Ab App 1.0 zeigt die APK diese Webseite. Die kleine Seite in der APK liest den alten
// Speicher und reicht ihn hinter dem „#“ hierher (das verlässt das Gerät nicht). Muss als erstes Skript laufen.
(function () {
  if (!window.Capacitor || !/CAVEcast-Android\//.test(navigator.userAgent)) return;
  if (location.hash.startsWith('#umzug=')) {
    if (!localStorage.getItem('pp.umzug')) {
      try {
        const alt = JSON.parse(decodeURIComponent(location.hash.slice('#umzug='.length)));
        for (const [name, wert] of Object.entries(alt)) localStorage.setItem(name, wert);
      } catch { /* unlesbar: die App startet leer, der alte Speicher bleibt unberührt */ }
      localStorage.setItem('pp.umzug', '1');
    }
    history.replaceState(history.state, '', location.pathname + location.search);
  } else if (!localStorage.getItem('pp.umzug') && !localStorage.getItem('pp:abos')) {
    location.replace('https://localhost/offline.html'); // genau so, sonst liefert die App die Seite nicht aus
  }
})();
