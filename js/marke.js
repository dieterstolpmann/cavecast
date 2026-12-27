// Name und Logo stehen hier, außerdem im <title> und Startbild der index.html und in manifest.webmanifest.
// Die Farben stehen oben in css/app.css.
window.MARKE = {
  name: 'CAVEcast',
  claim: 'Custom Audio & Video Experience',
  logo: 'img/icon-192.png',
  version: '0.11.6',
  // Steht neben der Version (Fußzeile, Startbild), damit man Web-App und Android-App unterscheiden kann.
  art: window.Capacitor ? 'APK' : 'Web',
  // Adresse für kopierte Links. In der Android-App wäre die eigene Adresse „localhost“ und für andere Geräte nutzlos.
  adresse: window.Capacitor ? 'https://dieterstolpmann.github.io/cavecast/' : location.origin + location.pathname
};
