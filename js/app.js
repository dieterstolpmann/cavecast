// Oberfläche.
(function () {
  const D = store.daten;
  const $ = id => document.getElementById(id);
  const inhalt = $('inhalt'), blatt = $('blatt');
  const TAG = 86400000;
  let seite = 'heute', offen = null, bauen = false, mehrOffen = false, laedt = 0, laufend = null, blattArt = '', archivAuf = false;

  // Untere Leiste wie beim CAVEplanner: Linien-Symbol mit kleinem Wort, „Menü“ ganz rechts.
  const symbol = i => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i}</svg>`;
  const LEISTE = [
    ['heute', 'heute', symbol('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>')],
    ['abos', 'abos', symbol('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')],
    ['suche', 'suche', symbol('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')],
    ['einstellungen', 'menue', symbol('<path d="M3 6h18M3 12h18M3 18h18"/>')],
  ];

  // Stand der Suche, bleibt beim Seitenwechsel erhalten.
  const fund = { begriff: '', treffer: null, laeuft: false, fehler: false, holt: new Set() };

  const t = (k, werte = {}) => {
    let s = SPRACHEN[D.einstellungen.sprache]?.[k] ?? SPRACHEN.de[k] ?? k;
    for (const [n, w] of Object.entries(werte)) s = s.replace('{' + n + '}', w);
    return s;
  };
  // Alles aus Feeds ist fremder Text und wird vor dem Anzeigen entschärft.
  const esc = s => String(s ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));
  const datum = ms => ms ? new Date(ms).toLocaleDateString(t('_ort'), { weekday: 'short', day: '2-digit', month: '2-digit' }) : '';
  const minuten = s => s ? t('minuten', { n: Math.max(1, Math.round(s / 60)) }) : '';
  const uhr = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const bildHtml = (url, name, klasse = 'bild') => url
    ? `<img class="${klasse}" src="${esc(url)}" alt="" loading="lazy" data-ersatz="${esc(name.slice(0, 1))}">`
    : `<span class="${klasse}">${esc(name.slice(0, 1))}</span>`;
  document.addEventListener('error', e => {
    const b = e.target;
    if (b.tagName === 'IMG' && b.dataset.ersatz !== undefined) {
      const s = document.createElement('span');
      s.className = b.className;
      s.textContent = b.dataset.ersatz;
      b.replaceWith(s);
    }
  }, true);

  let meldeUhr, rueckgaengig = null;
  // Mit „knopf“ erscheint ein Rückgängig-Knopf in der Meldung (dann 7 s statt 4 s).
  function melde(text, knopf, tun, art) {
    rueckgaengig = tun || null;
    $('meldung').dataset.art = art || '';
    $('meldung').textContent = text;
    if (knopf) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.tun = 'rueckgaengig'; b.textContent = knopf;
      $('meldung').append(' ', b);
    }
    $('meldung').hidden = false;
    clearTimeout(meldeUhr);
    meldeUhr = setTimeout(() => { $('meldung').hidden = true; rueckgaengig = null; }, knopf ? 7000 : 4000);
  }

  // Archivieren, Zurückholen, Löschen aus dem Archiv: Knopf und Wischen nutzen denselben Weg.
  // Jede Aktion sagt in der Meldung, was passiert ist, und lässt sich ein paar Sekunden zurücknehmen.
  function setzeArchiv(f, ins) {
    const vorher = store.folge(f.key).arch;
    store.setzeFolge(f.key, { arch: ins });
    if (ins) downloads.loesche(f.key);
    zeichne();
    melde(t(ins ? 'archiviertMeldung' : 'zurueckgeholtMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, { arch: vorher }); zeichne(); }, ins ? 'archiv' : 'zurueck');
  }

  function loescheAusArchiv(f) {
    const vorher = store.folge(f.key).weg;
    store.setzeFolge(f.key, { weg: true });
    downloads.loesche(f.key);
    zeichne();
    melde(t('geloeschtMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, { weg: vorher }); zeichne(); }, 'loeschen');
  }

  // ---- Daten ----
  const abo = url => D.abos.find(a => a.url === url);

  function folgenVon(a) {
    const c = store.cache[a.url];
    return (c?.folgen || []).map((f, i) => Object.assign({}, f, {
      key: a.url + '|' + f.guid, feed: a.url, podcast: a.titel, bild: f.bild || c.bild, nr: i
    })).filter(f => !store.folge(f.key).weg);   // „weg“: aus dem Archiv gelöscht, bleibt auch nach dem Neuladen des Feeds verborgen
  }

  function archiviert(a, f) {
    const z = store.folge(f.key);
    if (z.arch !== undefined) return z.arch;
    if (a.regel === 'news') return f.nr > 0 || !!z.gehoert || store.jetzt() - f.datum > 2 * TAG;
    if (a.regel === 'normal') return !!z.gehoert || store.jetzt() - f.datum > 14 * TAG;
    return !!z.gehoert;
  }

  function neue() {
    return D.abos.flatMap(a => folgenVon(a)
      .filter(f => !archiviert(a, f))
      .slice(0, 3))
      .sort((x, y) => y.datum - x.datum);
  }

  function routine() {
    const stand = [];
    for (const url of D.routine) {
      const a = abo(url);
      if (!a) continue;
      const f = folgenVon(a)[0], z = f && store.folge(f.key);
      // Warum spielt er heute nicht? Leer = er spielt.
      const grund = !f ? 'leer' : z.gehoert ? 'gehoert' : z.arch ? 'weg'
        : archiviert(a, f) || store.jetzt() - f.datum >= D.einstellungen.alter * 3600000 ? 'alt' : '';
      stand.push({ a, f, grund });
    }
    return { stand, liste: stand.filter(s => !s.grund).map(s => s.f) };
  }

  async function hole(a) {
    const feed = await feeds.lade(a.url);
    await downloads.bereit;
    // Früher gesehene Folgen bleiben (Archiv!), auch wenn sie nicht mehr unter den neuesten im Feed sind.
    const dabei = new Set(feed.folgen.map(f => f.guid));
    const frueher = (store.cache[a.url]?.folgen || []).filter(f => !dabei.has(f.guid)).map(f => Object.assign({}, f, { text: '' }));
    feed.folgen = feed.folgen.concat(frueher).sort((x, y) => y.datum - x.datum)
      .filter((f, i) => i < 200 || downloads.hat(a.url + '|' + f.guid));
    store.cache[a.url] = feed;
    a.titel = feed.titel || a.titel;
    store.sichern('cache', 'abos');
    return feed;
  }

  function aktualisiere(erzwingen) {
    if (laufend) return laufend;
    const faellig = D.abos.filter(a => erzwingen || Date.now() - (store.cache[a.url]?.geholt || 0) > 15 * 60000);
    laedt += faellig.length;
    zeichne();
    if (!faellig.length) return Promise.resolve();
    return laufend = Promise.all(faellig.map(a => hole(a)
      .catch(() => melde(t('ladeFehler', { name: a.titel })))
      .finally(() => { laedt--; zeichne(); })))
      .finally(() => { laufend = null; autoLaden(); });
  }

  // Erst fertig laden (höchstens 10 s), sonst käme morgens die Ausgabe von gestern.
  async function starteRoutine() {
    if (laufend) {
      melde(t('laedt'));
      await Promise.race([laufend, new Promise(r => setTimeout(r, 10000))]);
    }
    const r = routine();
    if (r.liste.length) player.spiele(r.liste); else melde(t('routineLeer'));
  }

  async function abonniere(url, vorgabe = {}) {
    if (abo(url)) return false;
    const a = { url, titel: vorgabe.titel || url, regel: vorgabe.regel || 'normal', ts: Date.now() };
    D.abos.push(a);
    try {
      const feed = await hole(a);
      if (!vorgabe.regel && feed.nachrichten) a.regel = 'news';
      const rein = vorgabe.routine ?? (!('routine' in vorgabe) && feed.nachrichten);
      if (rein) D.routine.push(url);
      store.sichern('abos', 'routine');
      return true;
    } catch (fehler) {
      D.abos.splice(D.abos.indexOf(a), 1);
      store.sichern('abos');
      // TypeError = der Anbieter lässt den Browser nicht lesen; dann hilft nur der Vermittler.
      if (vorgabe.beiSperre && fehler instanceof TypeError && navigator.onLine && !vermittler.hat()) vorgabe.beiSperre();
      else melde(t('ladeFehler', { name: vorgabe.titel || url }));
      return false;
    }
  }

  async function viele(eintraege) {
    melde(t('laedt'));
    // Nacheinander, damit die Reihenfolge der Liste auch die der Routine wird.
    let n = 0;
    for (const e of eintraege) { if (await abonniere(e.url, e)) n++; zeichne(); }
    melde(t('importiert', { n }));
  }

  // ---- Suche ----
  const suchSprache = () => D.einstellungen.suchsprache ?? 'de';

  async function sucheNach(begriff) {
    Object.assign(fund, { begriff, treffer: null, laeuft: true, fehler: false });
    zeichne();
    const sprache = suchSprache(), nummer = fund.nummer = (fund.nummer || 0) + 1;
    try {
      const treffer = await suche.finde(begriff, sprache);
      if (nummer === fund.nummer) Object.assign(fund, { treffer, laeuft: false });
    } catch {
      if (nummer === fund.nummer) Object.assign(fund, { laeuft: false, fehler: true });
    }
    zeichne();
  }

  async function ausSuche(tr) {
    fund.holt.add(tr.feed);
    zeichne();
    // In die Morgenroutine kommt nur, was man selbst dazunimmt.
    const ok = await abonniere(tr.feed, { titel: tr.titel, routine: false, beiSperre: () => assistent.zeige(() => ausSuche(tr), () => zeichne(), 'feed') });
    fund.holt.delete(tr.feed);
    if (ok) melde(t('abonniertMeldung', { name: tr.titel }));
    zeichne();
  }

  function trefferHtml() {
    if (fund.laeuft) return `<p class="hinweis">${esc(t('sucht'))}</p>`;
    if (fund.fehler) return `<p class="hinweis">${esc(t('sucheFehler'))}</p>`;
    if (!fund.treffer) return `<p class="hinweis">${esc(t('sucheTipp'))}</p>`;
    if (!fund.treffer.length) return `<p class="hinweis">${esc(t('nichtsGefunden'))}</p>`;
    return fund.treffer.map((tr, i) => {
      const drin = !!abo(tr.feed), inR = D.routine.includes(tr.feed);
      const knopf = fund.holt.has(tr.feed) ? `<button type="button" disabled>⏳ ${esc(t('laedtKurz'))}</button>`
        : drin ? `<button type="button" class="da" disabled>✔ ${esc(t('abonniert'))}</button>
            <button type="button" class="${inR ? 'da' : ''}" data-tun="trefferRoutine" data-treffer="${i}">${inR ? '✔' : '＋'} ${esc(t('routine'))}</button>`
          : `<button type="button" class="haupt" data-tun="abonnieren" data-treffer="${i}">＋ ${esc(t('abonnieren'))}</button>`;
      return `<div class="zeile">${bildHtml(tr.bild, tr.titel)}<div class="haupttext">
        <span class="titel">${esc(tr.titel)}</span><span class="unter">${esc([tr.autor, tr.genre].filter(Boolean).join(' · '))}</span>
        <div class="chips">${knopf}</div></div></div>`;
    }).join('');
  }

  function seiteSuche() {
    const sprachen = [['de', 'Deutsch'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano'], ['', t('alleSprachen')]];
    return `<form class="suchfeld" data-form="suche" role="search">
        <input type="search" name="begriff" required value="${esc(fund.begriff)}" placeholder="${esc(t('suchPlatz'))}" aria-label="${esc(t('suche'))}" enterkeyhint="search">
        <button class="haupt">${esc(t('suche'))}</button>
      </form>
      <label class="sprachwahl">${esc(t('podcastSprache'))}<select data-wahl="suchsprache">${sprachen.map(([w, n]) => `<option value="${w}"${w === suchSprache() ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div id="treffer" data-sprache="${D.einstellungen.sprache}">${trefferHtml()}</div>`;
  }

  // ---- Seiten ----
  function ladeKnopf(f) {
    if (downloads.laedt(f.key)) return `<button type="button" disabled>⏳ ${esc(t('laedtKurz'))}</button>`;
    return downloads.hat(f.key)
      ? `<button type="button" class="da" data-tun="entfernen">✔ ${esc(t('geladen'))}</button>`
      : `<button type="button" data-tun="laden">⬇ ${esc(t('herunterladen'))}</button>`;
  }

  // ---- Herunterladen ----
  async function ladeFolge(a, f, ohneFenster, beiNein) {
    try {
      await downloads.lade(f, archiviert(a, f));
    } catch (fehler) {
      if (!fehler.gesperrt) return melde(t('ladeFehler', { name: f.titel }));
      if (ohneFenster) return melde(t('autoGesperrt', { name: a.titel }));
      assistent.zeige(() => ladeFolge(a, f), () => { beiNein?.(); zeichne(); });
    }
  }

  // Archiv heißt: Datei weg, Eintrag bleibt.
  function raeumeAuf() {
    for (const [key, eintrag] of downloads.eintraege()) {
      const a = abo(eintrag.feed);
      if (!a) { downloads.loesche(key); continue; }
      const f = folgenVon(a).find(x => x.key === key);
      if (f && !eintrag.war && archiviert(a, f) && !(player.aktuell()?.key === key && !player.ton.paused)) downloads.loesche(key);
    }
  }

  const neuesteOffene = a => folgenVon(a).find(f => !archiviert(a, f) && !store.folge(f.key).gehoert);

  async function autoLaden() {
    await downloads.bereit;
    raeumeAuf();
    for (const a of D.abos) {
      const f = a.auto && neuesteOffene(a);
      if (f) await ladeFolge(a, f, true);
    }
  }

  function folgeZeile(a, f, mitBild = true) {
    const z = store.folge(f.key), weg = archiviert(a, f);
    const info = [mitBild ? a.titel : '', datum(f.datum), minuten(f.dauer), z.gehoert ? t('gehoert') : (z.pos ? uhr(z.pos) : '')].filter(Boolean).join(' · ');
    return `<div class="zeile${z.gehoert ? ' gehoert' : ''}" data-key="${esc(f.key)}" data-feed="${esc(a.url)}">
      ${mitBild ? bildHtml(f.bild, a.titel) : ''}
      <div class="haupttext"><button type="button" class="mitte" data-tun="info"><span class="titel">${esc(f.titel)}</span><span class="unter">${f.typ.startsWith('video') ? `<span class="video">${esc(t('video'))}</span> ` : ''}${esc(info)}</span></button>
      <div class="chips">${ladeKnopf(f)}<button type="button" data-tun="${weg ? 'holen' : 'archiv'}">${weg ? '↺ ' + esc(t('zurueckholen')) : '✓ ' + esc(t('archivieren'))}</button>${weg ? `<button type="button" data-tun="ausArchiv">🗑 ${esc(t('ausArchiv'))}</button>` : ''}</div></div>
      <button type="button" class="rund haupt" data-tun="spiel" aria-label="${esc(t('abspielen'))}">▶</button>
    </div>`;
  }

  const importKnoepfe = () => `<div class="knoepfe">
      <button type="button" class="haupt breit" data-tun="zurSuche">🔍 ${esc(t('podcastsSuchen'))}</button>
      ${window.STARTLISTE ? `<button type="button" class="haupt breit" data-tun="startliste">${esc(t('startliste'))}</button>` : ''}
    </div>
    <details class="mehr"${mehrOffen ? ' open' : ''}><summary>${esc(t('weitereWege'))}</summary>
      <form class="knoepfe" data-form="feed"><input type="url" name="url" required placeholder="https://…" aria-label="${esc(t('feedDazu'))}"><button>${esc(t('hinzu'))}</button></form>
      <div class="knoepfe"><button type="button" data-tun="opml">${esc(t('opml'))}</button></div>
    </details>`;

  const routineStand = s => t('stand_' + s.grund, { datum: s.f ? datum(s.f.datum) : '' });

  function routineKarte() {
    const r = routine();
    const sek = r.liste.reduce((summe, f) => summe + f.dauer, 0);
    const unter = r.liste.length ? t('routineInhalt', { n: r.liste.length, min: Math.round(sek / 60) }) : t('routineLeer');
    if (!r.stand.length) return `<div class="karte"><strong>${esc(t('routine'))}</strong><p class="hinweis">${esc(t('routineKeine'))}</p>
        <div class="knoepfe"><button type="button" class="haupt" data-tun="routineBauen">${esc(t('zusammenstellen'))}</button></div></div>`;
    return `<button type="button" class="routine haupt" data-tun="routine"><strong>${esc(t('routineStart'))}</strong><small>${esc(unter)}</small></button>
      <div class="karte">
        <ol class="ablauf">${r.stand.map(s => `<li${s.grund ? ' class="aus"' : ''}><span class="titel">${esc(s.a.titel)}</span><span class="unter">${esc(routineStand(s))}</span></li>`).join('')}</ol>
        <div class="knoepfe"><button type="button" data-tun="routineBauen">✎ ${esc(t('aendern'))}</button></div>
      </div>`;
  }

  function seiteRoutine() {
    const r = routine(), rest = D.abos.filter(a => !D.routine.includes(a.url));
    const e = D.einstellungen;
    const pfeil = (tun, zeichen, gesperrt) => `<button type="button" data-tun="${tun}" aria-label="${esc(t(tun))}"${gesperrt ? ' disabled' : ''}>${zeichen}</button>`;
    return `<div class="knoepfe"><button type="button" data-tun="zu">${esc(t('zurueck'))}</button></div>
      <h2>${esc(t('routine'))}</h2>
      <p class="hinweis">${esc(t('routineHinweis'))}</p>
      ${r.stand.map((s, i) => `<div class="zeile routinezeile${s.grund ? ' aus' : ''}" data-feed="${esc(s.a.url)}">
          <span class="nr">${i + 1}</span>${bildHtml(store.cache[s.a.url]?.bild, s.a.titel)}
          <div class="haupttext"><span class="titel">${esc(s.a.titel)}</span><span class="unter">${esc(routineStand(s))}</span>
          <div class="chips">${pfeil('hoch', '↑', i === 0)}${pfeil('runter', '↓', i === r.stand.length - 1)}<button type="button" data-tun="raus">✕ ${esc(t('entfernen'))}</button></div></div></div>`).join('') || `<p class="hinweis">${esc(t('routineKeine'))}</p>`}
      ${rest.length ? `<h2>${esc(t('nichtDabei'))}</h2>${rest.map(a => `<div class="zeile" data-feed="${esc(a.url)}">
          ${bildHtml(store.cache[a.url]?.bild, a.titel)}<div class="haupttext"><span class="titel">${esc(a.titel)}</span></div>
          <button type="button" class="haupt" data-tun="rein">＋ ${esc(t('aufnehmen'))}</button></div>`).join('')}` : ''}
      ${!D.abos.length ? importKnoepfe() : ''}
      <h2>${esc(t('alterTitel'))}</h2>
      <div class="karte"><label>${esc(t('alterFrage'))}<select data-wahl="alter">${[24, 36, 48, 72].map(w => `<option value="${w}"${w == e.alter ? ' selected' : ''}>${esc(t('stunden', { n: w }))}</option>`).join('')}</select></label></div>`;
  }

  function seiteHeute() {
    if (bauen) return seiteRoutine();
    if (!D.abos.length) return `<div class="karte"><p>${esc(t('willkommen'))}</p>${importKnoepfe()}</div>`;
    const liste = neue();
    return `${routineKarte()}
      <h2>${esc(t('neu'))}${laedt ? ' · ' + esc(t('laedt')) : ''}</h2>
      ${liste.map(f => folgeZeile(abo(f.feed), f)).join('') || `<p class="hinweis">${esc(t('nichtsNeu'))}</p>`}`;
  }

  function seiteAbos() {
    if (offen && abo(offen)) return seitePodcast(abo(offen));
    offen = null;
    return `<div class="raster">${D.abos.map(a => `<button type="button" class="kachel" data-tun="oeffne" data-feed="${esc(a.url)}">
        ${bildHtml(store.cache[a.url]?.bild, a.titel)}<span>${esc(a.titel)}</span></button>`).join('')}</div>
      <h2>${esc(t('podcastsDazu'))}</h2>${importKnoepfe()}`;
  }

  function seitePodcast(a) {
    const alle = folgenVon(a);
    const sichtbar = alle.filter(f => !archiviert(a, f)), weg = alle.filter(f => archiviert(a, f));
    const platz = D.routine.indexOf(a.url), inR = platz >= 0;
    return `<div class="knoepfe"><button type="button" data-tun="zu">${esc(t('zurueck'))}</button></div>
      <div class="zeile">${bildHtml(store.cache[a.url]?.bild, a.titel)}<strong>${esc(a.titel)}</strong></div>
      <div class="karte" data-feed="${esc(a.url)}">
        <label>${esc(t('inRoutine'))}<input type="checkbox" data-wahl="routine"${inR ? ' checked' : ''}></label>
        ${inR ? `<div class="platz"><span class="unter">${esc(t('platz', { n: platz + 1, m: D.routine.length }))}</span><button type="button" data-tun="routineBauen">${esc(t('reihenfolge'))}</button></div>` : ''}
        <label class="untereinander">${esc(t('regel'))}<select data-wahl="regel">${['news', 'normal', 'serie'].map(r => `<option value="${r}"${a.regel === r ? ' selected' : ''}>${esc(t('regel_' + r))}</option>`).join('')}</select></label>
        <label>${esc(t('autoLaden'))}<input type="checkbox" data-wahl="auto"${a.auto ? ' checked' : ''}></label>
        <div class="knoepfe"><button type="button" data-tun="weg">${esc(t('abbestellen'))}</button></div>
      </div>
      <h2>${esc(t('neu'))}</h2>${sichtbar.map(f => folgeZeile(a, f, false)).join('') || `<p class="hinweis">${esc(t('nichtsNeu'))}</p>`}
      ${weg.length ? `<h2><button type="button" class="archivkopf" data-tun="archivUm" aria-expanded="${archivAuf}"><span>${archivAuf ? '▾' : '▸'}</span> ${esc(t('archiv'))} (${weg.length})</button></h2>${archivAuf ? weg.map(f => folgeZeile(a, f, false)).join('') : ''}` : ''}`;
  }

  function seiteEinstellungen() {
    const e = D.einstellungen;
    const wahl = (name, werte, ist, text) => `<select data-wahl="${name}">${werte.map(w => `<option value="${w}"${w == ist ? ' selected' : ''}>${esc(text(w))}</option>`).join('')}</select>`;
    return `<h2>${esc(t('allgemein'))}</h2>
      <div class="karte">
        <label>${esc(t('sprache'))}${wahl('sprache', Object.keys(SPRACHEN), e.sprache, s => SPRACHEN[s]._name)}</label>
      </div>
      <h2>${esc(t('einstellungen'))}</h2>
      <div class="karte">
        <label>${esc(t('tempo'))}${wahl('tempo', [0.8, 1, 1.2, 1.4, 1.6, 2], e.tempo, w => w + '×')}</label>
      </div>
      <div class="karte"><strong>${esc(t('herunterladenTitel'))}</strong>
        <p class="hinweis">${esc(e.vermittler ? t('cfVerbunden', { adresse: e.vermittler.adresse }) : t('cfNicht'))}</p>
        <div class="knoepfe">${e.vermittler
          ? `<button type="button" data-tun="einladung">${esc(t('cfEinladung'))}</button><button type="button" data-tun="trennen">${esc(t('cfTrennen'))}</button>`
          : `<button type="button" data-tun="cloudflare">${esc(t('cfJa'))}</button>`}</div>
        <p class="hinweis">${esc(t('speicher', { n: downloads.eintraege().length, mb: Math.round(downloads.groesse() / 1048576) }))}</p>
        ${downloads.eintraege().length ? `<div class="knoepfe"><button type="button" data-tun="allesweg">${esc(t('allesLoeschen'))}</button></div>` : ''}
      </div>
      ${store.test ? `<div class="karte"><strong>${esc(t('testmodus'))}</strong>
        <p class="hinweis">${esc(t('testUhr', { zeit: new Date(store.jetzt()).toLocaleString(t('_ort')) }))}</p>
        <div class="knoepfe"><button type="button" data-tun="morgen">${esc(t('testMorgen'))}</button><button type="button" data-tun="fake">${esc(t('testFolge'))}</button>
        <button type="button" data-tun="testloeschen">${esc(t('testReset'))}</button><button type="button" data-tun="testaus">${esc(t('testAus'))}</button></div></div>` : ''}
      <div class="karte"><strong>${esc(t('castTitel'))}</strong><p class="hinweis" id="caststand">${esc(t('cast_' + cast_.stand(), { name: cast_.geraet() }))}</p></div>
      <p class="hinweis fuss" data-tun="version">${esc(t('version', { v: MARKE.version }))}</p>
      <p class="hinweis fuss">${esc(t('splashFuss'))}</p>`;
  }

  function zeichne() {
    document.documentElement.lang = D.einstellungen.sprache;
    $('testbalken').hidden = !store.test;
    $('testbalken').textContent = t('test');
    $('nav').innerHTML = LEISTE.map(([s, wort, bild]) => `<button type="button" data-seite="${s}"${s === seite ? ' aria-current="page"' : ''}>${bild}<span>${esc(t(wort))}</span></button>`).join('');
    zeichneLeiste();
    $('castknopf').classList.toggle('an', cast_.aktiv());
    $('castknopf').setAttribute('aria-label', t('castTitel'));
    // Nicht neu zeichnen, während jemand tippt oder wählt.
    const fokus = document.activeElement;
    if (fokus && inhalt.contains(fokus) && (fokus.type === 'url' && fokus.value || fokus.tagName === 'SELECT')) return;
    // Auf der Suchseite nur die Treffer erneuern, damit Eingabe und Tastatur stehen bleiben.
    if (seite === 'suche' && $('treffer')?.dataset.sprache === D.einstellungen.sprache) { $('treffer').innerHTML = trefferHtml(); return; }
    inhalt.innerHTML = seite === 'suche' ? seiteSuche() : seite === 'heute' ? seiteHeute() : seite === 'abos' ? seiteAbos() : seiteEinstellungen();
  }

  // ---- Leiste und Player-Blatt ----
  const laeuft = () => cast_.aktiv() ? cast_.laeuft() : !player.ton.paused;

  function zeichneLeiste() {
    const f = player.aktuell();
    $('leiste').hidden = !f;
    if (!f) return;
    $('leisteTitel').textContent = f.titel;
    $('leisteSub').textContent = f.podcast + (player.reihe().length > 1 ? ` · ${player.nr() + 1}/${player.reihe().length}` : '') + (cast_.aktiv() ? ` · ${t('castAuf', { name: cast_.geraet() })}` : '');
    $('leisteSpiel').textContent = laeuft() ? '⏸' : '▶';
    if (blatt.open && blattArt === 'player') zeigePlayer();
  }

  function zeigePlayer() {
    const f = player.aktuell();
    if (!f) return;
    blattArt = 'player';
    blatt.innerHTML = `${bildHtml(f.bild, f.podcast, 'bild gross')}
      <h3>${esc(f.titel)}</h3><p class="hinweis">${esc(f.podcast)}</p>
      <input id="schieber" type="range" min="0" max="1000" value="0" aria-label="Position"><div class="zeiten"><span id="jetztZeit"></span><span id="ganzZeit"></span></div>
      <div class="steuer"><button type="button" class="rund" data-tun="vor1">⏮</button><button type="button" class="rund" data-tun="m15">−15</button>
        <button type="button" class="rund haupt" data-tun="um">${laeuft() ? '⏸' : '▶'}</button>
        <button type="button" class="rund" data-tun="p30">+30</button><button type="button" class="rund" data-tun="nach1">⏭</button></div>
      <p class="text">${esc(f.text)}</p>
      <div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`;
    zeichneZeit();
  }

  function zeichneZeit() {
    if (!blatt.open || blattArt !== 'player' || !$('schieber')) return;
    const ton = player.ton, ganz = ton.duration || player.aktuell()?.dauer || 0;
    if (document.activeElement !== $('schieber')) $('schieber').value = ganz ? ton.currentTime / ganz * 1000 : 0;
    $('jetztZeit').textContent = uhr(ton.currentTime);
    $('ganzZeit').textContent = uhr(ganz);
    $('schieber').style.setProperty('--fuell', (ganz ? ton.currentTime / ganz * 100 : 0) + '%');
  }

  // Antippen des Cast-Symbols: Geräteauswahl, und wenn das nicht geht, erklären warum.
  async function verbinde() {
    const grund = await cast_.oeffne();
    if (!grund) {
      if (cast_.aktiv() && !player.aktuell()) melde(t('castVerbunden', { name: cast_.geraet() }));
      return;
    }
    blattArt = 'cast';
    blatt.innerHTML = `<h3>${esc(t('castHilfeTitel'))}</h3>
      <ol class="hilfe">${['castTipp1', 'castTipp2', 'castTipp3'].map(k => `<li>${esc(t(k))}</li>`).join('')}</ol>
      <p class="hinweis">${esc(t('castMeldung', { grund: t('cast_' + cast_.stand(), { name: '' }) + ' (' + grund + ')' }))}</p>
      <div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`;
    if (!blatt.open) blatt.showModal();
  }

  function zeigeFolge(a, f) {
    blattArt = 'folge';
    blatt.innerHTML = `${bildHtml(f.bild, a.titel, 'bild gross')}<h3>${esc(f.titel)}</h3>
      <p class="hinweis">${esc([a.titel, datum(f.datum), minuten(f.dauer)].filter(Boolean).join(' · '))}</p>
      <p class="text">${esc(f.text)}</p><div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`;
    blatt.showModal();
  }

  // ---- Bedienung ----
  let tipps = 0, tippUhr;
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-seite]');
    if (nav) { seite = nav.dataset.seite; offen = null; bauen = false; zeichne(); scrollTo(0, 0); return; }
    const k = e.target.closest('[data-tun]');
    if (!k) return;
    const tun = k.dataset.tun;
    const zeile = k.closest('[data-feed]');
    const a = zeile && abo(zeile.dataset.feed);
    const f = a && zeile.dataset.key && folgenVon(a).find(x => x.key === zeile.dataset.key);

    if (tun === 'spiel' && f) player.spiele([f]);
    else if (tun === 'info' && f) zeigeFolge(a, f);
    else if (tun === 'archiv' && f) setzeArchiv(f, true);
    else if (tun === 'ausArchiv' && f) loescheAusArchiv(f);
    else if (tun === 'archivUm') { archivAuf = !archivAuf; zeichne(); }
    else if (tun === 'rueckgaengig') { const r = rueckgaengig; rueckgaengig = null; $('meldung').hidden = true; r?.(); }
    else if (tun === 'laden' && f) ladeFolge(a, f);
    else if (tun === 'entfernen' && f) downloads.loesche(f.key);
    else if (tun === 'cloudflare') assistent.zeige(() => zeichne());
    else if (tun === 'trennen') { delete D.einstellungen.vermittler; store.sichern('einstellungen'); zeichne(); }
    else if (tun === 'einladung') navigator.clipboard.writeText(assistent.einladungslink()).then(() => melde(t('cfEinladungOk')), () => melde(t('cfKopierFehler')));
    else if (tun === 'allesweg') downloads.alleLoeschen();
    else if (tun === 'holen' && f) setzeArchiv(f, false);
    else if (tun === 'routine') starteRoutine();
    else if (tun === 'oeffne') { offen = a.url; archivAuf = false; zeichne(); scrollTo(0, 0); }
    else if (tun === 'zu') { offen = null; bauen = false; zeichne(); scrollTo(0, 0); }
    else if (tun === 'routineBauen') { seite = 'heute'; offen = null; bauen = true; zeichne(); scrollTo(0, 0); }
    else if (tun === 'rein' && a) { D.routine.push(a.url); store.sichern('routine'); zeichne(); }
    else if (tun === 'raus' && a) { D.routine = D.routine.filter(u => u !== a.url); store.sichern('routine'); zeichne(); }
    else if (tun === 'hoch' || tun === 'runter') {
      const i = D.routine.indexOf(a.url), j = i + (tun === 'hoch' ? -1 : 1);
      if (j >= 0 && j < D.routine.length) { [D.routine[i], D.routine[j]] = [D.routine[j], D.routine[i]]; store.sichern('routine'); }
      zeichne();
    } else if (tun === 'weg') {
      if (!k.dataset.sicher) { k.dataset.sicher = '1'; k.textContent = t('abbestellenFrage'); return; }
      D.abos.splice(D.abos.indexOf(a), 1);
      D.routine = D.routine.filter(u => u !== a.url);
      delete store.cache[a.url];
      store.sichern('abos', 'routine', 'cache');
      offen = null; zeichne();
    } else if (tun === 'startliste') viele(window.STARTLISTE);
    else if (tun === 'zurSuche') { seite = 'suche'; offen = null; bauen = false; zeichne(); inhalt.querySelector('input[type=search]')?.focus(); }
    else if (tun === 'abonnieren') ausSuche(fund.treffer[k.dataset.treffer]);
    else if (tun === 'trefferRoutine') {
      const url = fund.treffer[k.dataset.treffer].feed;
      D.routine = D.routine.includes(url) ? D.routine.filter(u => u !== url) : D.routine.concat(url);
      store.sichern('routine');
      zeichne();
    }
    else if (tun === 'opml') $('opml').click();
    else if (tun === 'um') player.umschalten();
    else if (tun === 'm15') player.springe(-15);
    else if (tun === 'p30') player.springe(30);
    else if (tun === 'vor1') player.zurueck();
    else if (tun === 'nach1') player.weiter();
    else if (tun === 'schliessen') blatt.close();
    else if (tun === 'version') {
      clearTimeout(tippUhr);
      tippUhr = setTimeout(() => { tipps = 0; }, 2000);
      if (++tipps >= 7 && !store.test) { localStorage.setItem('pp.testmodus', '1'); location.reload(); }
    } else if (tun === 'morgen') { D.versatz += TAG; store.sichern('versatz'); zeichne(); }
    else if (tun === 'fake') {
      const c = D.abos[0] && store.cache[D.abos[0].url];
      if (c?.folgen.length) {
        const n = Date.now();
        c.folgen.unshift(Object.assign({}, c.folgen[0], { guid: 'test-' + n, titel: 'Test ' + uhr((n / 1000) % 86400), datum: store.jetzt() }));
        store.sichern('cache'); melde(D.abos[0].titel); zeichne();
      }
    } else if (tun === 'testloeschen') { store.testLoeschen(); location.reload(); }
    else if (tun === 'testaus') { localStorage.removeItem('pp.testmodus'); location.reload(); }
  });

  // ---- Wischen auf einer Folgenzeile ----
  // In der Liste: links = ins Archiv, rechts = auf die Standard-Playlist.
  // Im Archiv:    rechts = zurück zu „Neu“, links = aus dem Archiv löschen.
  // Hinter der Zeile erscheint dabei eine farbige Fläche mit Symbol und Wort, damit klar ist, was gleich passiert.
  // Weit genug und eher waagerecht als senkrecht; nicht am Bildschirmrand starten (dort sitzt die Zurück-Geste des Handys).
  const RAND = 28, WEIT = 90;
  const WISCH = {
    archiv:   { farbe: '#9A5B00', zeichen: '📥', wort: 'wischArchiv' },
    playlist: { farbe: '#17607F', zeichen: '➕', wort: 'wischPlaylist' },
    zurueck:  { farbe: '#1E7B46', zeichen: '↩', wort: 'wischZurueck' },
    loeschen: { farbe: '#A8281F', zeichen: '🗑', wort: 'wischLoeschen' },
  };
  const wischArt = (weg, dx) => weg ? (dx > 0 ? 'zurueck' : 'loeschen') : (dx > 0 ? 'playlist' : 'archiv');
  let wisch = null, wischte = false;

  function zeigeWischflaeche(w, art, voll) {
    if (!w.flaeche) {
      w.flaeche = document.createElement('div');
      w.flaeche.className = 'wischhinten';
      Object.assign(w.flaeche.style, { top: w.z.offsetTop + 'px', left: w.z.offsetLeft + 'px', width: w.z.offsetWidth + 'px', height: w.z.offsetHeight + 'px' });
      w.z.before(w.flaeche);
    }
    const x = WISCH[art];
    w.flaeche.style.background = x.farbe;
    w.flaeche.style.justifyContent = w.dx > 0 ? 'flex-start' : 'flex-end';
    w.flaeche.classList.toggle('bereit', voll);
    w.flaeche.innerHTML = `<span><b>${x.zeichen}</b> ${esc(t(x.wort))}</span>`;
  }

  document.addEventListener('pointerdown', e => {
    const z = e.target.closest('.zeile[data-key]');
    if (!z || e.button > 0 || e.clientX < RAND || e.clientX > innerWidth - RAND) return;
    const a = abo(z.dataset.feed), f = a && folgenVon(a).find(x => x.key === z.dataset.key);
    if (!f) return;
    wisch = { z, a, f, weg: archiviert(a, f), x: e.clientX, y: e.clientY, dx: 0, aktiv: false, id: e.pointerId };
  });
  document.addEventListener('pointermove', e => {
    if (!wisch || e.pointerId !== wisch.id) return;
    const dx = e.clientX - wisch.x, dy = e.clientY - wisch.y;
    if (!wisch.aktiv && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) wisch.aktiv = true;
    if (!wisch.aktiv) return;
    wisch.dx = dx;
    wisch.z.style.transition = 'none';
    wisch.z.style.transform = `translateX(${dx}px)`;
    zeigeWischflaeche(wisch, wischArt(wisch.weg, dx), Math.abs(dx) >= WEIT);
  });
  const wischEnde = e => {
    if (!wisch || e.pointerId !== wisch.id) return;
    const w = wisch; wisch = null;
    if (!w.aktiv) return;
    wischte = true; setTimeout(() => { wischte = false; }, 400);   // der folgende Klick gehört nicht zum Knopf darunter
    const { z, dx, a, f } = w;
    const art = wischArt(w.weg, dx), tun = e.type === 'pointerup' && Math.abs(dx) >= WEIT;
    z.style.transition = 'transform .15s';
    if (tun && art !== 'playlist') {
      // Zeile fährt aus dem Bild, die farbige Fläche bleibt kurz stehen und verschwindet mit der Aktion.
      z.style.transform = `translateX(${dx > 0 ? '100%' : '-100%'})`;
      setTimeout(() => { w.flaeche?.remove(); if (art === 'archiv') setzeArchiv(f, true); else if (art === 'zurueck') setzeArchiv(f, false); else loescheAusArchiv(f); }, 150);
    } else {
      z.style.transform = '';
      setTimeout(() => w.flaeche?.remove(), 160);
      // Playlists gibt es erst ab Version 0.9: ehrlich sagen, statt so zu tun.
      if (tun) melde(t('playlistFolgt'));
    }
  };
  document.addEventListener('pointerup', wischEnde);
  document.addEventListener('pointercancel', wischEnde);
  document.addEventListener('click', e => { if (wischte) { e.stopPropagation(); e.preventDefault(); } }, true);

  document.addEventListener('change', e => {
    const w = e.target.dataset.wahl;
    if (e.target.id === 'schieber') { const d = player.ton.duration; if (d && !cast_.aktiv()) player.ton.currentTime = e.target.value / 1000 * d; e.target.blur(); return; }
    if (!w) return;
    const a = abo(e.target.closest('[data-feed]')?.dataset.feed);
    if (w === 'routine') { D.routine = D.routine.filter(u => u !== a.url); if (e.target.checked) D.routine.push(a.url); store.sichern('routine'); }
    else if (w === 'auto') {
      a.auto = e.target.checked;
      store.sichern('abos');
      const f = a.auto && neuesteOffene(a);
      if (f) ladeFolge(a, f, false, () => { a.auto = false; store.sichern('abos'); });
    }
    else if (w === 'regel') { a.regel = e.target.value; a.ts = Date.now(); store.sichern('abos'); }
    else if (w === 'tempo') player.tempo(Number(e.target.value));
    else if (w === 'suchsprache') {
      D.einstellungen.suchsprache = e.target.value;
      store.sichern('einstellungen');
      if (fund.begriff) sucheNach(fund.begriff);
    }
    else { D.einstellungen[w] = w === 'sprache' ? e.target.value : Number(e.target.value); store.sichern('einstellungen'); }
    e.target.blur();
    zeichne();
  });

  // Aufgeklappte „Weitere Wege“ bleiben offen, auch wenn die Seite neu gezeichnet wird.
  document.addEventListener('toggle', e => { if (e.target.classList?.contains('mehr')) mehrOffen = e.target.open; }, true);

  document.addEventListener('submit', async e => {
    if (e.target.dataset.form === 'suche') {
      e.preventDefault();
      const begriff = e.target.elements.begriff.value.trim();
      e.target.elements.begriff.blur();
      if (begriff) sucheNach(begriff);
      return;
    }
    if (e.target.dataset.form !== 'feed') return;
    e.preventDefault();
    const feld = e.target.elements.url, url = feld.value.trim();
    feld.value = ''; feld.blur();
    melde(t('laedt'));
    if (await abonniere(url)) melde(t('importiert', { n: 1 }));
    zeichne();
  });

  $('opml').addEventListener('change', async e => {
    const datei = e.target.files[0];
    if (!datei) return;
    const adressen = feeds.opmlAdressen(await datei.text());
    e.target.value = '';
    viele(adressen.map(url => ({ url })));
  });

  $('castknopf').addEventListener('click', verbinde);
  $('neuladen').addEventListener('click', () => aktualisiere(true));
  $('leisteSpiel').addEventListener('click', () => player.umschalten());
  $('leisteWeiter').addEventListener('click', () => player.weiter());
  $('leisteInfo').addEventListener('click', () => { zeigePlayer(); blatt.showModal(); });
  addEventListener('player', () => { zeichne(); });
  addEventListener('downloads', () => { zeichne(); });
  addEventListener('zeit', zeichneZeit);
  addEventListener('abspiel-fehler', () => melde(t('abspielFehler')));
  addEventListener('speicher-voll', () => melde(t('speicherVoll')));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) aktualisiere(false); });

  // ---- Start ----
  $('appname').textContent = document.title = MARKE.name;
  if (MARKE.logo) { $('logo').src = MARKE.logo; $('logo').hidden = false; }
  zeichne();
  aktualisiere(false);
  downloads.bereit.then(zeichne);
  assistent.nimmEinladung().then(ok => { if (ok) { melde(t('cfOk')); aktualisiere(true); } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
