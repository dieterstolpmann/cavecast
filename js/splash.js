// Startbild wie beim CAVEplanner: geht nach 2 Sekunden weg; solange ein Finger (oder die Maus)
// gedrückt ist, bleibt es stehen. ?splash=aus überspringt es (für Tests).
(function () {
  const el = document.getElementById('splash');
  const q = location.search;
  if (q.includes('splash=aus') || (navigator.webdriver && !q.includes('splash=an'))) { el.remove(); return; }
  const texte = SPRACHEN[store.daten.einstellungen.sprache] || SPRACHEN.de;
  el.querySelectorAll('[data-text]').forEach(x => { x.textContent = texte[x.dataset.text]; });
  document.getElementById('splashTitel').textContent = MARKE.name;
  document.getElementById('splashVersion').textContent = 'v' + MARKE.version;

  let uhr, weg = false;
  const halten = () => clearTimeout(uhr);
  function ausblenden() {
    if (weg) return;
    weg = true;
    clearTimeout(uhr);
    removeEventListener('pointerdown', halten);
    removeEventListener('pointerup', ausblenden);
    removeEventListener('pointercancel', ausblenden);
    el.classList.add('splash-weg');
    setTimeout(() => el.remove(), 500);
  }
  addEventListener('pointerdown', halten);
  addEventListener('pointerup', ausblenden);
  addEventListener('pointercancel', ausblenden);
  el.addEventListener('contextmenu', e => e.preventDefault());
  uhr = setTimeout(ausblenden, 2000);
})();
