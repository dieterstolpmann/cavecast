// Abgleich zwischen den eigenen Geräten über den Vermittler (Cloudflare KV). Standardmäßig aus.
// Je Person ein eigener Profil-Schlüssel: daraus entstehen die Kennung, unter der der Stand liegt, und der Schlüssel,
// mit dem er auf dem Gerät verschlüsselt wird. Bei Cloudflare liegt nur unlesbarer Text.
// Zusammenführen: Abos, Morgenroutine und Einstellungen je als Ganzes, der jüngere gewinnt; Folgen je Folge nach ts.
// So geht auch dann nichts verloren, wenn Cloudflare kurz einen älteren Stand liefert: der jüngere wird erneut geschrieben.
(function () {
  const D = store.daten;
  const TEILE = ['abos', 'routine', 'einstellungen', 'playlists'];
  const BALD = 5000, SPAETER = 120000;
  let uhr = null, faellig = 0, laufend = null, nochmal = false, uebernimmt = false;
  // Für den Hinweis oben: nur was in dieser Sitzung bei sichtbarer App schiefging. Ein einzelner Netz-Aussetzer zählt nicht.
  let stoerung = '', aussetzer = 0;
  const ruhe = () => { stoerung = ''; aussetzer = 0; };
  function bewerte(fehler) {
    if (!fehler || fehler === 'nochNicht') return ruhe();
    if (document.hidden) return;
    if (fehler !== 'netz') { stoerung = fehler; return; }
    if (++aussetzer > 1) stoerung = fehler;
    plane(aussetzer > 1 ? 60000 : 10000);
  }

  const profil = () => D.einstellungen.abgleich?.profil || '';
  const an = () => !!(profil() && D.einstellungen.vermittler);
  const stand = store.lokal('abgleich', { t: {}, sig: {}, ok: 0, fehler: '' });
  const merke = () => store.lokalSichern('abgleich', stand);
  const melde = () => window.dispatchEvent(new Event('abgleich-stand'));

  // Gleicher Inhalt = gleiche Zeichenkette, unabhängig von der Reihenfolge der Felder.
  const fest = x => Array.isArray(x) ? `[${x.map(fest).join(',')}]`
    : x && typeof x === 'object' ? `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + fest(x[k])).join(',')}}`
      : JSON.stringify(x);
  // Titel und ts eines Abos ändern sich auch ohne Zutun (neuer Feed), sie zählen nicht als Änderung.
  const ohneBeiwerk = abos => abos.map(a => Object.assign({}, a, { ts: undefined, titel: undefined }));
  // Die feste Liste zählt nur mit Inhalt: dass sie angelegt oder benannt wurde, ist keine Änderung.
  const ohneFeste = listen => listen.filter(p => p.id !== 'standard' || p.eintraege.length).map(p => p.id === 'standard' ? Object.assign({}, p, { name: undefined }) : p);
  const abdruck = teil => fest(teil === 'abos' ? ohneBeiwerk(D.abos) : teil === 'routine' ? D.routine : teil === 'playlists' ? ohneFeste(D.playlists) : sicherung.nurEinstellungen(D.einstellungen));

  // ---- Schlüssel und Verschlüsselung ----
  const roh = s => new TextEncoder().encode(s);
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const kennung = async () => hex(await crypto.subtle.digest('SHA-256', roh('cavecast-id:' + profil())));
  const geheim = async () => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', roh('cavecast-daten:' + profil())), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function zu(text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const dicht = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await geheim(), roh(text)));
    const alles = new Uint8Array(12 + dicht.length);
    alles.set(iv); alles.set(dicht, 12);
    let s = '';
    for (let i = 0; i < alles.length; i += 30000) s += String.fromCharCode(...alles.subarray(i, i + 30000));
    return btoa(s);
  }
  async function auf(text) {
    const alles = Uint8Array.from(atob(text), z => z.charCodeAt(0));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: alles.subarray(0, 12) }, await geheim(), alles.subarray(12)));
  }

  async function adresse() {
    const v = D.einstellungen.vermittler;
    return `${v.adresse}?key=${encodeURIComponent(v.schluessel)}&profil=${await kennung()}`;
  }
  const grund = status => status === 400 || status === 405 ? 'alt' : status === 503 ? 'speicher' : status === 403 ? 'schluessel' : status === 429 ? 'voll' : 'netz';
  async function hole() {
    const antwort = await fetch(await adresse(), { cache: 'no-store' });
    if (antwort.status === 204) return null;
    if (antwort.status !== 200) throw new Error(grund(antwort.status));
    try { return JSON.parse(await auf(await antwort.text())); } catch { throw new Error('unlesbar'); }
  }

  // ---- Stand ----
  const dokument = () => ({ v: 1, t: Object.assign({}, stand.t), daten: sicherung.erzeuge().daten, zuletzt: D.einstellungen.zuletzt || null });
  // Fremde Daten: alles geht durch denselben Filter wie eine Sicherungsdatei.
  function geprueft(doc) {
    if (!doc || doc.v !== 1) return null;
    const r = sicherung.pruefe({ format: sicherung.FORMAT, version: sicherung.VERSION, daten: doc.daten });
    if (r.fehler) return null;
    const t = {};
    for (const k of TEILE) t[k] = Number.isFinite(doc.t?.[k]) ? doc.t[k] : 0;
    return { t, daten: r.daten, zuletzt: sicherung.nurZuletzt(doc.zuletzt) };
  }
  const vergleich = g => fest({ t: g.t, abos: ohneBeiwerk(g.daten.abos), routine: g.daten.routine, playlists: g.daten.playlists || [], folgen: g.daten.folgen, einstellungen: g.daten.einstellungen, zuletzt: g.zuletzt });

  // Fremden Stand einarbeiten. Ohne await: dazwischen darf sich nichts ändern.
  function mische(fern) {
    const erstes = !!D.einstellungen.abgleich.neu, geaendert = new Set();
    if (erstes) {
      // Gerät neu gekoppelt: Abos beider Seiten zusammenlegen, sonst gilt das Profil.
      const extra = D.abos.filter(a => !fern.daten.abos.some(b => b.url === a.url));
      D.abos = fern.daten.abos.concat(extra);
      if (fern.daten.routine.length) D.routine = fern.daten.routine;
      Object.assign(D.einstellungen, fern.daten.einstellungen);
      for (const k of TEILE) stand.t[k] = fern.t[k];
      if (extra.length) stand.t.abos = Date.now();
      // Playlisten beider Seiten: gleiche Liste (gleiche Kennung) wird zusammengelegt, andere kommen dazu.
      const vonDort = fern.daten.playlists || [], hier = D.playlists;
      let ergaenzt = false;
      D.playlists = vonDort.map(p => {
        const mehr = (hier.find(x => x.id === p.id)?.eintraege || []).filter(e => !p.eintraege.some(f => f.key === e.key));
        ergaenzt = ergaenzt || mehr.length > 0;
        return Object.assign({}, p, { eintraege: p.eintraege.concat(mehr) });
      });
      const nurHier = hier.filter(p => !vonDort.some(x => x.id === p.id));
      D.playlists.push(...nurHier);
      if (ergaenzt || nurHier.length) stand.t.playlists = Date.now();
      geaendert.add('abos').add('routine').add('einstellungen').add('playlists');
      delete D.einstellungen.abgleich.neu;
    } else {
      for (const k of TEILE) {
        if (!(fern.t[k] > (stand.t[k] || 0)) || fern.daten[k] === undefined) continue;
        if (k === 'einstellungen') Object.assign(D.einstellungen, fern.daten.einstellungen);
        else D[k] = fern.daten[k];
        stand.t[k] = fern.t[k];
        geaendert.add(k);
      }
    }
    for (const [key, z] of Object.entries(fern.daten.folgen)) {
      if (!D.folgen[key] || (z.ts || 0) > (D.folgen[key].ts || 0)) { D.folgen[key] = z; geaendert.add('folgen'); }
    }
    if (fern.zuletzt && (erstes || fern.zuletzt.ts > (D.einstellungen.zuletzt?.ts || 0))) {
      if (fest(fern.zuletzt) !== fest(D.einstellungen.zuletzt)) { D.einstellungen.zuletzt = fern.zuletzt; geaendert.add('einstellungen'); }
    }
    D.routine = D.routine.filter(u => D.abos.some(a => a.url === u));
    for (const url of Object.keys(store.cache)) if (!D.abos.some(a => a.url === url)) { delete store.cache[url]; geaendert.add('cache'); }
    for (const k of TEILE) stand.sig[k] = abdruck(k);
    if (geaendert.size) {
      uebernimmt = true;
      store.sichern(...geaendert);
      uebernimmt = false;
    }
    merke();
    return geaendert.size > 0;
  }

  async function einmal() {
    const fern = geprueft(await hole());
    // Frisch gekoppelt und noch nichts da (Cloudflare braucht bis zu einer Minute): auf keinen Fall den leeren Stand hochladen.
    if (D.einstellungen.abgleich.neu && !fern) throw new Error('nochNicht');
    // Während jemand zieht oder wischt, nichts unter dem Finger ändern.
    if (window.abgleichBlockiert?.()) return plane(BALD);
    if (fern && mische(fern)) window.dispatchEvent(new Event('abgeglichen'));
    const meins = geprueft(dokument());
    if (!fern || vergleich(meins) !== vergleich(fern)) {
      const antwort = await fetch(await adresse(), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: await zu(JSON.stringify(dokument())) });
      if (!antwort.ok) throw new Error(grund(antwort.status));
    }
    stand.ok = Date.now();
  }

  function abgleiche() {
    if (!an()) return Promise.resolve(false);
    if (laufend) { nochmal = true; return laufend; }
    clearTimeout(uhr); uhr = null;
    return laufend = einmal()
      .then(() => { stand.fehler = ''; bewerte(''); return true; }, e => {
        stand.fehler = ['alt', 'speicher', 'schluessel', 'voll', 'netz', 'unlesbar', 'nochNicht'].includes(e.message) ? e.message : 'netz';
        bewerte(stand.fehler);
        if (stand.fehler === 'nochNicht') plane(30000);
        return false;
      })
      .finally(() => {
        laufend = null; merke(); melde();
        if (nochmal) { nochmal = false; plane(BALD); }
      });
  }

  function plane(ms) {
    if (!an()) return;
    const wann = Date.now() + ms;
    if (uhr && faellig <= wann) return;
    clearTimeout(uhr);
    faellig = wann;
    uhr = setTimeout(() => { uhr = null; abgleiche(); }, ms);
  }

  // Jede eigene Änderung: Zeitpunkt je Teil festhalten und den nächsten Abgleich vormerken.
  addEventListener('gesichert', e => {
    if (!an() || uebernimmt) return;
    let bald = false;
    for (const k of TEILE) {
      if (!e.detail.includes(k)) continue;
      const neu = abdruck(k);
      if (neu === stand.sig[k]) continue;
      stand.sig[k] = neu; stand.t[k] = Date.now(); bald = true;
      merke();
    }
    if (bald) plane(BALD);
    else if (e.detail.some(k => k === 'folgen' || k === 'einstellungen')) plane(SPAETER);
  });

  function beginne(profilSchluessel, neu) {
    D.einstellungen.abgleich = neu ? { profil: profilSchluessel, neu: true } : { profil: profilSchluessel };
    // neu gekoppelt = das Profil geht vor (0); selbst eingeschaltet = dieses Gerät ist der Anfang.
    for (const k of TEILE) { stand.t[k] = neu ? 0 : Date.now(); stand.sig[k] = abdruck(k); }
    stand.ok = 0; stand.fehler = '';
    ruhe();
    merke();
    store.sichern('einstellungen');
  }

  // Kann der Vermittler den Abgleich? '' = ja, sonst der Grund.
  async function pruefeVermittler() {
    const v = D.einstellungen.vermittler;
    try {
      const antwort = await fetch(`${v.adresse}?key=${encodeURIComponent(v.schluessel)}&profil=${'0'.repeat(64)}`, { cache: 'no-store' });
      return antwort.status === 200 || antwort.status === 204 ? '' : grund(antwort.status);
    } catch { return 'netz'; }
  }

  async function einschalten() {
    const fehler = await pruefeVermittler();
    if (fehler) return fehler;
    beginne(hex(crypto.getRandomValues(new Uint8Array(18))), false);
    await abgleiche();
    return stand.fehler;
  }

  function ausschalten() {
    delete D.einstellungen.abgleich;
    ruhe();
    clearTimeout(uhr); uhr = null;
    store.sichern('einstellungen');
  }

  // Koppel-Link für das eigene zweite Gerät: …#geraet=<Adresse, Vermittler-Schlüssel, Profil-Schlüssel>
  const link = () => an() ? `${location.origin}${location.pathname}#geraet=${btoa(JSON.stringify([D.einstellungen.vermittler.adresse, D.einstellungen.vermittler.schluessel, profil()]))}` : '';
  function liesLink(text) {
    const m = /#geraet=([A-Za-z0-9+/=]+)/.exec(text);
    if (!m) return null;
    try {
      const [adr, key, p] = JSON.parse(atob(m[1]));
      return /^https?:\/\//i.test(adr) && typeof key === 'string' && /^[0-9a-f]{36}$/.test(p) ? { vermittler: { adresse: adr, schluessel: key }, profil: p } : null;
    } catch { return null; }
  }
  // Wurde die App über einen Koppel-Link geöffnet? Liefert '' (nein oder abgelehnt), 'ok' oder den Grund.
  async function nimmKopplung() {
    const k = liesLink(location.hash);
    if (!k) return '';
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!await assistent.frageKopplung(k.vermittler.adresse)) return '';
    const vorher = D.einstellungen.vermittler;
    D.einstellungen.vermittler = k.vermittler;
    const fehler = await pruefeVermittler();
    if (fehler) { D.einstellungen.vermittler = vorher; return fehler; }
    beginne(k.profil, true);
    await abgleiche();
    return stand.fehler || 'ok';
  }

  document.addEventListener('visibilitychange', () => { abgleiche(); });
  addEventListener('online', () => { abgleiche(); });
  addEventListener('offline', ruhe);
  // Nach dem Anhalten bald abgleichen, damit das andere Gerät die Stelle kennt.
  let lief = false;
  addEventListener('player', () => {
    const laeuft = !window.player.ton.paused;
    if (lief && !laeuft) plane(BALD);
    lief = laeuft;
  });

  window.abgleich = { an, stand: () => stand, stoerung: () => stoerung, abgleiche, einschalten, ausschalten, link, nimmKopplung };
})();
