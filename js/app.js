// Oberfläche.
(function () {
  const D = store.daten;
  const $ = id => document.getElementById(id);
  const inhalt = $('inhalt'), blatt = $('blatt');
  const TAG = 86400000, BEHALTEN = 500;   // so viele Folgen merkt sich die App je Podcast höchstens
  let seite = 'heute', offen = null, bauen = false, mehrOffen = false, optOffen = false, regelAuf = false, stdFrage = null, laedt = 0, laufend = null, blattArt = '', archivAuf = false, einstOffen = false, routineAuf = false, aboFilter = '', holtAeltere = '';

  // Untere Leiste wie beim CAVEplanner: Linien-Symbol mit kleinem Wort, „Menü“ ganz rechts.
  const symbol = i => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i}</svg>`;
  const LEISTE = [
    ['heute', 'heute', symbol('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>')],
    ['abos', 'abos', symbol('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')],
    ['listen', 'listenTitel', symbol('<path d="M21 15V6"/><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path d="M12 12H3"/><path d="M16 6H3"/><path d="M12 18H3"/>')],
    ['suche', 'suche', symbol('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')],
    ['einstellungen', 'menue', symbol('<path d="M3 6h18M3 12h18M3 18h18"/>')],
  ];

  // Stand der Suche, bleibt beim Seitenwechsel erhalten.
  const fund = { begriff: '', treffer: null, laeuft: false, fehler: false, holt: new Set(), modus: '', grund: '' };

  const t = (k, werte = {}) => {
    let s = SPRACHEN[D.einstellungen.sprache]?.[k] ?? SPRACHEN.de[k] ?? k;
    for (const [n, w] of Object.entries(werte)) s = s.replace('{' + n + '}', w);
    return s;
  };
  // Alles aus Feeds ist fremder Text und wird vor dem Anzeigen entschärft.
  const esc = s => String(s ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));
  const datum = ms => {
    if (!ms) return '';
    const d = new Date(ms), mitZeit = d.getHours() || d.getMinutes();   // 00:00 heißt meist: der Feed kennt nur den Tag
    return d.toLocaleString(t('_ort'), Object.assign({ weekday: 'short', day: '2-digit', month: '2-digit' }, mitZeit ? { hour: '2-digit', minute: '2-digit' } : {}));
  };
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
    if (ins && !playlisten.hat(f.key)) downloads.loesche(f.key);
    zeichne();
    melde(t(ins ? 'archiviertMeldung' : 'zurueckgeholtMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, { arch: vorher }); zeichne(); }, ins ? 'archiv' : 'zurueck');
  }

  function loescheAusArchiv(f) {
    const vorher = store.folge(f.key).weg;
    store.setzeFolge(f.key, { weg: true });
    if (!playlisten.hat(f.key)) downloads.loesche(f.key);
    zeichne();
    melde(t('geloeschtMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, { weg: vorher }); zeichne(); }, 'loeschen');
  }

  // ---- Daten ----
  const abo = url => D.abos.find(a => a.url === url);

  function folgenVon(a) {
    const c = store.cache[a.url];
    return (c?.folgen || []).map((f, i) => Object.assign({}, f, {
      key: a.url + '|' + f.guid, feed: a.url, podcast: a.titel, bild: f.bild || c.bild, nr: i
    })).filter(f => !store.folge(f.key).weg)   // „weg“: aus dem Archiv gelöscht, bleibt auch nach dem Neuladen des Feeds verborgen
      .map((f, r) => Object.assign(f, { rang: r }));   // Platz unter den noch vorhandenen, 0 = die neueste
  }

  // Aufräumen je Podcast (Sichtbarkeit): drei Voreinstellungen und „Benutzerdefiniert“.
  //   sicht.art: 'neueste' (nur die neuesten n), 'tage' (Ungehörte der letzten t Tage), 'alle' (alles Ungehörte bleibt)
  //   sicht.max: zusätzlich älter als so viele Tage = Archiv (0 = nie)
  //   a.gehoertTage: Gehörte ins Archiv nach so vielen Tagen (0 = sofort, -1 = nie)
  // Ältere Abos kennen nur a.regel und werden hier umgerechnet.
  const VORGABEN = { news: { art: 'neueste', n: 1, max: 2 }, normal: { art: 'tage', t: 14 }, serie: { art: 'alle' } };
  const sichtVon = a => a.sicht || VORGABEN[a.regel] || VORGABEN.normal;
  const gehoertVon = a => a.gehoertTage ?? 0;
  const ordne = (a, liste) => a.sort === 'alt' ? liste.slice().reverse() : liste;
  function vorgabeVon(a) {
    if (a.eigen) return 'eigen';
    const s = sichtVon(a), gleich = v => Object.keys(v).length === Object.keys(s).length && Object.keys(v).every(k => v[k] === s[k]);
    return gehoertVon(a) === 0 && Object.keys(VORGABEN).find(k => gleich(VORGABEN[k])) || 'eigen';
  }

  function archiviert(a, f) {
    const z = store.folge(f.key);
    if (z.arch !== undefined) return z.arch;        // von Hand gesetzt gewinnt immer
    if (z.fav) return false;                          // Favoriten räumt nichts automatisch weg
    const s = sichtVon(a), jetzt = store.jetzt(), g = gehoertVon(a);
    if (z.gehoert && g >= 0 && jetzt - (z.gehoertAm || z.ts || 0) >= g * TAG) return true;
    if (s.max && jetzt - f.datum > s.max * TAG) return true;
    if (s.art === 'neueste') return f.rang >= s.n;
    if (s.art === 'tage') return jetzt - f.datum > s.t * TAG;
    return false;
  }

  // Von Hand als gehört (oder wieder ungehört) markieren, mit Rückgängig.
  function setzeGehoert(f) {
    const z = store.folge(f.key), ein = !z.gehoert, vorher = { gehoert: !!z.gehoert, gehoertAm: z.gehoertAm || 0, pos: z.pos || 0 };
    store.setzeFolge(f.key, ein ? { gehoert: true, gehoertAm: Date.now(), pos: 0 } : { gehoert: false, gehoertAm: 0 });
    zeichne();
    melde(t(ein ? 'gehoertMeldung' : 'ungehoertMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, vorher); zeichne(); }, 'zurueck');
  }

  // ---- Favoriten und Lesezeichen ----
  // Beides liegt im Folgeneintrag (store.folge), dazu eine Kopie der Angaben der Folge: so bleibt sie auch da,
  // wenn der Anbieter sie nicht mehr listet oder der Podcast abbestellt ist (z. B. zum späteren Vorspielen).
  const kopieVon = f => ({ feed: f.feed, guid: f.guid, titel: f.titel, podcast: f.podcast, bild: f.bild, dauer: f.dauer, datum: f.datum, audio: f.audio, typ: f.typ, text: f.text, html: f.html });
  const mitKopie = (f, werte) => Object.assign({ kopie: kopieVon(f) }, werte);
  // Eine Folge über ihren Schlüssel: frisch aus dem Feed, sonst die gemerkte Kopie.
  function folgeZu(key) {
    const z = store.folge(key);
    const a = abo(z.kopie?.feed || playlisten.kopie(key)?.feed || key.slice(0, key.lastIndexOf('|')));
    const frisch = a && folgenVon(a).find(f => f.key === key);
    return frisch || (z.kopie ? Object.assign({}, z.kopie, { key, nr: 99, rang: 99 }) : playlisten.kopie(key));
  }
  const favKeys = () => Object.keys(D.folgen).filter(k => D.folgen[k].fav);
  const lzKeys = () => Object.keys(D.folgen).filter(k => D.folgen[k].lz?.length);
  const lzAnzahl = () => lzKeys().reduce((n, k) => n + D.folgen[k].lz.length, 0);
  const aboOderKopie = f => abo(f.feed) || { url: f.feed, titel: f.podcast, regel: 'normal' };

  function setzeFav(f) {
    const ein = !store.folge(f.key).fav;
    store.setzeFolge(f.key, ein ? mitKopie(f, { fav: true }) : { fav: false });
    zeichne();
    melde(t(ein ? 'favMeldung' : 'favWegMeldung', { titel: f.titel }), t('rueckgaengig'), () => { store.setzeFolge(f.key, ein ? { fav: false } : mitKopie(f, { fav: true })); zeichne(); }, 'fav');
  }

  function setzeLesezeichen(f) {
    const pos = Math.floor(player.stelle()), vorher = store.folge(f.key).lz;
    const neu = (vorher || []).concat({ id: Date.now(), pos, notiz: '', ts: Date.now() }).sort((x, y) => x.pos - y.pos);
    store.setzeFolge(f.key, mitKopie(f, { lz: neu }));
    zeichne();
    melde(t('lzMeldung', { zeit: uhr(pos) }), t('rueckgaengig'), () => { store.setzeFolge(f.key, { lz: vorher }); zeichne(); }, 'fav');
  }

  function loescheLesezeichen(key, id) {
    const vorher = store.folge(key).lz || [], l = vorher.find(x => x.id === id);
    if (!l) return;
    store.setzeFolge(key, { lz: vorher.filter(x => x.id !== id) });
    zeichne();
    melde(t('lzWegMeldung', { zeit: uhr(l.pos) }), t('rueckgaengig'), () => { store.setzeFolge(key, { lz: vorher }); zeichne(); }, 'fav');
  }

  // Der Podcast-Name als Link zu seiner Seite. Abbestellte Podcasts haben keine Seite mehr, da bleibt es Text.
  const podLink = (url, name) => abo(url) ? `<button type="button" class="podlink" data-tun="zumPodcast" data-ziel="${esc(url)}">${esc(name)}</button>` : esc(name);
  function zumPodcast(url) {
    const ausFenster = history.state?.blatt;
    // Schon auf dieser Seite (Wiedergabeseite darüber): nur das Fenster schließen.
    if (seite === 'abos' && offen === url && !einstOffen && !bauen) { if (blatt.open) blatt.close(); scrollTo(0, 0); return; }
    seite = 'abos'; offen = url; einstOffen = false; bauen = false; archivAuf = false;
    // Der Verlaufs-Schritt des Fensters wird zur neuen Seite, sonst bräuchte „Zurück“ zweimal.
    if (ausFenster) history.replaceState(navStand(), '');
    if (blatt.open) blatt.close();
    zeichne();
    scrollTo(0, 0);
  }

  const lzZeilen = key => (store.folge(key).lz || []).map(l => `<div class="lz" data-lzkey="${esc(key)}" data-lzid="${l.id}">
      <button type="button" data-tun="lzSpring">▶ ${esc(uhr(l.pos))}</button>
      <input type="text" data-wahl="lzNotiz" value="${esc(l.notiz)}" placeholder="${esc(t('lzNotiz'))}" aria-label="${esc(t('lzNotiz'))}" maxlength="120">
      <button type="button" class="rund klein" data-tun="lzWeg" aria-label="${esc(t('entfernen'))}">✕</button></div>`).join('');

  // Shownotes: gespeicherter Text wird vor dem Anzeigen noch einmal durch den Filter geschickt (auch Sicherungsdateien sind fremde Daten).
  const notizenHtml = f => {
    const h = f.html ? feeds.sauber(f.html) : '';
    return mitZeitmarken(h || (f.text ? `<p>${esc(f.text)}</p>` : `<p class="hinweis">${esc(t('keineNotizen'))}</p>`), f.dauer);
  };

  // Kapitelzeiten antippbar machen: „(02:36)“, „[1:02:36]“ oder eine Zeit am Zeilenanfang. Uhrzeiten mitten im Satz
  // bleiben Text, ebenso Zeiten hinter dem Ende der Folge.
  const ZEIT = /(?<![\d:.,])(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)(?![\d:])/g;
  function amZeilenanfang(knoten, i) {
    const davor = knoten.data.slice(0, i);
    if (/\n[\s•·*–-]*$/.test(davor)) return true;
    if (!/^[\s•·*–-]*$/.test(davor)) return false;
    for (let n = knoten; n && !/^(P|LI|H4|DIV)$/.test(n.nodeName); n = n.parentNode) {
      let v = n.previousSibling;
      while (v && v.nodeName !== 'BR' && !v.textContent.trim()) v = v.previousSibling;
      if (v) return v.nodeName === 'BR';
    }
    return true;
  }
  function mitZeitmarken(html, dauer) {
    const feld = document.createElement('template');
    feld.innerHTML = html;
    const lauf = document.createTreeWalker(feld.content, NodeFilter.SHOW_TEXT), knoten = [];
    while (lauf.nextNode()) if (!lauf.currentNode.parentElement?.closest('a')) knoten.push(lauf.currentNode);
    // Erst alle Fundstellen bestimmen, dann ersetzen: sonst sähe die Zeilenanfang-Prüfung schon umgebaute Nachbarn.
    const funde = knoten.map(n => [n, [...n.data.matchAll(ZEIT)].filter(m => {
      const sek = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      if (dauer && sek >= dauer) return false;
      if (/^\s*(Uhr\b|[AP]M\b|[ap]\.m\.)/.test(n.data.slice(m.index + m[0].length))) return false;
      return /[(\[]\s*$/.test(n.data.slice(0, m.index)) || amZeilenanfang(n, m.index);
    })]);
    for (const [n, treffer] of funde) {
      for (const m of treffer.reverse()) {
        const rest = n.splitText(m.index);
        rest.deleteData(0, m[0].length);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'zeitmarke'; b.dataset.tun = 'zeit';
        b.dataset.s = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
        b.textContent = m[0];
        n.parentNode.insertBefore(b, rest);
      }
    }
    return feld.innerHTML;
  }

  // Kapitel angetippt: in der laufenden Folge springen, sonst diese Folge dort starten.
  function springeZuZeit(f, sek) {
    if (player.aktuell()?.key === f.key && (cast_.aktiv() || player.bereit(f.key))) {
      player.springeZu(sek);
      if (!laeuft()) player.umschalten();
    } else {
      store.setzeFolge(f.key, { pos: sek });
      player.spiele([f]);
      zeigeWennBild();
    }
  }

  // Fehlen die ausführlichen Shownotes im Eintrag, kommen sie aus der Ablage (sonst einmal frisch aus dem Feed) und
  // ersetzen nur das Textfeld, damit die Seite nicht springt.
  async function zeigeNotizen(f) {
    const feld = blatt.querySelector('.notizen');
    if (!feld || f.html) return;
    let roh = await notizen.lies(f.key);
    if (roh === undefined && navigator.onLine && f.feed) {
      try {
        const folgen = (await feeds.lade(f.feed, BEHALTEN)).folgen;
        await notizen.merke(f.feed, folgen);
        roh = folgen.find(x => f.feed + '|' + x.guid === f.key)?.html;
      } catch { /* dann bleibt der kurze Text stehen */ }
    }
    const h = roh ? feeds.sauber(roh) : '';
    if (h && feld.isConnected) feld.innerHTML = mitZeitmarken(h, f.dauer);
  }

  function neue() {
    return D.abos.flatMap(a => ordne(a, folgenVon(a).filter(f => !archiviert(a, f)))
      .slice(0, 3))
      .sort((x, y) => y.datum - x.datum);
  }

  // Von Hand geschobene Reihenfolge. Was dort noch nicht steht: frisch Erschienenes kommt nach oben,
  // Älteres, das erst jetzt nachrückt, nach unten.
  function geordnet(reihe, liste) {
    if (!reihe?.length) return liste;
    const platz = new Map(reihe.map((k, i) => [k, i]));
    const bekannt = liste.filter(f => platz.has(f.key)).sort((x, y) => platz.get(x.key) - platz.get(y.key));
    const juengste = Math.max(0, ...bekannt.map(f => f.datum || 0)), rest = liste.filter(f => !platz.has(f.key));
    return [...rest.filter(f => f.datum > juengste), ...bekannt, ...rest.filter(f => !(f.datum > juengste))];
  }
  const neuHeute = () => geordnet(D.einstellungen.neuReihe, neue());
  const neuPodcast = a => geordnet(a.reihe, ordne(a, folgenVon(a).filter(f => !archiviert(a, f))));
  // Smart-Playlist: die Folgen entstehen jedes Mal neu aus der Regel, nichts wird gespeichert.
  function smartFolgen(r) {
    const feeds = Array.isArray(r.quelle) ? r.quelle : null;
    let pool;
    if (r.fav && r.quelle !== 'neu') pool = favKeys().map(folgeZu).filter(f => f && (!feeds || feeds.includes(f.feed)));   // Favoriten gibt es auch von abbestellten Podcasts
    else if (r.quelle === 'neu') pool = neuHeute();
    else pool = D.abos.filter(a => !feeds || feeds.includes(a.url)).flatMap(a => folgenVon(a).filter(f => !archiviert(a, f)));
    const min = (r.minMin || 0) * 60, max = (r.maxMin || 0) * 60;
    let aus = pool.filter(f => {
      const z = store.folge(f.key);
      if (r.ungehoert && z.gehoert) return false;
      if (r.angefangen && !(z.pos > 0 && !z.gehoert)) return false;
      if (r.geladen && !downloads.hat(f.key)) return false;
      if (r.fav && !z.fav) return false;
      if ((min || max) && !f.dauer) return false;
      return (!min || f.dauer >= min) && (!max || f.dauer <= max);
    });
    const art = r.sortierung === 'heute' && r.quelle !== 'neu' ? 'neu' : r.sortierung;
    if (art === 'neu') aus = aus.slice().sort((x, y) => y.datum - x.datum);
    else if (art === 'alt') aus = aus.slice().sort((x, y) => x.datum - y.datum);
    else if (art === 'kurz') aus = aus.slice().sort((x, y) => (x.dauer || 1e9) - (y.dauer || 1e9));
    return aus.slice(0, r.max || 20);
  }
  const listenFolgen = p => p.regel ? smartFolgen(p.regel) : p.eintraege.map(e => folgeZu(e.key)).filter(Boolean);
  // was: 'heute', 'pod' (offene Podcast-Seite) oder 'pl:Kennung'
  function folgenDer(was) {
    if (was === 'heute') return neuHeute();
    if (was === 'pod') return abo(offen) ? neuPodcast(abo(offen)) : [];
    const p = playlisten.finde(was.slice(3));
    return p ? listenFolgen(p) : [];
  }
  // „Alle abspielen“ ist zugleich Anhalten und Weiter: der Knopf folgt dem Zustand der Liste, die damit gestartet wurde.
  let alleQuelle = null;   // { was, liste }: die Reihe, die „Alle“ zuletzt gestartet hat
  function alleStand(was) {
    if (!alleQuelle || alleQuelle.was !== was || player.reihe() !== alleQuelle.liste) return 'aus';
    const f = player.aktuell();
    if (!f) return 'aus';
    return laeuft() ? 'laeuft' : store.folge(f.key).gehoert ? 'aus' : 'pause';
  }
  // kurz: für den kleinen Knopf über der Liste, sonst der lange Text
  const alleSicht = (was, kurz) => {
    const s = alleStand(was);
    if (s === 'laeuft') return { zeichen: '⏸', wort: t('anhalten'), lang: t('anhalten') };
    if (s === 'pause') return { zeichen: '▶', wort: t(kurz ? 'alleWeiter' : 'alleWeiterLang'), lang: t('alleWeiterLang') };
    return { zeichen: '▶', wort: t(kurz ? 'alleAbspielen' : 'alleAbspielenLang'), lang: t('alleAbspielenLang') };
  };
  const alleKnopf = was => { const s = alleSicht(was, true); return `<button type="button" class="sortknopf" data-tun="alle" data-was="${esc(was)}" aria-label="${esc(s.lang)}">${s.zeichen} ${esc(s.wort)}</button>`; };
  function spieleAlle(was) {
    if (alleStand(was) !== 'aus') return player.umschalten();
    const liste = folgenDer(was).filter(f => !store.folge(f.key).gehoert);
    if (!liste.length) return melde(t('alleGehoert'));
    alleQuelle = { was, liste };
    player.spiele(liste);
    zeigeWennBild();
  }

  const neuListeForm = () => `<form class="suchfeld neuliste" data-form="neueListe">
      <input type="text" name="plNeu" required maxlength="60" placeholder="${esc(t('listeNeuName'))}" aria-label="${esc(t('listeNeuName'))}" autocomplete="off" enterkeyhint="done">
      <button class="haupt">${esc(t('anlegen'))}</button></form>`;
  function listenStand(p) {
    const min = Math.round(listenFolgen(p).filter(f => !store.folge(f.key).gehoert).reduce((s, f) => s + (f.dauer || 0), 0) / 60);
    return t('listenStand', { n: p.regel ? listenFolgen(p).length : p.eintraege.length, min }) + (p.id === playlisten.standardId() ? ' · ★ ' + t('listeIstStandard') : '');
  }
  // Eigene Seite in der unteren Leiste: Übersicht aller Playlisten, darin eine Liste öffnen.
  function seiteListenTab() {
    if (offen?.startsWith('pl:')) { const p = playlisten.finde(offen.slice(3)); if (p) return seiteListe(p); }
    offen = null;
    return seiteListen();
  }
  function seiteListen() {
    return `<h2>${esc(t('listenTitel'))}</h2><p class="hinweis">${esc(t('listenHinweis'))}</p>
      ${playlisten.alle().map(p => `<div class="zeile"><div class="haupttext"><button type="button" class="mitte" data-tun="oeffneListe" data-id="${esc(p.id)}"><span class="titel">${p.regel ? '✦ ' : ''}${esc(p.name)}</span><span class="unter">${esc(listenStand(p))}</span></button></div>
        <button type="button" class="rund haupt" data-tun="alle" data-was="pl:${esc(p.id)}" aria-label="${esc(alleSicht('pl:' + p.id).lang)}">${alleSicht('pl:' + p.id).zeichen}</button></div>`).join('')}
      ${neuListeForm()}${smartAuswahl()}`;
  }
  // Fertige Regeln zum Anlegen (Vorlage: Kennung, Name, Regel) und der Weg zur eigenen Regel.
  const SMART = [
    ['neu', 'smartNeu', { quelle: 'neu', ungehoert: true, sortierung: 'heute', max: 100 }],
    ['angefangen', 'smartAngefangen', { quelle: 'alle', angefangen: true, sortierung: 'neu', max: 50 }],
    ['kurz', 'smartKurz', { quelle: 'alle', ungehoert: true, maxMin: 15, sortierung: 'neu', max: 30 }],
    ['lang', 'smartLang', { quelle: 'alle', ungehoert: true, minMin: 45, sortierung: 'neu', max: 30 }],
    ['geladen', 'smartGeladen', { quelle: 'alle', ungehoert: true, geladen: true, sortierung: 'neu', max: 50 }],
  ];
  function smartAuswahl() {
    const da = v => playlisten.alle().some(p => p.regel?.vorlage === v);
    const knoepfe = SMART.filter(([v]) => !da(v)).map(([v, name]) => `<button type="button" data-tun="smartNeu" data-v="${v}">＋ ${esc(t(name))}</button>`).join('');
    return `<h2>✦ ${esc(t('smartTitel'))}</h2><p class="hinweis">${esc(t('smartUebersicht'))}</p>
      <div class="knoepfe smartneu">${knoepfe}<button type="button" data-tun="smartNeu" data-v="eigen">＋ ${esc(t('smartEigen'))}</button></div>`;
  }
  const regelText = r => {
    const teile = [Array.isArray(r.quelle) ? t('rTextBestimmt', { n: r.quelle.length }) : t(r.quelle === 'neu' ? 'rTextNeu' : 'rTextAlle')];
    for (const [feld, wort] of [['ungehoert', 'rUngehoert'], ['angefangen', 'rAngefangen'], ['geladen', 'rGeladen'], ['fav', 'rFav']]) if (r[feld]) teile.push(t(wort));
    if (r.minMin && r.maxMin) teile.push(t('rTextZwischen', { von: r.minMin, bis: r.maxMin }));
    else if (r.minMin) teile.push(t('rTextUeber', { n: r.minMin }));
    else if (r.maxMin) teile.push(t('rTextUnter', { n: r.maxMin }));
    teile.push(t({ heute: 'rSortHeute', neu: 'rSortNeu', alt: 'rSortAlt', kurz: 'rSortKurz' }[r.sortierung] || 'rSortNeu'), t('rTextMax', { n: r.max }));
    return teile.join(' · ');
  };
  function regelForm(p) {
    const r = p.regel, bestimmt = Array.isArray(r.quelle), q = bestimmt ? 'bestimmt' : r.quelle;
    const box = (name, wort) => `<label class="haken radiozeile"><input type="checkbox" name="${name}"${r[name] ? ' checked' : ''}> ${esc(t(wort))}</label>`;
    const opt = (v, wort, an) => `<option value="${v}"${an ? ' selected' : ''}>${esc(t(wort))}</option>`;
    return `<div class="karte regelform" data-id="${esc(p.id)}"><h3>${esc(t('regelTitel'))}</h3>
      <label class="feld untereinander">${esc(t('regelQuelle'))}<select name="quelle">${opt('neu', 'rQuelleNeu', q === 'neu')}${opt('alle', 'rQuelleAlle', q === 'alle')}${opt('bestimmt', 'rQuelleBestimmt', bestimmt)}</select></label>
      ${bestimmt ? `<div class="podauswahl">${D.abos.map(a => `<label class="haken radiozeile"><input type="checkbox" name="rFeed" value="${esc(a.url)}"${r.quelle.includes(a.url) ? ' checked' : ''}> ${esc(a.titel)}</label>`).join('') || `<p class="hinweis">${esc(t('rKeinePodcasts'))}</p>`}</div>` : ''}
      ${box('ungehoert', 'rUngehoert')}${box('angefangen', 'rAngefangen')}${box('geladen', 'rGeladen')}${box('fav', 'rFav')}
      <div class="zweifeld"><label class="feld untereinander">${esc(t('rMinLabel'))}<input type="number" name="minMin" min="0" max="600" inputmode="numeric" value="${r.minMin || ''}" placeholder="0"></label>
        <label class="feld untereinander">${esc(t('rMaxLabel'))}<input type="number" name="maxMin" min="0" max="600" inputmode="numeric" value="${r.maxMin || ''}" placeholder="–"></label></div>
      <label class="feld untereinander">${esc(t('rSortLabel'))}<select name="sortierung">${q === 'neu' ? opt('heute', 'rSortHeute', r.sortierung === 'heute') : ''}${opt('neu', 'rSortNeu', r.sortierung === 'neu' || r.sortierung === 'heute' && q !== 'neu')}${opt('alt', 'rSortAlt', r.sortierung === 'alt')}${opt('kurz', 'rSortKurz', r.sortierung === 'kurz')}</select></label>
      <label class="feld untereinander">${esc(t('rBegrenzung'))}<input type="number" name="max" min="1" max="100" inputmode="numeric" value="${r.max}"></label></div>`;
  }
  function liesRegel(el) {
    const f = n => el.querySelector(`[name=${n}]`), q = f('quelle').value;
    let sort = f('sortierung').value;
    if (sort === 'heute' && q !== 'neu') sort = 'neu';
    return {
      quelle: q === 'bestimmt' ? [...el.querySelectorAll('[name=rFeed]:checked')].map(i => i.value) : q,
      ungehoert: f('ungehoert').checked, angefangen: f('angefangen').checked, geladen: f('geladen').checked, fav: f('fav').checked,
      minMin: f('minMin').value, maxMin: f('maxMin').value, sortierung: sort, max: f('max').value
    };
  }
  function seiteListe(p) {
    const folgen = listenFolgen(p), std = p.id === playlisten.standardId(), gehoert = folgen.some(f => store.folge(f.key).gehoert);
    return `<div class="knoepfe"><button type="button" data-tun="zeigeListen">${esc(t('zurueck'))}</button></div>
      ${playlisten.fest(p.id) ? `<h3>${esc(p.name)}</h3>` : `<div class="suchfeld"><input type="text" data-wahl="plName" data-id="${esc(p.id)}" value="${esc(p.name)}" maxlength="60" aria-label="${esc(t('listeNameFeld'))}" enterkeyhint="done"></div>`}
      <p class="hinweis">${esc(listenStand(p))}</p>${p.regel ? `<p class="hinweis regeltext">✦ ${esc(regelText(p.regel))}</p>` : ''}
      <div class="knoepfe"><button type="button" class="haupt" data-tun="alle" data-was="pl:${esc(p.id)}">${alleSicht('pl:' + p.id).zeichen} ${esc(alleSicht('pl:' + p.id).wort)}</button>
        ${gehoert && !p.regel ? `<button type="button" data-tun="plGehoerte" data-id="${esc(p.id)}">${esc(t('gehoerteRaus'))}</button>` : ''}</div>
      ${p.regel ? `<details class="mehr regel"${regelAuf ? ' open' : ''}><summary>✦ ${esc(t('regelAendern'))}</summary>${regelForm(p)}</details>${listenOptionen(p, std)}` : ''}
      <div data-liste="pl:${esc(p.id)}">${folgen.map(f => folgeZeile(aboOderKopie(f), f, true, p.regel ? { immerLaden: true } : { ziehbar: true, immerLaden: true, listeBearbeiten: folgen.length })).join('')}</div>
      ${p.regel ? `<p class="hinweis">${esc(t(folgen.length ? 'smartHinweis' : 'smartLeer'))}</p>`
        : folgen.length ? `<p class="hinweis wischtipp">${esc(t('wischTippListe'))}</p>` : `<p class="hinweis">${esc(t('listeLeer'))}</p>`}
      ${p.regel ? '' : listenOptionen(p, std)}`;
  }
  // Selten gebraucht, deshalb eingeklappt: Standard-Playlist ändern (mit Rückfrage) und Playlist löschen.
  function listenOptionen(p, std) {
    const alt = playlisten.standard()?.name || '';
    const standard = p.regel ? '' : std ? `<p class="hinweis">★ ${esc(t('istStandardText'))}</p>`
      : stdFrage === p.id ? `<div class="karte frage"><p>${esc(t('standardFrage', { name: p.name, alt }))}</p>
          <div class="knoepfe"><button type="button" class="haupt" data-tun="plStandard" data-id="${esc(p.id)}">${esc(t('standardJa'))}</button><button type="button" data-tun="plStandardNein">${esc(t('abbrechenWort'))}</button></div></div>`
      : `<div class="knoepfe"><button type="button" data-tun="plStandardFrage" data-id="${esc(p.id)}">★ ${esc(t('standardFestlegen'))}</button></div>`;
    const loeschen = playlisten.fest(p.id) ? '' : `<div class="knoepfe"><button type="button" data-tun="plLoeschen" data-id="${esc(p.id)}">🗑 ${esc(t('listeLoeschen'))}</button></div>`;
    return `<details class="mehr optionen"${optOffen || stdFrage === p.id ? ' open' : ''}><summary>${esc(t('optionen'))}</summary>${standard}${loeschen}</details>`;
  }

  // Eine Folge auf eine Playlist setzen (ohne die langen Texte, der Speicher ist klein).
  let wahlFolge = null, wahlVonPlayer = false;
  function setzeAufListe(id, f) {
    const p = playlisten.finde(id);
    if (!p) return;
    const kopie = kopieVon(f);
    delete kopie.text; delete kopie.html;
    const neu = playlisten.dazu(id, f.key, kopie);
    zeichne();
    melde(t(neu ? 'aufListe' : 'schonAufListe', { name: p.name }), neu ? t('rueckgaengig') : null, neu ? () => { playlisten.raus(id, [f.key]); zeichne(); } : null, 'zurueck');
  }
  const aufStandard = f => setzeAufListe(playlisten.standard().id, f);
  function waehlePlaylist(f) {
    wahlFolge = f;
    wahlVonPlayer = blatt.open && blattArt === 'player';
    blattArt = 'liste'; blatt.classList.remove('voll');
    fuelleBlatt(`<h3>${esc(t('waehleListe'))}</h3><p class="hinweis">${esc(f.titel)}</p>
      <div class="listenwahl">${playlisten.alle().filter(p => !p.regel).map(p => `<button type="button" data-tun="inListe" data-id="${esc(p.id)}">${p.id === playlisten.standardId() ? '★ ' : ''}${esc(p.name)}</button>`).join('')}</div>
      ${neuListeForm()}<div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`);
    oeffneBlatt();
  }
  function inGewaehlte(id) {
    if (wahlFolge) setzeAufListe(id, wahlFolge);
    wahlFolge = null;
    if (wahlVonPlayer) zeigePlayer(); else blatt.close();
  }
  const plKnopf = () => `<button type="button" data-tun="plWahl">➕ ${esc(t('plKnopf'))}</button>`;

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

  async function hole(a, anzahl) {
    const feed = await feeds.lade(a.url, anzahl);
    await downloads.bereit;
    notizen.merke(a.url, feed.folgen);
    feed.folgen.forEach(f => { f.html = ''; });
    // Früher gesehene Folgen bleiben (Archiv!), auch wenn sie nicht mehr unter den neuesten im Feed sind.
    const dabei = new Set(feed.folgen.map(f => f.guid));
    const frueher = (store.cache[a.url]?.folgen || []).filter(f => !dabei.has(f.guid)).map(f => Object.assign({}, f, { text: '', html: '' }));
    feed.folgen = feed.folgen.concat(frueher).sort((x, y) => y.datum - x.datum)
      .filter((f, i) => i < BEHALTEN || downloads.hat(a.url + '|' + f.guid) || store.folge(a.url + '|' + f.guid).fav || playlisten.hat(a.url + '|' + f.guid))
      // Beschreibungen nur für die neuesten: der Browser-Speicher ist klein und wird mit den anderen Apps geteilt.
      .map((f, i) => i < 25 ? f : Object.assign({}, f, { text: '', html: '' }));
    store.cache[a.url] = feed;
    a.titel = feed.titel || a.titel;
    store.sichern('cache', 'abos');
    return feed;
  }

  // Ältere Folgen nachladen (je 25) und die aus dem Archiv gelöschten zurückholen. Alles davon kommt ins Archiv, nie unter „Neu“.
  async function ladeAeltere(a) {
    if (holtAeltere) return;
    const vorher = new Set(folgenVon(a).map(f => f.key));
    // Ins Archiv kommt nur, was älter ist als das schon Bekannte: eine inzwischen neu erschienene Folge bleibt unter „Neu“.
    const aelteste = Math.min(...folgenVon(a).map(f => f.datum));
    Object.keys(D.folgen).filter(k => k.startsWith(a.url + '|') && D.folgen[k].weg).forEach(k => store.setzeFolge(k, { weg: false, arch: true }));
    holtAeltere = a.url;
    zeichne();
    let fehler = false;
    try { await hole(a, Math.min(BEHALTEN, (store.cache[a.url]?.folgen.length || 0) + 25)); } catch { fehler = true; }
    holtAeltere = '';
    const nachgeladen = folgenVon(a).filter(f => !vorher.has(f.key) && !(f.datum > aelteste)), dazu = nachgeladen.length;
    nachgeladen.forEach(f => { if (store.folge(f.key).arch === undefined) store.setzeFolge(f.key, { arch: true }); });
    if (dazu > 0) archivAuf = true;
    zeichne();
    melde(dazu > 0 ? t('aeltereDazu', { n: dazu }) : fehler ? t('ladeFehler', { name: a.titel }) : t('aeltereKeine'));
  }

  // Bis 0.8.3 landeten nachgeladene ältere Folgen unter „Neu“: einmal je Gerät ins Archiv legen. Die neuesten 25 je
  // Podcast bleiben, wie sie sind, ebenso Favoriten, Angefangenes und Heruntergeladenes.
  async function raeumeNachgeladeneAuf() {
    if (store.lokal('nachgeladeneImArchiv', false)) return;
    await downloads.bereit;
    for (const a of D.abos) {
      for (const f of folgenVon(a)) {
        const z = store.folge(f.key);
        if (f.nr >= 25 && z.arch === undefined && !z.fav && !z.pos && !downloads.hat(f.key)) store.setzeFolge(f.key, { arch: true });
      }
    }
    store.lokalSichern('nachgeladeneImArchiv', true);
    zeichne();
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
    if (r.liste.length) { player.spiele(r.liste); zeigeWennBild(); } else melde(t('routineLeer'));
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
  // Leere Liste = alle Sprachen. Frühere Einzelwahl (suchsprache) wird übernommen.
  const suchSprachen = () => D.einstellungen.suchsprachen ?? (D.einstellungen.suchsprache === '' ? [] : [D.einstellungen.suchsprache ?? 'de']);
  const SPRACHEN_SUCHE = [['de', 'Deutsch'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano']];
  const sprachChips = () => `${SPRACHEN_SUCHE.map(([w, n]) => `<button type="button" class="${suchSprachen().includes(w) ? 'da' : ''}" data-tun="suchSprache" data-s="${w}" aria-pressed="${suchSprachen().includes(w)}">${esc(n)}</button>`).join('')}<button type="button" class="${suchSprachen().length ? '' : 'da'}" data-tun="suchSprache" data-s="*" aria-pressed="${!suchSprachen().length}">${esc(t('alleSprachen'))}</button>`;

  async function sucheNach(begriff) {
    Object.assign(fund, { begriff, treffer: null, laeuft: true, fehler: false, modus: '', grund: '' });
    zeichne();
    const sprache = suchSprachen(), nummer = fund.nummer = (fund.nummer || 0) + 1;
    try {
      const treffer = await suche.finde(begriff, sprache);
      if (nummer === fund.nummer) Object.assign(fund, { treffer, laeuft: false });
    } catch {
      if (nummer === fund.nummer) Object.assign(fund, { laeuft: false, fehler: true });
    }
    zeichne();
  }

  // Ähnliche Podcasts (Empfehlungen von fyyd): zu allen eigenen Abos (modus „passend“) oder zu einem einzelnen Treffer (modus „zu“).
  async function sucheAehnliche(quellen, modus, grund) {
    Object.assign(fund, { treffer: null, laeuft: true, fehler: false, modus, grund });
    zeichne();
    const nummer = fund.nummer = (fund.nummer || 0) + 1;
    try {
      const treffer = await suche.aehnliche(quellen, { schon: D.abos.map(a => a.url), sprachen: suchSprachen() });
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

  // Über den Treffern: der Knopf „Passend zu meinen Podcasts“, oder die Überschrift, wenn gerade Empfehlungen gezeigt werden.
  function passendKopf() {
    const knopf = D.abos.length ? `<div class="chips passend"><button type="button" data-tun="aehnlichPassend" class="${fund.modus === 'passend' ? 'da' : ''}" aria-pressed="${fund.modus === 'passend'}">✨ ${esc(t('aehnlichKnopf'))}</button></div><p class="hinweis klein">${esc(t('aehnlichInfo'))}</p>` : '';
    const titel = fund.modus ? `<h2>✨ ${esc(fund.modus === 'zu' ? t('aehnlichTitelZu', { name: fund.grund }) : t('aehnlichTitelPassend'))}</h2>` : '';
    return knopf + titel;
  }

  function trefferHtml() {
    const kopf = passendKopf();
    if (fund.laeuft) return `${kopf}<p class="hinweis">${esc(t('sucht'))}</p>`;
    if (fund.fehler) return `${kopf}<p class="hinweis">${esc(t('sucheFehler'))}</p>`;
    if (!fund.treffer) return `${kopf}<p class="hinweis">${esc(t('sucheTipp'))}</p>`;
    if (!fund.treffer.length) return `${kopf}<p class="hinweis">${esc(t(fund.modus ? 'aehnlichLeer' : 'nichtsGefunden'))}</p>`;
    return kopf + fund.treffer.map((tr, i) => {
      const drin = !!abo(tr.feed), inR = D.routine.includes(tr.feed);
      const knopf = fund.holt.has(tr.feed) ? `<button type="button" disabled>⏳ ${esc(t('laedtKurz'))}</button>`
        : drin ? `<button type="button" class="da" disabled>✔ ${esc(t('abonniert'))}</button>
            <button type="button" class="${inR ? 'da' : ''}" data-tun="trefferRoutine" data-treffer="${i}">${inR ? '✔' : '＋'} ${esc(t('routine'))}</button>`
          : `<button type="button" class="haupt" data-tun="abonnieren" data-treffer="${i}">＋ ${esc(t('abonnieren'))}</button>`;
      return `<div class="zeile">${bildHtml(tr.bild, tr.titel)}<div class="haupttext">
        <span class="titel">${podLink(tr.feed, tr.titel)}</span><span class="unter">${esc([tr.autor, tr.genre].filter(Boolean).join(' · '))}</span>
        ${fund.modus === 'passend' && tr.wegen?.length ? `<span class="unter">${esc(t('aehnlichWie', { namen: tr.wegen.slice(0, 2).join(', ') }))}</span>` : ''}
        <div class="chips">${knopf}<button type="button" data-tun="aehnlichZu" data-treffer="${i}">✨ ${esc(t('aehnlichChip'))}</button></div></div></div>`;
    }).join('');
  }

  function seiteSuche() {
    return `<form class="suchfeld" data-form="suche" role="search">
        <input type="search" name="begriff" required value="${esc(fund.begriff)}" placeholder="${esc(t('suchPlatz'))}" aria-label="${esc(t('suche'))}" enterkeyhint="search">
        <button class="haupt">${esc(t('suche'))}</button>
      </form>
      <div class="sprachwahl"><span>${esc(t('podcastSprache'))}</span><div class="chips" id="sprachchips">${sprachChips()}</div></div>
      <div id="treffer" data-sprache="${D.einstellungen.sprache}">${trefferHtml()}</div>`;
  }

  // ---- Seiten ----
  // Herunterladen: Pfeil in die Wanne, davor ein fester Platz für ⏳ oder den grünen Haken, damit nichts verrutscht.
  // Geladen ist nur eine Anzeige; antippen lässt sich das Zeichen nur, solange die Datei fehlt (und nicht im Archiv).
  const PFEIL = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>';
  function ladeKnopf(f) {
    const inhalt = vor => `<b aria-hidden="true">${vor}</b>${PFEIL}`;
    if (downloads.laedt(f.key)) return `<button type="button" class="ladezeichen" disabled aria-label="${esc(t('laedtKurz'))}">${inhalt('⏳')}</button>`;
    return downloads.hat(f.key)
      ? `<span class="marke ladezeichen da" role="img" aria-label="${esc(t('geladen'))}">${inhalt('✔')}</span>`
      : `<button type="button" class="ladezeichen" data-tun="laden" aria-label="${esc(t('herunterladen'))}">${inhalt('')}</button>`;
  }

  // Balken neben dem Stern: wie weit eine angefangene Folge gehört ist.
  function hoerBalken(f, z) {
    const an = z.pos > 0 && !z.gehoert && f.dauer;
    return `<span class="balken hoerbalken" aria-hidden="true"${an ? '' : ' hidden'}><i style="width:${an ? Math.min(100, Math.round(z.pos / f.dauer * 100)) : 0}%"></i></span>`;
  }
  // Während des Abspielens wandert nur der Balken der laufenden Folge mit.
  function zeichneBalken() {
    const f = player.aktuell();
    if (!f) return;
    const pos = player.stelle(), dauer = player.ton.duration || f.dauer;
    if (!(pos > 5) || !dauer) return;
    for (const zeile of document.querySelectorAll('#inhalt .zeile[data-key]')) {
      const b = zeile.dataset.key === f.key && zeile.querySelector('.hoerbalken');
      if (!b) continue;
      b.hidden = false;
      b.firstElementChild.style.width = Math.min(100, pos / dauer * 100) + '%';
    }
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
      if (playlisten.hat(key)) continue;   // was auf einer Playlist steht, behält seine Datei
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

  // Videofolgen haben zwei Knöpfe (links mit Bild, rechts nur Ton), alles andere einen.
  const istVideo = f => !!f.typ?.startsWith('video');
  // „Nur Audio“ je Videopodcast; wo nichts gewählt ist, gilt der Schalter im Menü.
  const hatVideo = a => folgenVon(a).some(istVideo);
  const nurTon = a => a.nurTon ?? D.einstellungen.videoNurTon !== false;
  function setzeNurTon(a, ein) { a.nurTon = ein; store.sichern('abos'); }
  function spielKnoepfe(f) {
    const spielt = player.aktuell()?.key === f.key && laeuft(), bild = spielt && player.mitBild();
    if (!istVideo(f)) return `<span class="spiel"><button type="button" class="rund haupt" data-tun="spiel" aria-label="${esc(t(spielt ? 'anhalten' : 'abspielen'))}">${spielt ? '⏸' : '▶'}</button></span>`;
    const knopf = (tun, klasse, wort, lang, an) => `<button type="button" class="rund spielart${klasse}" data-tun="${tun}" aria-label="${esc(t(an ? 'anhalten' : lang))}"><span aria-hidden="true">${an ? '⏸' : '▶'}</span><small>${esc(t(wort))}</small></button>`;
    return `<span class="spiel">${knopf('spielBild', '', 'video', 'spielVideo', bild) + knopf('spiel', ' haupt', 'audio', 'spielAudio', spielt && !bild)}</span>`;
  }
  // Die Folge, die gerade dran ist, wird angehalten oder fortgesetzt, statt neu gestartet (die Reihe bleibt).
  const dran = f => player.aktuell()?.key === f.key && (cast_.aktiv() ? laeuft() || !store.folge(f.key).gehoert : player.bereit(f.key));
  function spieleZeile(f) {
    if (dran(f)) player.umschalten(); else player.spiele([f]);
  }

  function folgeZeile(a, f, mitBild = true, { ziehbar = false, immerLaden = false, listeBearbeiten = 0 } = {}) {
    const z = store.folge(f.key), weg = archiviert(a, f);
    const info = [mitBild ? podLink(a.url, a.titel) : '', ...[datum(f.datum), minuten(f.dauer), z.gehoert ? t('gehoert') : (z.pos ? uhr(z.pos) : '')].map(esc)].filter(Boolean).join(' · ');
    return `<div class="zeile${z.gehoert ? ' gehoert' : ''}" data-key="${esc(f.key)}" data-feed="${esc(a.url)}"${ziehbar ? ' data-ziehbar' : ''}>
      ${listeBearbeiten > 1 ? `<span class="griff" role="button" aria-label="${esc(t('griffZiehen'))}" title="${esc(t('griffZiehen'))}">≡</span>` : ''}
      ${mitBild ? bildHtml(f.bild, a.titel) : ''}
      <div class="haupttext"><button type="button" class="mitte" data-tun="info"><span class="titel">${esc(f.titel)}</span></button>
      <span class="unter" data-tun="info">${istVideo(f) ? `<span class="video">${esc(t('video'))}</span> ` : ''}${info}</span>
      <div class="chips">${weg && !immerLaden ? '' : ladeKnopf(f)}${listeBearbeiten ? '' : `<button type="button" class="stern${z.fav ? ' da' : ''}" data-tun="fav" aria-label="${esc(t('favorit'))}" aria-pressed="${!!z.fav}">${z.fav ? '★' : '☆'}</button>`}${hoerBalken(f, z)}${listeBearbeiten ? `<button type="button" class="entfernen" data-tun="listeRaus" aria-label="${esc(t('wischRaus'))}" title="${esc(t('wischRaus'))}">✕</button>` : ''}</div></div>
      ${spielKnoepfe(f)}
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
    // Zugeklappt sieht man nur Start und Kurzinfo; der Pfeil daneben zeigt den Ablauf und „Ändern“.
    return `<div class="routinekopf"><button type="button" class="routine haupt" data-tun="routine"><strong>${esc(t('routineStart'))}</strong><small>${esc(unter)}</small></button>
        <button type="button" class="rund routineauf" data-tun="routineUm" aria-expanded="${routineAuf}" aria-label="${esc(t('routineAblauf'))}">${routineAuf ? '▴' : '▾'}</button></div>
      ${routineAuf ? `<div class="karte">
        <ol class="ablauf">${r.stand.map(s => `<li${s.grund ? ' class="aus"' : ''}><span class="titel">${podLink(s.a.url, s.a.titel)}</span><span class="unter">${esc(routineStand(s))}</span></li>`).join('')}</ol>
        <div class="knoepfe"><button type="button" data-tun="routineBauen">✎ ${esc(t('aendern'))}</button></div>
      </div>` : ''}`;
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
          <div class="haupttext"><span class="titel">${podLink(s.a.url, s.a.titel)}</span><span class="unter">${esc(routineStand(s))}</span>
          <div class="chips">${pfeil('hoch', '↑', i === 0)}${pfeil('runter', '↓', i === r.stand.length - 1)}<button type="button" data-tun="raus">✕ ${esc(t('entfernen'))}</button></div></div></div>`).join('') || `<p class="hinweis">${esc(t('routineKeine'))}</p>`}
      ${rest.length ? `<h2>${esc(t('nichtDabei'))}</h2>${rest.map(a => `<div class="zeile" data-feed="${esc(a.url)}">
          ${bildHtml(store.cache[a.url]?.bild, a.titel)}<div class="haupttext"><span class="titel">${podLink(a.url, a.titel)}</span></div>
          <button type="button" class="haupt" data-tun="rein">＋ ${esc(t('aufnehmen'))}</button></div>`).join('')}` : ''}
      ${!D.abos.length ? importKnoepfe() : ''}
      <h2>${esc(t('alterTitel'))}</h2>
      <div class="karte"><label>${esc(t('alterFrage'))}<select data-wahl="alter">${[24, 36, 48, 72].map(w => `<option value="${w}"${w == e.alter ? ' selected' : ''}>${esc(t('stunden', { n: w }))}</option>`).join('')}</select></label></div>`;
  }

  // „Weiterhören“: die zuletzt gestartete Folge mit ihrer Stelle, ein Tipp spielt dort weiter.
  function weiterFolge() {
    const z = D.einstellungen.zuletzt;
    if (!z?.key) return null;
    const s = store.folge(z.key);
    if (s.gehoert || s.weg || !(s.pos >= 10)) return null;
    if (player.aktuell()?.key === z.key && laeuft()) return null;   // läuft ja schon
    return folgeZu(z.key) || Object.assign({}, z, { nr: 99, rang: 99 });
  }

  function weiterKarte() {
    const f = weiterFolge();
    if (!f) return '';
    const pos = store.folge(f.key).pos;
    const stand = f.dauer ? t('weiterStand', { pos: uhr(pos), ganz: uhr(f.dauer) }) : t('weiterBei', { pos: uhr(pos) });
    return `<div class="zeile weiter" data-tun="weiterhoeren">${bildHtml(f.bild, f.podcast)}
      <span class="haupttext"><span class="kleinlabel">${esc(t('weiterhoeren'))}</span><span class="titel">${esc(f.titel)}</span><span class="unter">${podLink(f.feed, f.podcast)} · ${esc(stand)}</span>
      ${f.dauer ? `<span class="balken"><i style="width:${Math.min(100, Math.round(pos / f.dauer * 100))}%"></i></span>` : ''}</span>
      <button type="button" class="rund haupt" aria-label="${esc(t('weiterhoeren'))}">▶</button></div>`;
  }

  // Nur im Browser löscht „Websitedaten löschen“ alles, die Android-App hat ihren eigenen Speicher. Der Link hilft
  // danach nur, wenn schon einmal abgeglichen wurde und zuletzt höchstens das Netz fehlte.
  const abgleichSchuetzt = () => { const s = abgleich.stand(); return abgleich.an() && !!s.ok && (!s.fehler || s.fehler === 'netz'); };
  const webHinweis = () => window.Capacitor ? '' : `<p class="hinweis" id="webWeg">${esc(abgleichSchuetzt() ? t('webWegAbgleich') : t('webWeg'))}</p>`;

  // Ohne Abgleich liegt alles nur auf diesem Gerät: daran erinnern, bis er an ist oder die Erinnerung abgestellt wird.
  const nurHierKarte = () => abgleich.an() || store.lokal('ohneErinnerung', false) ? '' : `<div class="karte" id="nurHier"><p class="hinweis">${esc(window.Capacitor ? t('nurHier') : t('nurHierWeb'))}</p>
    <div class="knoepfe"><button type="button" class="haupt" data-tun="zumAbgleich">${esc(t('nurHierEin'))}</button><button type="button" data-tun="erinnerungAus">${esc(t('nurHierAus'))}</button></div></div>`;

  // Geprüft wird beim Start und bei jedem Abgleich danach. Ohne Netz bleibt die App still.
  function zeigeAbgleichBalken() {
    const fehler = abgleich.an() && navigator.onLine ? abgleich.stoerung() : '';
    $('abgleichbalken').hidden = !fehler;
    $('abgleichbalken').textContent = fehler ? t('abgleichStoert', { grund: t('syncFehler_' + fehler) }) : '';
  }

  // In der Android-App lässt sich der aufgehobene Link nicht antippen, deshalb ein Feld zum Einfügen.
  const apkLinkFeld = () => `<p><input type="url" id="apkLink" placeholder="${esc(t('apkLinkPlatz'))}" aria-label="${esc(t('apkLinkPlatz'))}"></p>
    <p><button type="button" data-tun="apkLinkHolen">${esc(t('apkLinkHolen'))}</button></p>`;

  function seiteHeute() {
    if (bauen) return seiteRoutine();
    if (!D.abos.length) return `<div class="karte"><p>${esc(t('willkommen'))}</p>${abgleich.an() ? '' : `<p class="hinweis" id="schonBenutzt">${esc(t('schonBenutzt'))}</p>`}${abgleich.an() || !window.Capacitor ? '' : apkLinkFeld()}${importKnoepfe()}</div>`;
    const liste = neuHeute();
    return `${nurHierKarte()}${weiterKarte()}${routineKarte()}
      <h2 class="mitknopf"><span>${esc(t('neu'))} (${liste.length})${laedt ? ' · ' + esc(t('laedt')) : ''}</span>
        <span class="kopfknoepfe">${D.einstellungen.neuReihe?.length ? `<button type="button" class="sortknopf" data-tun="neuDatum">↺ ${esc(t('nachDatum'))}</button>` : ''}${liste.length ? alleKnopf('heute') : ''}</span></h2>
      <div data-liste="heute">${liste.map(f => folgeZeile(abo(f.feed), f, true, { ziehbar: true })).join('')}</div>
      ${liste.length ? '' : `<p class="hinweis">${esc(t('nichtsNeu'))}</p>`}`;
  }

  // Zahl der neuen (nicht archivierten, noch nicht gehörten) Folgen als Marke am Podcast-Bild.
  const neuZahl = a => folgenVon(a).filter(f => !archiviert(a, f) && !store.folge(f.key).gehoert).length;
  function mitZahl(a, bild) {
    const n = neuZahl(a);
    return `<span class="bildbox">${bild}${n ? `<b class="zahl" role="img" aria-label="${esc(t('neuZahl', { n }))}">${n > 99 ? '99+' : n}</b>` : ''}</span>`;
  }

  // Abos-Liste: Kacheln oder kompakt. In der Kompaktliste hat jeder Podcast unter dem Namen eine Schnellauswahl
  // (Voreinstellung, Morgenroutine, automatisch laden, Sortierung, Tempo). Verschieben: Podcast halten und schieben.
  function aboKarte(a) {
    const c = store.cache[a.url], v = vorgabeVon(a), inR = D.routine.includes(a.url);
    const chip = (tun, text, an, wert) => `<button type="button" data-tun="${tun}"${wert ? ` data-v="${wert}"` : ''} class="${an ? 'da' : ''}" aria-pressed="${!!an}">${esc(text)}</button>`;
    const tempos = ['', 0.8, 1, 1.2, 1.4, 1.6, 2];
    return `<div class="abokarte" data-ziehbar data-feed="${esc(a.url)}">
      <button type="button" class="zeile abozeile" data-tun="oeffne">${mitZahl(a, bildHtml(c?.bild, a.titel))}<span class="haupttext"><span class="titel">${esc(a.titel)}</span><span class="unter">${esc(c?.beschr || '')}</span></span></button>
      <div class="schnell" role="group" aria-label="${esc(t('schnellGruppe', { titel: a.titel }))}">
        <div class="chips">${['news', 'normal', 'serie'].map(k => chip('schnellVorgabe', t('schnell_' + k), v === k, k)).join('')}${chip('schnellEigen', '⚙ ' + t('schnell_eigen'), v === 'eigen')}</div>
        <div class="chips">${chip('schnellRoutine', '☀ ' + t('schnellRoutine'), inR)}${chip('schnellAuto', '⬇ ' + t('schnellAuto'), a.auto)}${hatVideo(a) ? chip('schnellTon', '🎧 ' + t('schnellTon'), nurTon(a)) : ''}${chip('sortUm', '⇅ ' + t(a.sort === 'alt' ? 'sort_alt' : 'sort_neu'), a.sort === 'alt')}
          <select data-wahl="tempoPod" aria-label="${esc(t('tempoPodcast'))}">${tempos.map(w => `<option value="${w}"${String(w) === String(a.tempo ?? '') ? ' selected' : ''}>${esc(w === '' ? t('schnellTempoStd') : t('schnellTempo', { w }))}</option>`).join('')}</select></div>
      </div></div>`;
  }

  // Filtern blendet nur aus, statt neu zu zeichnen: so bleiben Eingabefeld und Tastatur stehen.
  function filtereAbos() {
    const feld = $('aboFilter');
    if (!feld) return;
    const wort = aboFilter.trim().toLocaleLowerCase();
    let da = 0;
    for (const el of inhalt.querySelectorAll('[data-ziehbar]')) {
      el.hidden = !!wort && !(abo(el.dataset.feed)?.titel || '').toLocaleLowerCase().includes(wort);
      if (!el.hidden) da++;
    }
    $('aboLeer').hidden = !wort || da > 0;
  }

  function seiteAbos() {
    if (offen === '*fav') return seiteFavoriten();
    if (offen === '*lz') return seiteLesezeichen();
    if (offen && abo(offen)) return seitePodcast(abo(offen));
    offen = null;
    const ansicht = D.einstellungen.abosAnsicht === 'kompakt' ? 'kompakt' : 'kacheln';
    const knopf = (v, wort) => `<button type="button" data-tun="aboAnsicht" data-v="${v}" class="${ansicht === v ? 'da' : ''}" aria-pressed="${ansicht === v}">${esc(t(wort))}</button>`;
    return `<div class="knoepfe sammel"><button type="button" data-tun="zeigeFav">★ ${esc(t('favTitel'))} (${favKeys().length})</button><button type="button" data-tun="zeigeLz">🔖 ${esc(t('lzTitel'))} (${lzAnzahl()})</button></div>
      ${D.abos.length ? `<div class="aboleiste"><div class="umschalter" role="group">${knopf('kacheln', 'ansichtKacheln')}${knopf('kompakt', 'ansichtKompakt')}</div><input type="search" id="aboFilter" value="${esc(aboFilter)}" placeholder="${esc(t('aboFilter'))}" aria-label="${esc(t('aboFilter'))}" autocomplete="off" enterkeyhint="done"></div>
        <p class="hinweis" id="aboLeer" hidden>${esc(t('aboFilterLeer'))}</p>` : ''}
      ${D.abos.length > 1 ? `<p class="hinweis klein">${esc(t('aboZiehHinweis'))}</p>` : ''}
      ${ansicht === 'kompakt'
        ? `<div class="aboliste">${D.abos.map(aboKarte).join('')}</div>`
        : `<div class="raster">${D.abos.map(a => `<button type="button" class="kachel" data-ziehbar data-tun="oeffne" data-feed="${esc(a.url)}">
          ${mitZahl(a, bildHtml(store.cache[a.url]?.bild, a.titel))}<span>${esc(a.titel)}</span></button>`).join('')}</div>`}
      <h2>${esc(t('podcastsDazu'))}</h2>${importKnoepfe()}`;
  }

  function seiteFavoriten() {
    const liste = favKeys().map(folgeZu).filter(Boolean).sort((x, y) => y.datum - x.datum);
    return `<div class="knoepfe"><button type="button" data-tun="zu">${esc(t('zurueck'))}</button></div>
      <h2>★ ${esc(t('favTitel'))}</h2><p class="hinweis">${esc(t('favHinweis'))}</p>
      ${liste.map(f => folgeZeile(aboOderKopie(f), f)).join('') || `<p class="hinweis">${esc(t('favLeer'))}</p>`}`;
  }

  function seiteLesezeichen() {
    const karten = lzKeys().map(folgeZu).filter(Boolean).sort((x, y) => (store.folge(y.key).lz.at(-1).ts) - (store.folge(x.key).lz.at(-1).ts));
    return `<div class="knoepfe"><button type="button" data-tun="zu">${esc(t('zurueck'))}</button></div>
      <h2>🔖 ${esc(t('lzTitel'))}</h2>
      ${karten.map(f => `<div class="karte" data-lzkey="${esc(f.key)}"><strong>${esc(f.titel)}</strong><span class="unter">${podLink(f.feed, f.podcast)}</span>${lzZeilen(f.key)}</div>`).join('') || `<p class="hinweis">${esc(t('lzLeer'))}</p>`}`;
  }

  function seitePodcast(a) {
    if (einstOffen) return seitePodcastEinst(a);
    const alle = folgenVon(a);
    const sichtbar = neuPodcast(a), weg = ordne(a, alle.filter(f => archiviert(a, f)));
    const platz = D.routine.indexOf(a.url), inR = platz >= 0;
    return `<div class="knoepfe"><button type="button" data-tun="zu">${esc(t('zurueck'))}</button></div>
      <div class="zeile">${bildHtml(store.cache[a.url]?.bild, a.titel)}<strong class="haupttext">${esc(a.titel)}</strong>
        <button type="button" class="rund" data-tun="einst" aria-label="${esc(t('einstPodcast'))}">⚙</button></div>
      <div class="karte" data-feed="${esc(a.url)}">
        <label>${esc(t('inRoutine'))}<input type="checkbox" data-wahl="routine"${inR ? ' checked' : ''}></label>
        ${hatVideo(a) ? `<label>${esc(t('videoNurTon'))}<input type="checkbox" data-wahl="nurTon"${nurTon(a) ? ' checked' : ''}></label>` : ''}
        ${inR ? `<div class="platz"><span class="unter">${esc(t('platz', { n: platz + 1, m: D.routine.length }))}</span><button type="button" data-tun="routineBauen">${esc(t('reihenfolge'))}</button></div>` : ''}
      </div>
      <h2 class="mitknopf"><span>${esc(t('neu'))} (${sichtbar.length})</span><span class="kopfknoepfe">${sichtbar.length ? alleKnopf('pod') : ''}<button type="button" class="sortknopf" data-tun="sortUm" data-feed="${esc(a.url)}">⇅ ${esc(t('sort_' + (a.sort === 'alt' ? 'alt' : 'neu')))}</button></span></h2>
      <div data-liste="pod">${sichtbar.map(f => folgeZeile(a, f, false, { ziehbar: true })).join('')}</div>
      ${sichtbar.length ? '' : `<p class="hinweis">${esc(t('nichtsNeu'))}</p>`}
      ${sichtbar.length ? `<p class="hinweis wischtipp">${esc(t('wischTippNeu'))}</p>` : ''}
      ${weg.length ? `<h2><button type="button" class="archivkopf" data-tun="archivUm" aria-expanded="${archivAuf}"><span>${archivAuf ? '▾' : '▸'}</span> ${esc(t('archiv'))} (${weg.length})</button></h2>${archivAuf ? `<div class="archivblock">${weg.map(f => folgeZeile(a, f, false)).join('')}</div><p class="hinweis wischtipp">${esc(t('wischTippArchiv'))}</p>` : ''}` : ''}
      <div class="knoepfe" data-feed="${esc(a.url)}"><button type="button" class="breit" data-tun="aeltere"${holtAeltere ? ' disabled' : ''}>${holtAeltere === a.url ? '⏳ ' + esc(t('laedtKurz')) : '⤓ ' + esc(t('aeltereLaden'))}</button></div>`;
  }

  // Einstellungsseite eines Podcasts (Zahnrad im Kopf der Podcast-Seite).
  function seitePodcastEinst(a) {
    const s = sichtVon(a), platz = D.routine.indexOf(a.url), inR = platz >= 0, vorgabe = vorgabeVon(a);
    const auswahl = (name, werte, ist, text = w => w) => `<select data-wahl="${name}">${werte.map(w => `<option value="${w}"${String(w) === String(ist) ? ' selected' : ''}>${esc(text(w))}</option>`).join('')}</select>`;
    const radio = (art, inhalt) => `<label class="radiozeile"><input type="radio" name="sicht" data-wahl="sichtArt" value="${art}"${s.art === art ? ' checked' : ''}><span>${inhalt}</span></label>`;
    const eigen = `<div class="karte">
          ${radio('neueste', `${esc(t('sichtNeuesteA'))} ${auswahl('sichtN', [1, 2, 3, 5, 10, 20], s.n ?? 1)} ${esc(t('sichtNeuesteB'))}`)}
          ${radio('tage', `${esc(t('sichtTageA'))} ${auswahl('sichtT', [1, 2, 3, 7, 14, 30], s.t ?? 2)} ${esc(t('sichtTageB'))}`)}
          ${radio('alle', esc(t('sichtAlle')))}
          ${s.art === 'tage' ? '' : `<label>${esc(t('sichtMax'))}${auswahl('sichtMax', [0, 2, 7, 14, 30, 60], s.max || 0, w => w ? t('tage', { n: w }) : t('nie'))}</label>`}
          <label>${esc(t('gehoertWann'))}${auswahl('gehoertTage', [0, 1, 3, 7, -1], gehoertVon(a), w => w === 0 ? t('sofort') : w < 0 ? t('nie') : t('nachTagen', { n: w }))}</label>
          <p class="hinweis">${esc(t('sofortHinweis'))}</p>
        </div>`;
    return `<div class="knoepfe"><button type="button" data-tun="zuEinst">${esc(t('zurueck'))}</button></div>
      <div class="zeile">${bildHtml(store.cache[a.url]?.bild, a.titel)}<strong class="haupttext">${esc(a.titel)}</strong></div>
      <div data-feed="${esc(a.url)}">
        <h2>${esc(t('sichtTitel'))}</h2>
        <div class="karte"><label class="untereinander">${esc(t('vorgabeFrage'))}${auswahl('vorgabe', ['news', 'normal', 'serie', 'eigen'], vorgabe, w => t('vorgabe_' + w))}</label></div>
        ${vorgabe === 'eigen' ? eigen : ''}
        <h2>${esc(t('anzeigeTitel'))}</h2>
        <div class="karte"><label>${esc(t('sortierung'))}${auswahl('sort', ['neu', 'alt'], a.sort === 'alt' ? 'alt' : 'neu', w => t('sort_' + w))}</label></div>
        <h2>${esc(t('wiedergabeTitel'))}</h2>
        <div class="karte"><label>${esc(t('tempoPodcast'))}${auswahl('tempoPod', ['', 0.8, 1, 1.2, 1.4, 1.6, 2], a.tempo ?? '', w => w === '' ? t('tempoStandard', { w: D.einstellungen.tempo }) : w + '×')}</label></div>
        <h2>${esc(t('ladenRoutine'))}</h2>
        <div class="karte">
          <label>${esc(t('autoLaden'))}<input type="checkbox" data-wahl="auto"${a.auto ? ' checked' : ''}></label>
          <label>${esc(t('inRoutine'))}<input type="checkbox" data-wahl="routine"${inR ? ' checked' : ''}></label>
          ${inR ? `<div class="platz"><span class="unter">${esc(t('platz', { n: platz + 1, m: D.routine.length }))}</span><button type="button" data-tun="routineBauen">${esc(t('reihenfolge'))}</button></div>` : ''}
        </div>
        <div class="knoepfe"><button type="button" data-tun="weg">${esc(t('abbestellen'))}</button></div>
      </div>`;
  }

  // Abgleich zwischen den eigenen Geräten: aus, an (mit Stand) oder noch ohne Vermittler.
  function abgleichKarte() {
    const e = D.einstellungen, s = abgleich.stand();
    const kopf = `<div class="karte" id="syncKarte"><strong>${esc(t('syncTitel'))}</strong><p class="hinweis">${esc(t('syncText'))}</p><p class="hinweis">${esc(t('syncNurLetzter'))}</p>`;
    if (!e.vermittler) return `${kopf}<p class="hinweis">${esc(t('syncOhne'))}</p></div>`;
    if (!abgleich.an()) return `${kopf}<p class="hinweis">${esc(t('syncZweites'))}</p>
      <div class="knoepfe"><button type="button" class="haupt" data-tun="syncEin">${esc(t('syncEinschalten'))}</button></div></div>`;
    const zeit = s.ok ? t('syncZuletzt', { datum: new Date(s.ok).toLocaleString(t('_ort'), { dateStyle: 'medium', timeStyle: 'short' }) }) : t('syncNie');
    return `${kopf}<p class="hinweis" id="syncStand">${esc(s.fehler ? t('syncFehler_' + s.fehler) + ' ' + zeit : zeit)}</p>
      <div class="knoepfe"><button type="button" data-tun="syncJetzt">${esc(t('syncJetzt'))}</button><button type="button" class="haupt" data-tun="syncLink">${esc(t('syncLink'))}</button>
      ${s.fehler === 'alt' || s.fehler === 'speicher' ? `<button type="button" data-tun="syncAnleitung">${esc(t('syncEinrichten'))}</button>` : ''}
      <button type="button" data-tun="syncAus">${esc(t('syncAusschalten'))}</button></div></div>`;
  }
  function seiteEinstellungen() {
    const e = D.einstellungen;
    const wahl = (name, werte, ist, text) => `<select data-wahl="${name}">${werte.map(w => `<option value="${w}"${w == ist ? ' selected' : ''}>${esc(text(w))}</option>`).join('')}</select>`;
    return `<h2>${esc(t('allgemein'))}</h2>
      <div class="karte">
        ${menueKnopf('hilfe', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01"/>', 'hilfe')}
        <label>${esc(t('sprache'))}${wahl('sprache', Object.keys(SPRACHEN), e.sprache, s => SPRACHEN[s]._name)}</label>
        <label>${esc(t('startbildAn'))}<input type="checkbox" data-wahl="startbild"${e.startbild !== false ? ' checked' : ''}></label>
      </div>
      ${updateKarte()}
      <h2>${esc(t('einstellungen'))}</h2>
      <div class="karte">
        <label>${esc(t('tempo'))}${wahl('tempo', [0.8, 1, 1.2, 1.4, 1.6, 2], e.tempo, w => w + '×')}</label>
        <label>${esc(t('sprungZ'))}${wahl('sprungZ', [5, 10, 15, 30], e.sprungZ, w => t('sekunden', { n: w }))}</label>
        <label>${esc(t('sprungV'))}${wahl('sprungV', [15, 30, 45, 60], e.sprungV, w => t('sekunden', { n: w }))}</label>
        <label>${esc(t('videoNurTon'))}<input type="checkbox" data-wahl="videoNurTon"${e.videoNurTon !== false ? ' checked' : ''}></label>
        <p class="hinweis">${esc(t('videoNurTonHinweis'))}</p>
      </div>
      <div class="karte"><strong>${esc(t('herunterladenTitel'))}</strong>
        <p class="hinweis">${esc(e.vermittler ? t('cfVerbunden', { adresse: e.vermittler.adresse }) : t('cfNicht'))}</p>
        <div class="knoepfe">${e.vermittler
          ? `<button type="button" data-tun="einladung">${esc(t('cfEinladung'))}</button><button type="button" data-tun="trennen">${esc(t('cfTrennen'))}</button>`
          : `<button type="button" data-tun="cloudflare">${esc(t('cfJa'))}</button>`}</div>
        <p class="hinweis">${esc(t('speicher', { n: downloads.eintraege().length, mb: Math.round(downloads.groesse() / 1048576) }))}</p>
        ${downloads.eintraege().length ? `<div class="knoepfe"><button type="button" data-tun="allesweg">${esc(t('allesLoeschen'))}</button></div>` : ''}
      </div>
      ${abgleichKarte()}
      <div class="karte"><strong>${esc(t('castTitel'))}</strong><p class="hinweis" id="caststand">${esc(t('cast_' + cast_.stand(), { name: cast_.geraet() }))}</p></div>
      <h2>${esc(t('datenUndInfo'))}</h2>
      <div class="karte"><strong>${esc(t('sicherungTitel'))}</strong>
        ${webHinweis()}
        <p class="hinweis">${esc(t('sicherungText'))}</p>
        <p class="hinweis" id="sicherungStand">${esc(e.letzteSicherung ? t('sicherungZuletzt', { datum: new Date(e.letzteSicherung).toLocaleString(t('_ort'), { dateStyle: 'medium', timeStyle: 'short' }) }) : t('sicherungNie'))}</p>
        ${dauerhaft === null ? '' : `<p class="hinweis" id="datenStand">${esc(t(dauerhaft ? 'datenBleiben' : 'datenKnapp'))}</p>`}
        <div class="knoepfe"><button type="button" class="haupt" data-tun="sicherungSpeichern">${esc(t('sicherungSpeichern'))}</button><button type="button" data-tun="sicherungEin">${esc(t('sicherungEinspielen'))}</button></div>
      </div>
      <div class="karte">${menueKnopf('quellen', '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>', 'quellen')}</div>
      <h2>${esc(t('weitereApps'))}</h2>
      ${weitereApps()}
      ${store.test ? `<div class="karte"><strong>${esc(t('testmodus'))}</strong>
        <p class="hinweis">${esc(t('testUhr', { zeit: new Date(store.jetzt()).toLocaleString(t('_ort')) }))}</p>
        <div class="knoepfe"><button type="button" data-tun="morgen">${esc(t('testMorgen'))}</button><button type="button" data-tun="fake">${esc(t('testFolge'))}</button>
        <button type="button" data-tun="testloeschen">${esc(t('testReset'))}</button><button type="button" data-tun="testaus">${esc(t('testAus'))}</button></div></div>` : ''}
`;
  }

  // ---- Android-App: gibt es eine neuere Version? ----
  // Die App zeigt diese Webseite, Neues an der Web-App kommt also von selbst. Verglichen wird nur die Nummer der App
  // (MARKE.huelle) mit dem neuesten GitHub-Release „android-<Nummer>“.
  // Gefragt wird nur in der Android-App, höchstens einmal am Tag oder auf Knopfdruck. Der Stand gilt nur für dieses Gerät.
  const APK = !!window.Capacitor;
  const APK_LINK = 'https://github.com/dieterstolpmann/cavecast/releases/latest/download/CAVEcast.apk';
  const APK_API = 'https://api.github.com/repos/dieterstolpmann/cavecast/releases/latest';
  const EIN_TAG = 24 * 3600 * 1000;
  const updateLies = () => { try { return JSON.parse(localStorage.getItem('pp.update')) || {}; } catch { return {}; } };
  const updateMerke = teil => { try { localStorage.setItem('pp.update', JSON.stringify({ ...updateLies(), ...teil })); } catch { /* Speicher voll */ } };
  function neuer(a, b) {   // „0.11.10“ ist neuer als „0.11.9“
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  const updateDa = () => { const n = updateLies().neu; return APK && MARKE.huelle && n && neuer(n, MARKE.huelle) ? n : ''; };
  async function sucheUpdate(vonHand) {
    if (!APK || (!vonHand && Date.now() - (updateLies().geprueft || 0) < EIN_TAG)) return;
    let ok = false;
    try {
      const antwort = await fetch(APK_API, { cache: 'no-store' });
      const nummer = antwort.ok && /^android-(\d+(?:\.\d+)*)$/.exec((await antwort.json()).tag_name)?.[1];
      if (nummer) { updateMerke({ geprueft: Date.now(), neu: nummer, ...(vonHand ? { spaeter: 0 } : {}) }); ok = true; }
    } catch { /* ohne Netz: beim nächsten Mal wieder */ }
    if (vonHand) melde(!ok ? t('updateFehler') : updateDa() ? t('updateDa', { neu: updateDa() }) : t('updateAktuell'));
    zeichne();
  }
  function zeigeUpdateBalken() {
    const n = updateDa(), zeigen = !!n && Date.now() >= (updateLies().spaeter || 0);
    $('updatebalken').hidden = !zeigen;
    if (!zeigen) return;
    $('updateLaden').textContent = t('updateLaden', { neu: n });
    $('updateSpaeter').textContent = t('updateSpaeter');
  }
  function updateKarte() {
    if (!APK) return '';
    const n = updateDa();
    return `<div class="karte"><strong>${esc(t('updateTitel'))}</strong>
        <p class="hinweis" id="updateStand">${esc(n ? t('updateDa', { neu: n }) + ' ' + t('updateWie') : t('updateStand', { version: MARKE.huelle }))}</p>
        <div class="knoepfe">${n ? `<button type="button" class="haupt" data-tun="updateLaden">${esc(t('updateHolen'))}</button>` : ''}<button type="button" data-tun="updateSuchen">${esc(t('updateSuchen'))}</button></div></div>`;
  }

  // ---- Hilfe, Quellen und Lizenzen, weitere Apps ----
  // Die Gesten als kleine Bilder: die Zeile ist ein Stück verschoben, dahinter liegt die Farbe, die man beim Wischen sieht.
  function gestenBild(art, richtung, weit, wort) {
    const x = WISCH[art], versatz = (weit ? 68 : 36) * (richtung === 'rechts' ? 1 : -1);
    const pfeil = richtung === 'rechts' ? (weit ? '→→' : '→') : (weit ? '←←' : '←');
    return `<div class="geste"><span class="gestenbild ${richtung}" style="background:${x.farbe}" aria-hidden="true"><b>${x.zeichen}</b><i style="transform:translateX(${versatz}%)">${pfeil}</i></span><span>${esc(wort)}</span></div>`;
  }
  const blattKopf = titel => `<div class="blattkopf"><button type="button" class="rund" data-tun="schliessen" aria-label="${esc(t('schliessen'))}">⌄</button><span>${esc(titel)}</span></div>`;
  const abschnitt = (titel, inhalt) => `<h2>${esc(t(titel))}</h2><div class="karte">${inhalt}</div>`;
  const absatz = schluessel => `<p>${esc(t(schluessel))}</p>`;
  function zeigeInfoBlatt(titel, html) {
    blattArt = 'info'; blatt.classList.add('voll');
    fuelleBlatt(blattKopf(t(titel)) + `<div class="infotext">${html}</div>`);
    oeffneBlatt();
    blatt.scrollTop = 0;
  }
  function zeigeHilfe() {
    zeigeInfoBlatt('hilfe',
      abschnitt('hilfeStartT', absatz('hilfeStart'))
      + abschnitt('hilfeFolgeT', absatz('hilfeFolge'))
      + abschnitt('hilfeWischenT', absatz('hilfeWischen')
        + gestenBild('playlist', 'rechts', false, t('hilfeRechts')) + gestenBild('playlistWahl', 'rechts', true, t('hilfeRechtsWeit'))
        + gestenBild('archiv', 'links', false, t('hilfeLinks')) + gestenBild('loeschen', 'links', true, t('hilfeLinksWeit'))
        + `<p class="zwischen">${esc(t('hilfeImArchiv'))}</p>`
        + gestenBild('zurueck', 'rechts', false, t('hilfeArchivRechts')) + gestenBild('loeschen', 'links', false, t('hilfeArchivLinks'))
        + `<p class="zwischen">${esc(t('hilfeInListe'))}</p>`
        + gestenBild('raus', 'links', false, t('hilfeListeLinks')))
      + abschnitt('hilfeSchiebenT', absatz('hilfeSchieben'))
      + abschnitt('hilfeSmartT', absatz('hilfeSmart'))
      + abschnitt('hilfeAbosT', absatz('hilfeAbos'))
      + abschnitt('hilfePlayerT', absatz('hilfePlayer'))
      + abschnitt('hilfeUnterwegsT', absatz('hilfeUnterwegs'))
      + abschnitt('hilfeDatenT', absatz('hilfeDaten') + (window.Capacitor ? '' : absatz(abgleichSchuetzt() ? 'webWegAbgleich' : 'webWeg'))));
  }
  const fremd = (adresse, wort) => `<a href="${adresse}" target="_blank" rel="noopener noreferrer">${esc(wort)}</a>`;
  function zeigeQuellen() {
    const quelle = (adresse, name, text) => `<p><strong>${fremd(adresse, name)}</strong><br>${esc(t(text))}</p>`;
    zeigeInfoBlatt('quellen',
      abschnitt('quellenInhalteT', absatz('quellenInhalte'))
      + abschnitt('quellenDiensteT',
        quelle('https://www.apple.com/apple-podcasts/', 'Apple Podcasts', 'quellenApple')
        + quelle('https://fyyd.de/', 'fyyd.de', 'quellenFyyd')
        + quelle('https://developers.google.com/cast', 'Google Cast', 'quellenCast')
        + quelle('https://workers.cloudflare.com/', 'Cloudflare Workers', 'quellenCloudflare')
        + quelle('https://pages.github.com/', 'GitHub Pages', 'quellenPages')
        + (APK ? quelle('https://github.com/dieterstolpmann/cavecast/releases', 'GitHub Releases', 'quellenUpdate') : ''))
      + abschnitt('quellenSymboleT', `<p>${esc(t('quellenSymbole'))} ${fremd('https://lucide.dev/', 'Lucide')} (ISC), ${fremd('https://feathericons.com/', 'Feather')} (MIT). ${fremd('THIRD-PARTY-NOTICES.txt', t('quellenTexte'))}</p>`)
      + abschnitt('quellenCodeT', `<p>${esc(t('quellenCode'))} ${fremd('https://github.com/dieterstolpmann/cavecast', 'github.com/dieterstolpmann/cavecast')}</p>`)
      + abschnitt('quellenDatenschutzT', absatz('quellenDatenschutz')));
  }
  // Die Liste der anderen Apps steht in der gemeinsamen Grunddatei js/geruest.js.
  const weitereApps = () => window.Geruest.weitere(D.einstellungen.sprache).map(x => `<div class="zeile weitereapp">
      ${x.id === 'alle' ? `<span class="bild">${symbol('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}</span>` : `<img class="bild" src="img/apps/${x.id}.png" alt="" loading="lazy">`}
      <div class="haupttext"><span class="titel">${esc(x.name)}</span><span class="unter">${esc(x.text)}</span>
      <div class="chips">${x.links.map(([wort, adresse]) => `<a class="knopf" href="${adresse}" target="_blank" rel="noopener">${esc(wort)}</a>`).join('')}</div></div></div>`).join('');
  const menueKnopf = (tun, pfad, wort) => `<button type="button" class="menuezeile" data-tun="${tun}">${symbol(pfad)}<span>${esc(t(wort))}</span></button>`;

  // ---- Zurück-Geste: eine Seite zurück statt die App zu beenden ----
  // Jede Seite, Unterseite und jedes Fenster ist ein Schritt im Browser-Verlauf.
  const seitenKey = () => [seite, offen, bauen, einstOffen].join('|');
  const navStand = () => ({ sk: seitenKey(), seite, offen, bauen, einstOffen });
  let rueckweg = false;
  function verlauf() {
    if (!rueckweg && history.state?.sk !== seitenKey()) history.pushState(navStand(), '');
  }
  function oeffneDialog(d) {
    if (d.open) return;
    d.showModal();
    history.pushState(Object.assign(navStand(), { blatt: true }), '');
  }
  window.oeffneDialog = oeffneDialog;
  const oeffneBlatt = () => oeffneDialog(blatt);
  addEventListener('popstate', e => {
    // Offenes Fenster zuerst schließen, die Seite dahinter bleibt.
    let zu = false;
    for (const d of [blatt, $('assistent')]) if (d.open) { d.close(); zu = true; }
    const st = e.state;
    if (zu || !st || st.blatt || st.sk === seitenKey()) return;
    rueckweg = true;
    ({ seite, offen, bauen, einstOffen } = st);
    zeichne();
    rueckweg = false;
    scrollTo(0, 0);
  });
  for (const d of [blatt, $('assistent')]) d.addEventListener('close', () => { if (history.state?.blatt) history.back(); });

  function zeichne() {
    if (zieh) return;   // während des Schiebens nichts unter dem Finger austauschen; danach wird neu gezeichnet
    verlauf();
    if (blatt.open && blattArt === 'folge') aktualisiereFolge();
    document.documentElement.lang = D.einstellungen.sprache;
    $('testbalken').hidden = !store.test;
    $('testbalken').textContent = t('test');
    $('nav').innerHTML = LEISTE.map(([s, wort, bild]) => `<button type="button" data-seite="${s}"${s === seite ? ' aria-current="page"' : ''}>${bild}<span>${esc(t(wort))}</span></button>`).join('');
    zeigeAbgleichBalken();
    zeigeUpdateBalken();
    zeichneLeiste();
    $('castknopf').classList.toggle('an', cast_.aktiv());
    $('castknopf').setAttribute('aria-label', t('castTitel'));
    $('hoch').setAttribute('aria-label', t('nachOben'));
    // Name und Version wie auf dem Startbild. Im Menü schaltet siebenmal Antippen den Testmodus ein.
    $('appfuss').textContent = `${t('splashFuss')} · v${MARKE.version} · ${MARKE.art}`;
    if (seite === 'einstellungen') $('appfuss').dataset.tun = 'version'; else delete $('appfuss').dataset.tun;
    // Nicht neu zeichnen, während jemand tippt oder wählt.
    const fokus = document.activeElement;
    if (fokus && inhalt.contains(fokus) && (fokus.type === 'url' && fokus.value || fokus.tagName === 'SELECT' || fokus.dataset.wahl === 'plName' || fokus.closest?.('.regelform') || fokus.name === 'plNeu' && fokus.value || fokus.id === 'aboFilter' && seite === 'abos' && !offen)) return;
    // Auf der Suchseite nur die Treffer erneuern, damit Eingabe und Tastatur stehen bleiben.
    if (seite === 'suche' && $('treffer')?.dataset.sprache === D.einstellungen.sprache) { $('treffer').innerHTML = trefferHtml(); $('sprachchips').innerHTML = sprachChips(); return; }
    inhalt.innerHTML = seite === 'suche' ? seiteSuche() : seite === 'heute' ? seiteHeute() : seite === 'abos' ? seiteAbos() : seite === 'listen' ? seiteListenTab() : seiteEinstellungen();
    filtereAbos();
  }

  // ---- Leiste und Player-Blatt ----
  const laeuft = () => cast_.aktiv() ? cast_.laeuft() : !player.ton.paused;

  // Schlaf-Timer: Restzeit als m:ss, in der Leiste gerundet auf volle Minuten.
  const restText = ms => uhr(Math.ceil(ms / 1000));
  function schlafText() {
    const s = player.schlafStand();
    if (!s) return '';
    return (s.art === 'folge' ? t('schlafFolgeAktiv') : t('schlafRest', { zeit: restText(s.rest) })) + (cast_.aktiv() ? ' ' + t('schlafCast') : '');
  }
  function leisteSubText(f) {
    const s = player.schlafStand();
    return f.podcast + (player.reihe().length > 1 ? ` · ${player.nr() + 1}/${player.reihe().length}` : '') + (cast_.aktiv() ? ` · ${t('castAuf', { name: cast_.geraet() })}` : '')
      + (s ? ` · 🌙 ${s.art === 'folge' ? t('schlafFolgeKurz') : t('minuten', { n: Math.max(1, Math.ceil(s.rest / 60000)) })}` : '');
  }
  function schlafAnzeige() {
    if ($('schlafRest')) $('schlafRest').textContent = schlafText();
    const f = player.aktuell();
    if (f && !$('leiste').hidden) $('leisteSub').textContent = leisteSubText(f);
  }
  setInterval(() => { if (player.schlafStand()) schlafAnzeige(); }, 1000);

  function zeichneLeiste() {
    const f = player.aktuell();
    $('leiste').hidden = !f;
    if (!f) return;
    $('leisteTitel').textContent = f.titel;
    $('leisteSub').textContent = leisteSubText(f);
    $('leisteSpiel').textContent = laeuft() ? '⏸' : '▶';
    if (blatt.open && blattArt === 'player') aktualisierePlayer();
  }

  // Das Video-Element muss im Fenster liegen, damit man es sieht. Vor jedem Neuaufbau kommt es heraus, sonst ginge es dabei verloren.
  // Das Umhängen in einem Zug hält die Wiedergabe nicht an.
  function fuelleBlatt(html) {
    player.bild.hidden = true;
    document.body.append(player.bild);
    blatt.innerHTML = html;
  }
  function zeigeWennBild() {
    if (player.mitBild()) { zeigePlayer(); oeffneBlatt(); }
  }
  // Ein Tipp auf „Video“ oder „Audio“. Ist die Folge schon dran, bleibt die Reihe (z. B. die Morgenroutine) erhalten:
  // derselbe Knopf hält an und setzt fort, der andere wechselt an derselben Stelle zwischen Bild und Ton.
  function spieleVideofolge(f, bild) {
    if (!dran(f)) player.spiele([f], 0, bild);
    else if (cast_.aktiv() || player.mitBild() === bild) {
      const lief = laeuft();
      player.umschalten();
      if (lief) return;
    } else player.schalte(bild);
    zeigeWennBild();
  }

  // Große Wiedergabeseite. Sie wird nur einmal pro Folge ganz aufgebaut; danach ändern sich nur Knöpfe und Listen,
  // damit lange Shownotes beim Pausieren nicht nach oben springen.
  function zeigePlayer() {
    const f = player.aktuell();
    if (!f) return;
    blattArt = 'player';
    blatt.classList.add('voll');
    blatt.dataset.key = f.key;
    const sichtbar = player.mitBild();
    blatt.dataset.art = sichtbar ? 'bild' : 'ton';
    const z = store.folge(f.key), ab = abo(f.feed), eigen = ab?.tempo !== undefined;
    const tempi = [0.8, 1, 1.2, 1.4, 1.6, 2], ist = player.tempoFuer(f);
    if (!tempi.includes(ist)) tempi.push(ist);
    fuelleBlatt(`<div class="blattkopf"><button type="button" class="rund" data-tun="schliessen" aria-label="${esc(t('schliessen'))}">⌄</button><span>${esc(t('laeuftJetzt'))}</span></div>
      ${sichtbar ? '<div id="bildplatz"></div>' : bildHtml(f.bild, f.podcast, 'bild gross')}
      <h3>${esc(f.titel)}</h3><p class="hinweis">${podLink(f.feed, f.podcast)}</p>
      <input id="schieber" type="range" min="0" max="1000" value="0" aria-label="Position"><div class="zeiten"><span id="jetztZeit"></span><span id="ganzZeit"></span></div>
      <div class="steuer"><button type="button" class="rund" data-tun="vor1" aria-label="${esc(t('vorigeFolge'))}">⏮</button><button type="button" class="rund" data-tun="springZ" aria-label="${esc(t('sekundenZurueck', { n: D.einstellungen.sprungZ }))}">−${D.einstellungen.sprungZ}</button>
        <button type="button" id="spielKnopf" class="rund haupt" data-tun="um">${laeuft() ? '⏸' : '▶'}</button>
        <button type="button" class="rund" data-tun="springV" aria-label="${esc(t('sekundenVor', { n: D.einstellungen.sprungV }))}">+${D.einstellungen.sprungV}</button><button type="button" class="rund" data-tun="nach1" aria-label="${esc(t('naechsteFolge'))}">⏭</button></div>
      <div class="karte lautzeile" id="lautZeile" hidden><p class="hinweis">${esc(t('lautTitel'))}: <span id="lautWert"></span></p>
        <div><button type="button" class="rund" data-tun="leiser" aria-label="${esc(t('lautLeiser'))}">−</button><input id="lautRegler" type="range" min="0" max="100" value="0" aria-label="${esc(t('lautTitel'))}"><button type="button" class="rund" data-tun="lauter" aria-label="${esc(t('lautLauter'))}">+</button></div></div>
      <div class="werkzeuge" data-feed="${esc(f.feed)}" data-key="${esc(f.key)}">
        <button type="button" id="favKnopf" data-tun="fav" class="${z.fav ? 'da' : ''}" aria-pressed="${!!z.fav}">${z.fav ? '★' : '☆'} ${esc(t('favorit'))}</button>
        <button type="button" data-tun="lzSetzen">🔖 ${esc(t('lzSetzen'))}</button>
        ${plKnopf()}
        ${istVideo(f) && !cast_.aktiv() ? `<button type="button" data-tun="bildUm">${sichtbar ? '🎧 ' + esc(t('umTon')) : '🎬 ' + esc(t('umBild'))}</button>` : ''}
      </div>
      <div class="karte tempozeile" data-feed="${esc(f.feed)}">
        <label>${esc(t('tempo'))}<select data-wahl="tempoPlayer">${tempi.sort((x, y) => x - y).map(w => `<option value="${w}"${w === ist ? ' selected' : ''}>${w}×</option>`).join('')}</select></label>
        <label>${esc(t('tempoNur'))}<input type="checkbox" data-wahl="tempoNur"${eigen ? ' checked' : ''}${ab ? '' : ' disabled'}></label>
      </div>
      <div class="karte schlafzeile"><label>${esc(t('schlaf'))}<select id="schlafWahl" data-wahl="schlaf">${['aus', '15', '30', '45', '60', 'folge'].map(w => `<option value="${w}"${w === schlafWert() ? ' selected' : ''}>${esc(t('schlaf_' + w))}</option>`).join('')}</select></label>
        <p class="hinweis" id="schlafRest">${esc(schlafText())}</p></div>
      <div id="lzListe">${lzZeilen(f.key)}</div>
      <h2>${esc(t('notizenTitel'))}</h2>
      <div class="notizen" data-feed="${esc(f.feed)}" data-key="${esc(f.key)}">${notizenHtml(f)}</div>`);
    if (sichtbar) {
      player.bild.poster = f.bild || '';
      player.bild.hidden = false;
      $('bildplatz').append(player.bild);
    }
    zeichneZeit();
    zeichneLaut();
    zeigeNotizen(f);
  }

  const schlafWert = () => { const s = player.schlafStand(); return !s ? 'aus' : s.art === 'folge' ? 'folge' : String(s.min); };

  function aktualisierePlayer() {
    const f = player.aktuell();
    if (!f) return;
    if (blatt.dataset.key !== f.key || blatt.dataset.art !== (player.mitBild() ? 'bild' : 'ton') || !$('spielKnopf')) return zeigePlayer();
    const z = store.folge(f.key);
    $('spielKnopf').textContent = laeuft() ? '⏸' : '▶';
    $('favKnopf').textContent = (z.fav ? '★ ' : '☆ ') + t('favorit');
    $('favKnopf').classList.toggle('da', !!z.fav);
    $('favKnopf').setAttribute('aria-pressed', !!z.fav);
    if (!$('lzListe').contains(document.activeElement)) $('lzListe').innerHTML = lzZeilen(f.key);
    if (document.activeElement !== $('schlafWahl')) { const w = schlafWert(); if ([...$('schlafWahl').options].some(o => o.value === w)) $('schlafWahl').value = w; else $('schlafWahl').value = 'aus'; }
    schlafAnzeige();
    zeichneLaut();
  }

  // Lautstärke am Lautsprecher: eigener Regler, weil der von Android beim Casten oft fehlt oder anders aussieht.
  let lautBis = 0, lautGesendet = 0;   // kurz nach dem Ziehen keine Rückmeldung übernehmen, sonst springt der Regler
  function zeigeLautWert(prozent, mitRegler) {
    for (const id of ['lautRegler', 'lautFensterRegler']) if (mitRegler && $(id)) $(id).value = prozent;
    for (const id of ['lautWert', 'lautFensterWert']) if ($(id)) $(id).textContent = `${prozent} %`;
  }
  function zeichneLaut() {
    const v = cast_.aktiv() ? cast_.laut() : null;
    if ($('lautZeile')) $('lautZeile').hidden = v === null;
    if (v === null) return $('lautFenster')?.remove();
    if (Date.now() >= lautBis) zeigeLautWert(Math.round(v * 100), true);
  }

  // Beim Druck auf die Lautstärketasten (nur App): eigener Regler am rechten Rand, denn Android zeigt für den Lautsprecher keinen.
  let lautFensterZeit;
  function lautFensterWeg() {
    clearTimeout(lautFensterZeit);
    lautFensterZeit = setTimeout(() => $('lautFenster')?.remove(), 3000);
  }
  function zeigeLautFenster() {
    if (!cast_.aktiv()) return;
    let fenster = $('lautFenster');
    // Er muss im gerade offenen Fenster liegen, sonst wäre er dahinter und nicht bedienbar.
    const ort = blatt.open ? blatt : $('assistent').open ? $('assistent') : document.body;
    if (fenster && fenster.parentNode !== ort) { fenster.remove(); fenster = null; }
    if (!fenster) {
      fenster = document.createElement('div');
      fenster.id = 'lautFenster';
      fenster.popover = 'manual';
      fenster.innerHTML = `<span id="lautFensterWert"></span><input id="lautFensterRegler" type="range" min="0" max="100" aria-label="${esc(t('lautTitel'))}"><span id="lautFensterName">🔊 ${esc(cast_.geraet())}</span>`;
      ort.append(fenster);
      fenster.showPopover();
    }
    zeigeLautWert(Math.round(cast_.laut() * 100), true);
    lautFensterWeg();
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
    // In der App fragt die Geräteauswahl nicht nach dem Trennen (im Browser macht das Chrome selbst).
    if (cast_.aktiv() && cast_.trenne) {
      blattArt = 'cast'; blatt.classList.remove('voll');
      fuelleBlatt(`<h3>${esc(t('cast_verbunden', { name: cast_.geraet() }))}</h3>
        <div class="knoepfe"><button type="button" data-tun="castEnde">${esc(t('castBeenden'))}</button><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`);
      return oeffneBlatt();
    }
    const grund = await cast_.oeffne();
    if (!grund) {
      if (cast_.aktiv() && !player.aktuell()) melde(t('castVerbunden', { name: cast_.geraet() }));
      return;
    }
    blattArt = 'cast'; blatt.classList.remove('voll');
    fuelleBlatt(`<h3>${esc(t('castHilfeTitel'))}</h3>
      <ol class="hilfe">${['castTipp1', 'castTipp2', 'castTipp3'].map(k => `<li>${esc(t(k))}</li>`).join('')}</ol>
      <p class="hinweis">${esc(t('castMeldung', { grund: t('cast_' + cast_.stand(), { name: '' }) + ' (' + grund + ')' }))}</p>
      <div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`);
    oeffneBlatt();
  }

  // Fenster einer Folge: alles, was man mit ihr tun kann, an einem Ort (Wischen bleibt als Abkürzung).
  let folgeOffen = null;
  function folgeKnoepfe(f) {
    const a = abo(f.feed), z = store.folge(f.key), spielt = player.aktuell()?.key === f.key && laeuft(), bild = spielt && player.mitBild();
    const knopf = (tun, wort, klasse = '', an) => `<button type="button" data-tun="${tun}" class="${klasse}"${an === undefined ? '' : ` aria-pressed="${!!an}"`}>${esc(wort)}</button>`;
    const spielen = istVideo(f)
      ? knopf('spielBild', (bild ? '⏸ ' : '▶ ') + t('video'), 'haupt') + knopf('spiel', (spielt && !bild ? '⏸ ' : '▶ ') + t('audio'), 'haupt')
      : knopf('spiel', spielt ? '⏸ ' + t('anhalten') : '▶ ' + t('abspielen'), 'haupt breit');
    // Abbestellte Podcasts (Favoriten) haben kein Archiv.
    const archiv = !a ? '' : archiviert(a, f) ? knopf('holen', '↩ ' + t('wischZurueck')) : knopf('archiv', '📥 ' + t('insArchiv'));
    return spielen + knopf('fav', (z.fav ? '★ ' : '☆ ') + t('favorit'), z.fav ? 'da' : '', !!z.fav) + archiv
      + knopf('gehoertUm', z.gehoert ? '○ ' + t('alsUngehoert') : '✓ ' + t('alsGehoert')) + plKnopf();
  }
  // Nach jeder Änderung nur die Knöpfe erneuern, damit die Shownotes nicht springen.
  function aktualisiereFolge() {
    const box = $('folgeKnoepfe');
    if (!box) return;
    const a = abo(box.dataset.feed);
    const f = (a && folgenVon(a).find(x => x.key === box.dataset.key)) || folgeZu(box.dataset.key) || folgeOffen;
    if (f) box.innerHTML = folgeKnoepfe(f);
  }
  function zeigeFolge(a, f, liste) {
    blattArt = 'folge'; blatt.classList.remove('voll');
    folgeOffen = f;
    fuelleBlatt(`${bildHtml(f.bild, a.titel, 'bild gross')}<h3>${esc(f.titel)}</h3>
      <p class="hinweis">${[podLink(a.url, a.titel), esc(datum(f.datum)), esc(minuten(f.dauer))].filter(Boolean).join(' · ')}</p>
      <div class="werkzeuge" id="folgeKnoepfe" data-feed="${esc(a.url)}" data-key="${esc(f.key)}"${liste ? ` data-liste="${esc(liste)}"` : ''}>${folgeKnoepfe(f)}</div>
      <div class="notizen" data-feed="${esc(a.url)}" data-key="${esc(f.key)}">${notizenHtml(f)}</div><div class="knoepfe"><button type="button" data-tun="schliessen">${esc(t('schliessen'))}</button></div>`);
    oeffneBlatt();
    zeigeNotizen(f);
  }

  // Die Meldung mit „Rückgängig“ liegt hinter einem offenen Fenster: darum vorher schließen.
  const schliesseFolge = k => { if (k.closest('#folgeKnoepfe')) blatt.close(); };

  // Den Browser bitten, die Daten auch bei knappem Speicher zu behalten. Einmal je Start, erst wenn es Abos gibt.
  let dauerhaft = null, gefragt = false;
  async function behalteDaten() {
    if (gefragt || !D.abos.length || !navigator.storage?.persist) return;
    gefragt = true;
    try { dauerhaft = await navigator.storage.persisted() || await navigator.storage.persist(); } catch { return; }
    if (seite === 'einstellungen') zeichne();
  }
  addEventListener('gesichert', e => { if (e.detail.includes('abos')) behalteDaten(); });

  // ---- Sicherung als Datei ----
  let sicherungWartet = null;
  async function speichereSicherung() {
    const name = `CAVEcast-Sicherung-${new Date().toLocaleDateString('sv-SE')}.json`;
    const inhalt = JSON.stringify(sicherung.erzeuge(), null, 1);
    if (window.apk) {
      // Die Android-App kann nichts „herunterladen“: Android fragt, wohin die Datei soll. Gemeldet wird nur, wenn sie da ist.
      if (!await window.apk.speichere(name, inhalt)) return;
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([inhalt], { type: 'application/json' })); a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    }
    D.einstellungen.letzteSicherung = Date.now();
    store.sichern('einstellungen');
    zeichne();
    melde(t('sicherungGespeichert', { name }));
  }

  async function pruefeSicherung(datei) {
    if (datei.size > 8 * 1024 * 1024) return melde(t('sicherungZuGross'));
    let roh;
    try { roh = JSON.parse(await datei.text()); } catch { return melde(t('sicherungFalsch')); }
    const r = sicherung.pruefe(roh);
    if (r.fehler) return melde(t(r.fehler === 'neuer' ? 'sicherungNeuer' : 'sicherungFalsch'));
    sicherungWartet = r;
    blattArt = 'sicherung'; blatt.classList.remove('voll');
    const von = r.erstellt && !isNaN(Date.parse(r.erstellt)) ? new Date(r.erstellt).toLocaleString(t('_ort'), { dateStyle: 'medium', timeStyle: 'short' }) : '?';
    fuelleBlatt(`<h3>${esc(t('sicherungFrage'))}</h3>
      <p>${esc(t('sicherungInhalt', Object.assign({ datum: von }, r.zahlen)))}${r.zahlen.listen ? ' ' + esc(t('sicherungListen', { n: r.zahlen.listen })) : ''}</p>
      ${r.verworfen ? `<p class="hinweis">${esc(t('sicherungVerworfen', { n: r.verworfen }))}</p>` : ''}
      <p class="hinweis">${esc(t('sicherungWarnung'))}</p>
      <div class="knoepfe"><button type="button" class="haupt" data-tun="sicherungJa">${esc(t('sicherungJa'))}</button><button type="button" data-tun="schliessen">${esc(t('sicherungNein'))}</button></div>`);
    oeffneBlatt();
  }

  function uebernimmSicherung() {
    const r = sicherungWartet;
    sicherungWartet = null;
    if (blatt.open) blatt.close();
    if (!r) return;
    const vorher = sicherung.momentaufnahme();
    sicherung.einspielen(r.daten);
    offen = null; bauen = false; einstOffen = false;
    zeichne();
    aktualisiere(true);
    melde(t('sicherungOk', r.zahlen), t('rueckgaengig'), () => { sicherung.zurueck(vorher); zeichne(); melde(t('sicherungWeg')); }, 'zurueck');
  }

  $('sicherungDatei').addEventListener('change', async e => {
    const datei = e.target.files[0];
    e.target.value = '';
    if (datei) await pruefeSicherung(datei);
  });

  // ---- Bedienung ----
  let tipps = 0, tippUhr;
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-seite]');
    if (nav) { seite = nav.dataset.seite; offen = null; stdFrage = null; bauen = false; einstOffen = false; aboFilter = ''; zeichne(); scrollTo(0, 0); return; }
    const k = e.target.closest('[data-tun]');
    if (!k) return;
    const tun = k.dataset.tun;
    const zeile = k.closest('[data-feed]');
    const a = zeile && abo(zeile.dataset.feed);
    // Auch Favoriten abbestellter Podcasts lassen sich bedienen: dann kommt die Folge aus der gemerkten Kopie.
    const f = zeile?.dataset.key && ((a && folgenVon(a).find(x => x.key === zeile.dataset.key)) || folgeZu(zeile.dataset.key));
    const lzEl = k.closest('[data-lzkey]');

    // In einer Playlist startet ▶ die Liste ab dieser Folge, sie läuft dann von allein weiter.
    const inListe = k.closest('[data-liste^="pl:"]');
    if (inListe && f && (tun === 'spiel' || tun === 'spielBild') && !dran(f)) {
      const liste = folgenDer(inListe.dataset.liste);
      player.spiele(liste, Math.max(0, liste.findIndex(x => x.key === f.key)), istVideo(f) ? tun === 'spielBild' : undefined);
      zeigeWennBild();
      return;
    }

    if (tun === 'fav' && f) setzeFav(f);
    else if (tun === 'alle') spieleAlle(k.dataset.was);
    else if (tun === 'neuDatum') { delete D.einstellungen.neuReihe; store.sichern('einstellungen'); zeichne(); }
    else if (tun === 'zeigeListen') { seite = 'listen'; offen = null; stdFrage = null; zeichne(); scrollTo(0, 0); }
    else if (tun === 'oeffneListe') { seite = 'listen'; offen = 'pl:' + k.dataset.id; stdFrage = null; zeichne(); scrollTo(0, 0); }
    else if (tun === 'zeit' && f) {
      blatt.querySelector('.zeitmarke.gewaehlt')?.classList.remove('gewaehlt');
      k.classList.add('gewaehlt');
      springeZuZeit(f, Number(k.dataset.s));
    }
    else if (tun === 'plWahl' && f) waehlePlaylist(f);
    else if (tun === 'listeRaus' && f && inListe) {
      const id = inListe.dataset.liste.slice(3), weg = playlisten.raus(id, [f.key]);
      zeichne();
      melde(t('ausListe'), t('rueckgaengig'), () => { playlisten.wiederRein(id, weg); zeichne(); }, 'loeschen');
    }
    else if (tun === 'inListe') inGewaehlte(k.dataset.id);
    else if (tun === 'smartNeu') {
      const v = k.dataset.v, vor = SMART.find(x => x[0] === v);
      const regel = vor ? Object.assign({ vorlage: v }, vor[2]) : { vorlage: 'eigen', quelle: 'alle', ungehoert: true, sortierung: 'neu', max: 20 };
      const p = playlisten.neu(t(vor ? vor[1] : 'smartEigen'), regel);
      seite = 'listen'; offen = 'pl:' + p.id; stdFrage = null; regelAuf = !vor; zeichne(); scrollTo(0, 0);
    }
    else if (tun === 'plStandardFrage') { stdFrage = k.dataset.id; optOffen = true; zeichne(); }
    else if (tun === 'plStandardNein') { stdFrage = null; zeichne(); }
    else if (tun === 'plStandard') {
      // Nur nach der Rückfrage (plStandardFrage); ein verirrter Aufruf ohne Frage ändert nichts.
      if (stdFrage !== k.dataset.id) return;
      playlisten.setzeStandard(k.dataset.id); stdFrage = null; zeichne();
      melde(t('standardGesetzt', { name: playlisten.standard()?.name || '' }));
    }
    else if (tun === 'plGehoerte') {
      const id = k.dataset.id, weg = playlisten.raus(id, playlisten.finde(id).eintraege.map(x => x.key).filter(key => store.folge(key).gehoert));
      zeichne();
      melde(t('ausListe'), t('rueckgaengig'), () => { playlisten.wiederRein(id, weg); zeichne(); }, 'loeschen');
    }
    else if (tun === 'plLoeschen') {
      const weg = playlisten.loesche(k.dataset.id);
      seite = 'listen'; offen = null; zeichne(); scrollTo(0, 0);
      if (weg) melde(t('listeGeloescht', { name: weg.p.name }), t('rueckgaengig'), () => { playlisten.wiederher(weg); zeichne(); }, 'loeschen');
    }
    else if (tun === 'lzSetzen' && f) setzeLesezeichen(f);
    else if (tun === 'lzWeg' && lzEl) loescheLesezeichen(lzEl.dataset.lzkey, Number(lzEl.dataset.lzid));
    else if (tun === 'lzSpring' && lzEl) {
      const key = lzEl.dataset.lzkey, pos = store.folge(key).lz.find(x => x.id === Number(lzEl.dataset.lzid))?.pos ?? 0, ziel = folgeZu(key);
      if (player.aktuell()?.key === key) player.springeZu(pos);
      else if (ziel) { store.setzeFolge(key, { pos }); player.spiele([ziel]); zeigeWennBild(); }
    }
    else if (tun === 'routineUm') { routineAuf = !routineAuf; zeichne(); }
    else if (tun === 'weiterhoeren') { const w = weiterFolge(); if (w) { if (player.aktuell()?.key === w.key) player.umschalten(); else { player.spiele([w]); zeigeWennBild(); } } }
    else if (tun === 'sicherungSpeichern') speichereSicherung();
    else if (tun === 'sicherungEin') $('sicherungDatei').click();
    else if (tun === 'sicherungJa') uebernimmSicherung();
    else if (tun === 'aboAnsicht') { D.einstellungen.abosAnsicht = k.dataset.v; store.sichern('einstellungen'); zeichne(); }
    else if (tun === 'schnellVorgabe' && a) { setzeVorgabe(a, k.dataset.v); zeichne(); }
    else if (tun === 'schnellEigen' && a) { offen = a.url; archivAuf = false; einstOffen = true; zeichne(); scrollTo(0, 0); }
    else if (tun === 'schnellRoutine' && a) { D.routine = D.routine.filter(u => u !== a.url); if (!k.classList.contains('da')) D.routine.push(a.url); store.sichern('routine'); zeichne(); }
    else if (tun === 'schnellAuto' && a) { setzeAuto(a, !a.auto); zeichne(); }
    else if (tun === 'schnellTon' && a) { setzeNurTon(a, !nurTon(a)); zeichne(); }
    else if (tun === 'zeigeFav') { offen = '*fav'; zeichne(); scrollTo(0, 0); }
    else if (tun === 'zeigeLz') { offen = '*lz'; zeichne(); scrollTo(0, 0); }
    else if (tun === 'spiel' && f) { if (istVideo(f)) spieleVideofolge(f, false); else spieleZeile(f); }
    else if (tun === 'spielBild' && f) spieleVideofolge(f, true);
    else if (tun === 'bildUm') player.schalte(!player.mitBild());
    else if (tun === 'info' && f) zeigeFolge(a || aboOderKopie(f), f, inListe?.dataset.liste);
    else if (tun === 'zumPodcast') zumPodcast(k.dataset.ziel);
    else if (tun === 'aeltere' && a) ladeAeltere(a);
    else if (tun === 'archiv' && f) { schliesseFolge(k); setzeArchiv(f, true); }
    else if (tun === 'gehoertUm' && f) { schliesseFolge(k); setzeGehoert(f); }
    else if (tun === 'ausArchiv' && f) loescheAusArchiv(f);
    else if (tun === 'archivUm') { archivAuf = !archivAuf; zeichne(); }
    else if (tun === 'rueckgaengig') { const r = rueckgaengig; rueckgaengig = null; $('meldung').hidden = true; r?.(); }
    else if (tun === 'laden' && f) ladeFolge(a, f);
    else if (tun === 'entfernen' && f) downloads.loesche(f.key);
    else if (tun === 'cloudflare') assistent.zeige(() => zeichne());
    else if (tun === 'trennen') { abgleich.ausschalten(); delete D.einstellungen.vermittler; store.sichern('einstellungen'); zeichne(); }
    else if (tun === 'syncEin') assistent.schalteEin(() => zeichne());
    else if (tun === 'zumAbgleich') { seite = 'einstellungen'; offen = null; bauen = false; einstOffen = false; zeichne(); $('syncKarte')?.scrollIntoView({ block: 'center' }); if (!D.einstellungen.vermittler) assistent.einrichten(() => zeichne()); }
    else if (tun === 'erinnerungAus') { store.lokalSichern('ohneErinnerung', true); zeichne(); }
    else if (tun === 'syncAus') { abgleich.ausschalten(); zeichne(); melde(t('syncAusMeldung')); }
    else if (tun === 'syncJetzt') abgleich.abgleiche().then(ok => { zeichne(); melde(ok ? t('syncOk') : t('syncFehler_' + abgleich.stand().fehler)); });
    else if (tun === 'syncLink') navigator.clipboard.writeText(abgleich.link()).then(() => melde(t('syncLinkOk')), () => melde(t('cfKopierFehler')));
    else if (tun === 'syncAnleitung') assistent.erweitern(abgleich.stand().fehler, () => zeichne());
    else if (tun === 'einladung') navigator.clipboard.writeText(assistent.einladungslink()).then(() => melde(t('cfEinladungOk')), () => melde(t('cfKopierFehler')));
    else if (tun === 'allesweg') downloads.alleLoeschen();
    else if (tun === 'holen' && f) { schliesseFolge(k); setzeArchiv(f, false); }
    else if (tun === 'routine') starteRoutine();
    else if (tun === 'einst') { einstOffen = true; zeichne(); scrollTo(0, 0); }
    else if (tun === 'zuEinst') { einstOffen = false; zeichne(); scrollTo(0, 0); }
    else if (tun === 'sortUm') { a.sort = a.sort === 'alt' ? undefined : 'alt'; delete a.reihe; store.sichern('abos'); zeichne(); }
    else if (tun === 'oeffne') { offen = a.url; archivAuf = false; einstOffen = false; zeichne(); scrollTo(0, 0); }
    else if (tun === 'zu') { offen = null; bauen = false; einstOffen = false; zeichne(); scrollTo(0, 0); }
    else if (tun === 'routineBauen') { seite = 'heute'; offen = null; bauen = true; zeichne(); scrollTo(0, 0); }
    else if (tun === 'rein' && a) { D.routine.push(a.url); store.sichern('routine'); zeichne(); }
    else if (tun === 'raus' && a) { D.routine = D.routine.filter(u => u !== a.url); store.sichern('routine'); zeichne(); }
    else if (tun === 'hoch' || tun === 'runter') {
      const i = D.routine.indexOf(a.url), j = i + (tun === 'hoch' ? -1 : 1);
      if (j >= 0 && j < D.routine.length) { [D.routine[i], D.routine[j]] = [D.routine[j], D.routine[i]]; store.sichern('routine'); }
      zeichne();
    } else if (tun === 'weg') {
      // Sofort abbestellen, aber ein paar Sekunden zurücknehmbar. Hörstände und Favoriten bleiben in D.folgen ohnehin erhalten.
      const platzAbo = D.abos.indexOf(a), platzR = D.routine.indexOf(a.url), alterCache = store.cache[a.url];
      D.abos.splice(platzAbo, 1);
      D.routine = D.routine.filter(u => u !== a.url);
      delete store.cache[a.url];
      store.sichern('abos', 'routine', 'cache');
      offen = null; einstOffen = false; zeichne();
      melde(t('abbestelltMeldung', { name: a.titel }), t('rueckgaengig'), () => {
        D.abos.splice(Math.min(platzAbo, D.abos.length), 0, a);
        if (platzR >= 0) D.routine.splice(Math.min(platzR, D.routine.length), 0, a.url);
        if (alterCache) store.cache[a.url] = alterCache;
        store.sichern('abos', 'routine', 'cache'); zeichne();
      }, 'loeschen');
    } else if (tun === 'startliste') viele(window.STARTLISTE);
    else if (tun === 'zurSuche') { seite = 'suche'; offen = null; bauen = false; zeichne(); inhalt.querySelector('input[type=search]')?.focus(); }
    else if (tun === 'suchSprache') {
      const w = k.dataset.s, liste = suchSprachen();
      D.einstellungen.suchsprachen = w === '*' ? [] : liste.includes(w) ? liste.filter(x => x !== w) : liste.concat(w);
      store.sichern('einstellungen');
      zeichne();
      if (fund.begriff) sucheNach(fund.begriff);
    }
    else if (tun === 'abonnieren') ausSuche(fund.treffer[k.dataset.treffer]);
    else if (tun === 'aehnlichPassend') sucheAehnliche(D.abos.map(x => ({ feed: x.url, titel: x.titel })), 'passend', '');
    else if (tun === 'aehnlichZu') { const tr = fund.treffer[k.dataset.treffer]; if (tr) { scrollTo(0, 0); sucheAehnliche([{ feed: tr.feed, titel: tr.titel }], 'zu', tr.titel); } }
    else if (tun === 'trefferRoutine') {
      const url = fund.treffer[k.dataset.treffer].feed;
      D.routine = D.routine.includes(url) ? D.routine.filter(u => u !== url) : D.routine.concat(url);
      store.sichern('routine');
      zeichne();
    }
    else if (tun === 'opml') $('opml').click();
    else if (tun === 'um') player.umschalten();
    else if (tun === 'leiser' || tun === 'lauter') { lautBis = 0; cast_.setzeLaut(cast_.laut() + (tun === 'lauter' ? 0.05 : -0.05)); }
    else if (tun === 'apkLinkHolen') {
      const link = /#(geraet|einladung)=[A-Za-z0-9+/=]+/.exec($('apkLink').value);
      if (link) location.hash = link[0]; else melde(t('apkLinkFalsch'));
    }
    else if (tun === 'castEnde') { cast_.trenne(); blatt.close(); }
    else if (tun === 'springZ') player.springe(-D.einstellungen.sprungZ);
    else if (tun === 'springV') player.springe(D.einstellungen.sprungV);
    else if (tun === 'vor1') player.zurueck();
    else if (tun === 'nach1') player.weiter();
    else if (tun === 'schliessen') blatt.close();
    else if (tun === 'hilfe') zeigeHilfe();
    else if (tun === 'quellen') zeigeQuellen();
    else if (tun === 'updateLaden') window.open(APK_LINK, '_blank');
    else if (tun === 'updateSpaeter') { updateMerke({ spaeter: Date.now() + 3 * EIN_TAG }); zeichne(); }
    else if (tun === 'updateSuchen') sucheUpdate(true);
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
  // In der Liste: links = ins Archiv, ganz weit links = löschen, rechts = auf die Standard-Playlist.
  // Im Archiv:    rechts = zurück zu „Neu“, links = aus dem Archiv löschen.
  // Hinter der Zeile erscheint dabei eine farbige Fläche mit Symbol und Wort, damit klar ist, was gleich passiert.
  // Weit genug und eher waagerecht als senkrecht; nicht am Bildschirmrand starten (dort sitzt die Zurück-Geste des Handys).
  const RAND = 28, WEIT = 90, WEIT2 = 220;   // WEIT: erste Stufe, WEIT2: zweite Stufe (nur links in der Liste: Löschen)
  const WISCH = {
    archiv:   { farbe: '#9A5B00', zeichen: '📥', wort: 'wischArchiv' },
    playlist: { farbe: '#17607F', zeichen: '➕', wort: 'wischPlaylist' },
    zurueck:  { farbe: '#1E7B46', zeichen: '↩', wort: 'wischZurueck' },
    loeschen: { farbe: '#A8281F', zeichen: '🗑', wort: 'wischLoeschen' },
    playlistWahl: { farbe: '#53348F', zeichen: '☰', wort: 'wischPlaylistWahl' },
    raus:     { farbe: '#A8281F', zeichen: '✕', wort: 'wischRaus' },
  };
  const wischArt = (w, dx) => w.liste ? 'raus' : w.weg ? (dx > 0 ? 'zurueck' : 'loeschen') : dx > 0 ? (dx >= WEIT2 ? 'playlistWahl' : 'playlist') : Math.abs(dx) >= WEIT2 ? 'loeschen' : 'archiv';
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
    const lid = z.closest('[data-liste^="pl:"]')?.dataset.liste.slice(3), liste = lid && !playlisten.smart(lid) ? lid : undefined;
    const a = abo(z.dataset.feed), f = liste ? folgeZu(z.dataset.key) : a && folgenVon(a).find(x => x.key === z.dataset.key);
    if (!f) return;
    wisch = { z, a, f, liste, weg: !liste && archiviert(a, f), x: e.clientX, y: e.clientY, dx: 0, aktiv: false, id: e.pointerId };
  });
  document.addEventListener('pointermove', e => {
    if (!wisch || e.pointerId !== wisch.id) return;
    const dx = e.clientX - wisch.x, dy = e.clientY - wisch.y;
    if (!wisch.aktiv && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) wisch.aktiv = true;
    if (!wisch.aktiv) return;
    wisch.dx = wisch.liste ? Math.min(0, dx) : dx;   // in einer Playlist nur nach links (entfernen)
    wisch.z.style.transition = 'none';
    wisch.z.style.transform = `translateX(${wisch.dx}px)`;
    if (wisch.dx) zeigeWischflaeche(wisch, wischArt(wisch, wisch.dx), Math.abs(wisch.dx) >= WEIT);
  });
  const wischEnde = e => {
    if (!wisch || e.pointerId !== wisch.id) return;
    const w = wisch; wisch = null;
    if (!w.aktiv) return;
    wischte = true; setTimeout(() => { wischte = false; }, 400);   // der folgende Klick gehört nicht zum Knopf darunter
    const { z, dx, a, f } = w;
    const art = wischArt(w, dx), tun = e.type === 'pointerup' && Math.abs(dx) >= WEIT;
    z.style.transition = 'transform .15s';
    if (tun && art === 'raus') {
      z.style.transform = 'translateX(-100%)';
      setTimeout(() => {
        const weg = playlisten.raus(w.liste, [f.key]);
        zeichne();
        melde(t('ausListe'), t('rueckgaengig'), () => { playlisten.wiederRein(w.liste, weg); zeichne(); }, 'loeschen');
      }, 150);
    } else if (tun && !art.startsWith('playlist')) {
      // Zeile fährt aus dem Bild, die farbige Fläche bleibt kurz stehen und verschwindet mit der Aktion.
      z.style.transform = `translateX(${dx > 0 ? '100%' : '-100%'})`;
      setTimeout(() => { w.flaeche?.remove(); if (art === 'archiv') setzeArchiv(f, true); else if (art === 'zurueck') setzeArchiv(f, false); else loescheAusArchiv(f); }, 150);
    } else {
      z.style.transform = '';
      setTimeout(() => w.flaeche?.remove(), 160);
      if (tun) { if (art === 'playlistWahl') waehlePlaylist(f); else aufStandard(f); }
    }
  };
  document.addEventListener('pointerup', wischEnde);
  document.addEventListener('pointercancel', wischEnde);
  document.addEventListener('click', e => { if (wischte) { e.stopPropagation(); e.preventDefault(); } }, true);

  // ---- Reihenfolge per Halten und Schieben ----
  // Podcast (Zeile oder Kachel) oder Folge (unter „Neu“ und in Playlisten) rund eine halbe Sekunde halten, dann an den
  // neuen Platz schieben und loslassen. Wer vorher den Finger bewegt, scrollt oder wischt ganz normal.
  function verschiebeFolge(liste, keys, von, nach) {
    keys.splice(nach, 0, keys.splice(von, 1)[0]);
    if (liste === 'heute') { D.einstellungen.neuReihe = keys; store.sichern('einstellungen'); }
    else if (liste === 'pod') { const a = abo(offen); if (a) { a.reihe = keys; store.sichern('abos'); } }
    else playlisten.ordne(liste.slice(3), keys);
  }
  const HALTEN = 600, RUHE = 10;
  function verschiebeAbo(von, nach) {
    if (von < 0 || nach < 0 || nach >= D.abos.length || von === nach) return;
    D.abos.splice(nach, 0, D.abos.splice(von, 1)[0]);
    store.sichern('abos');
    zeichne();
  }
  let zieh = null, halt = null;
  function haltAus() {
    if (!halt) return;
    clearTimeout(halt.timer); halt.item.classList.remove('haelt'); halt = null;
  }
  function starteZiehen() {
    const { item, id, px, py } = halt;
    haltAus();
    // Ab jetzt wird geschoben, nicht mehr gewischt.
    if (wisch) { wisch.flaeche?.remove(); wisch.z.style.transform = ''; wisch = null; }
    const items = [...item.parentElement.children].filter(r => r.hasAttribute('data-ziehbar'));
    const rects = items.map(r => { const b = r.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; });
    zieh = { item, items, rects, von: items.indexOf(item), nach: items.indexOf(item), id, px, py, clientX: px - scrollX, clientY: py - scrollY, dx: 0, dy: 0,
      liste: rects.every(r => Math.abs(r.x - rects[0].x) < 2) };
    item.classList.add('zieht');
    items.forEach(r => { if (r !== item) r.style.transition = 'transform .15s'; });
    try { item.setPointerCapture(id); } catch {}
    navigator.vibrate?.(25);
    // Am oberen und unteren Rand bei gehaltenem Finger selbst weiterscrollen.
    zieh.timer = setInterval(() => {
      const y = zieh.clientY, schritt = y < 90 ? -14 : y > innerHeight - 160 ? 14 : 0;
      if (!schritt) return;
      scrollBy(0, schritt);   // der Finger steht still, die Seite wandert: Abstand zum Start neu rechnen
      ziehStand();
    }, 30);
    ziehStand();
  }
  function ziehStand() {
    const z = zieh, r = z.rects, von = z.von;
    z.dx = z.clientX + scrollX - z.px; z.dy = z.clientY + scrollY - z.py;
    const mx = r[von].x + r[von].w / 2 + z.dx, my = r[von].y + r[von].h / 2 + z.dy;
    let nach = von, best = Infinity;
    r.forEach((b, i) => {
      const d = (z.liste ? 0 : (mx - b.x - b.w / 2) ** 2) + (my - b.y - b.h / 2) ** 2;
      if (d < best) { best = d; nach = i; }
    });
    z.nach = nach;
    // Neue Reihenfolge, so wie sie nach dem Loslassen aussähe: jeder Nachbar rückt auf den Platz des vorigen oder nächsten.
    const neu = z.items.map((_, i) => i);
    neu.splice(nach, 0, neu.splice(von, 1)[0]);
    const lueck = r.length > 1 ? r[1].y - r[0].y - r[0].h : 0;
    let y = r[0].y;
    z.items.forEach((el, i) => {
      if (i === von) { el.style.transform = `translate(${z.liste ? 0 : z.dx}px, ${z.dy}px) scale(1.03)`; return; }
      const platz = neu.indexOf(i);
      let ziel;
      if (z.liste) { y = r[0].y; for (let k = 0; k < platz; k++) y += r[neu[k]].h + lueck; ziel = { x: r[i].x, y }; }
      else ziel = r[platz];
      el.style.transform = platz === i || !ziel ? '' : `translate(${ziel.x - r[i].x}px, ${ziel.y - r[i].y}px)`;
    });
  }
  function ziehEnde() {
    if (!zieh) return;
    const { von, nach, items, timer } = zieh;
    clearInterval(timer);
    zieh = null;
    items.forEach(r => { r.style.transform = ''; r.style.transition = ''; r.classList.remove('zieht'); });
    wischte = true; setTimeout(() => { wischte = false; }, 400);   // der folgende Klick soll keinen Podcast öffnen
    const liste = items[0]?.parentElement.dataset.liste;
    if (nach !== von) { if (liste) verschiebeFolge(liste, items.map(r => r.dataset.key), von, nach); else verschiebeAbo(von, nach); }
    zeichne();
  }
  document.addEventListener('pointerdown', e => {
    if (zieh || e.button > 0) return;
    const g = e.target.closest('.abozeile, .kachel');
    let item = g && D.abos.length > 1 && !aboFilter.trim() ? g.closest('[data-ziehbar]') : null;
    // Folgenzeilen: nur an der Fläche und am Titel anfassen, nicht an den Knöpfen.
    const z = e.target.closest('[data-liste] > .zeile');
    if (z && z.hasAttribute('data-ziehbar') && z.parentElement.children.length > 1 && !e.target.closest('button:not(.mitte), input, select, a')) item = z;
    if (!item) return;
    haltAus();
    // Am Griff (≡) einer Playlist-Zeile geht das Schieben sofort los, ohne Halten.
    const amGriff = !!(z && e.target.closest('.griff'));
    if (!amGriff) item.classList.add('haelt');
    halt = { item, id: e.pointerId, px: e.clientX + scrollX, py: e.clientY + scrollY, x: e.clientX, y: e.clientY, timer: amGriff ? 0 : setTimeout(starteZiehen, HALTEN) };
    if (amGriff) starteZiehen();
  });
  document.addEventListener('pointermove', e => {
    if (halt && e.pointerId === halt.id && Math.hypot(e.clientX - halt.x, e.clientY - halt.y) > RUHE) haltAus();
    if (!zieh || e.pointerId !== zieh.id) return;
    zieh.clientX = e.clientX; zieh.clientY = e.clientY;
    ziehStand();
  });
  const ziehAus = e => { if (halt && e.pointerId === halt.id) haltAus(); if (zieh && e.pointerId === zieh.id) ziehEnde(); };
  document.addEventListener('pointerup', ziehAus);
  document.addEventListener('pointercancel', ziehAus);
  // Während des Ziehens darf die Seite nicht mitscrollen, und es soll kein Kontextmenü oder Bild-Ziehen aufgehen.
  document.addEventListener('touchmove', e => { if (zieh) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('[data-ziehbar]')) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target.closest?.('[data-ziehbar]')) e.preventDefault(); });

  // Voreinstellung eines Podcasts setzen (Nachrichten / Normal / Serie, oder „eigen“ = die Werte von Hand einstellen).
  function setzeVorgabe(a, v) {
    if (v === 'eigen') a.eigen = true;
    else if (VORGABEN[v]) { a.sicht = Object.assign({}, VORGABEN[v]); a.gehoertTage = 0; delete a.eigen; }
    else return;
    a.ts = Date.now(); store.sichern('abos');
  }
  // „Neue Folgen automatisch laden“ ein- oder ausschalten; beim Einschalten wird gleich die neueste offene Folge geholt.
  function setzeAuto(a, an) {
    a.auto = !!an;
    store.sichern('abos');
    const f = a.auto && neuesteOffene(a);
    if (f) ladeFolge(a, f, false, () => { a.auto = false; store.sichern('abos'); });
  }

  // Eine Sichtbarkeitsregel ändern; fehlende Werte der anderen Regeln bekommen die Startwerte (N = 1, T = 2).
  function setzeSicht(a, teil) {
    a.sicht = Object.assign({ n: 1, t: 2 }, sichtVon(a), teil);
    a.ts = Date.now();
    store.sichern('abos');
  }

  document.addEventListener('change', e => {
    const w = e.target.dataset.wahl;
    if (e.target.id === 'lautRegler' || e.target.id === 'lautFensterRegler') { lautBis = 0; cast_.setzeLaut(e.target.value / 100); zeichneLaut(); e.target.blur(); return; }
    if (e.target.id === 'schieber') { const d = player.ton.duration; if (d && !cast_.aktiv()) player.ton.currentTime = e.target.value / 1000 * d; e.target.blur(); return; }
    const rf = e.target.closest?.('.regelform');
    if (rf) { playlisten.setzeRegel(rf.dataset.id, liesRegel(rf)); e.target.blur(); zeichne(); return; }
    if (!w) return;
    if (w === 'lzNotiz') {
      const el = e.target.closest('[data-lzkey]'), key = el.dataset.lzkey;
      store.setzeFolge(key, { lz: (store.folge(key).lz || []).map(l => l.id === Number(el.dataset.lzid) ? Object.assign({}, l, { notiz: e.target.value.trim() }) : l) });
      return;
    }
    if (w === 'plName') { playlisten.benenne(e.target.dataset.id, e.target.value); e.target.blur(); zeichne(); return; }
    const a = abo(e.target.closest('[data-feed]')?.dataset.feed);
    if (w === 'routine') { D.routine = D.routine.filter(u => u !== a.url); if (e.target.checked) D.routine.push(a.url); store.sichern('routine'); }
    else if (w === 'auto') setzeAuto(a, e.target.checked);
    else if (w === 'nurTon') setzeNurTon(a, e.target.checked);
    else if (w === 'sichtArt') { setzeSicht(a, { art: e.target.value }); }
    else if (w === 'sichtN') { setzeSicht(a, { n: Number(e.target.value) }); }
    else if (w === 'sichtT') { setzeSicht(a, { t: Number(e.target.value) }); }
    else if (w === 'vorgabe') setzeVorgabe(a, e.target.value);
    else if (w === 'sichtMax') { setzeSicht(a, { max: Number(e.target.value) }); }
    else if (w === 'gehoertTage') { a.gehoertTage = Number(e.target.value); a.ts = Date.now(); store.sichern('abos'); }
    else if (w === 'sort') { a.sort = e.target.value === 'alt' ? 'alt' : undefined; delete a.reihe; a.ts = Date.now(); store.sichern('abos'); }
    else if (w === 'tempoPod') { if (e.target.value === '') delete a.tempo; else a.tempo = Number(e.target.value); a.ts = Date.now(); store.sichern('abos'); player.neuTempo(); }
    else if (w === 'schlaf') { const v = e.target.value; if (v === 'aus' || v === 'folge') player.schlaf(v); else player.schlaf('zeit', Number(v)); }
    else if (w === 'tempo') player.tempo(Number(e.target.value));
    else if (w === 'tempoPlayer') {
      if (a?.tempo !== undefined) { a.tempo = Number(e.target.value); a.ts = Date.now(); store.sichern('abos'); player.neuTempo(); }
      else player.tempo(Number(e.target.value));
    }
    else if (w === 'tempoNur') {
      if (e.target.checked) a.tempo = player.tempoFuer(player.aktuell()); else delete a.tempo;
      a.ts = Date.now(); store.sichern('abos'); player.neuTempo();
    }
    else if (w === 'videoNurTon') { D.einstellungen.videoNurTon = e.target.checked; store.sichern('einstellungen'); }
    else if (w === 'startbild') { D.einstellungen.startbild = e.target.checked; store.sichern('einstellungen'); }
    else { D.einstellungen[w] = w === 'sprache' ? e.target.value : Number(e.target.value); store.sichern('einstellungen'); }
    e.target.blur();
    zeichne();
  });

  // Aufgeklappte „Weitere Wege“ bleiben offen, auch wenn die Seite neu gezeichnet wird.
  document.addEventListener('toggle', e => { const c = e.target.classList; if (c?.contains('optionen')) optOffen = e.target.open; else if (c?.contains('regel')) regelAuf = e.target.open; else if (c?.contains('mehr')) mehrOffen = e.target.open; }, true);

  document.addEventListener('submit', async e => {
    if (e.target.dataset.form === 'suche') {
      e.preventDefault();
      const begriff = e.target.elements.begriff.value.trim();
      e.target.elements.begriff.blur();
      if (begriff) sucheNach(begriff);
      return;
    }
    if (e.target.dataset.form === 'neueListe') {
      e.preventDefault();
      const feld = e.target.elements.plNeu, name = feld.value.trim();
      if (!name) return;
      feld.value = ''; feld.blur();
      const p = playlisten.neu(name);
      if (e.target.closest('#blatt')) inGewaehlte(p.id); else zeichne();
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

  document.addEventListener('input', e => { if (e.target.id === 'aboFilter') { aboFilter = e.target.value; filtereAbos(); } });
  document.addEventListener('input', e => {
    if (e.target.id !== 'lautRegler' && e.target.id !== 'lautFensterRegler') return;
    lautBis = Date.now() + 800;
    zeigeLautWert(e.target.value, false);
    if (e.target.id === 'lautFensterRegler') lautFensterWeg();
    if (Date.now() - lautGesendet > 150) { lautGesendet = Date.now(); cast_.setzeLaut(e.target.value / 100); }
  });
  $('castknopf').addEventListener('click', verbinde);
  // „Nach oben“: erscheint, wenn man weiter unten ein Stück zurückscrollt, und verschwindet beim Weiterlesen.
  let scrollStand = 0;
  addEventListener('scroll', () => {
    const y = scrollY, weg = y - scrollStand;
    if (y >= 400 && Math.abs(weg) < 8) return;
    $('hoch').hidden = y < 400 || weg > 0;
    scrollStand = y;
  }, { passive: true });
  $('hoch').addEventListener('click', () => scrollTo(0, 0));
  $('neuladen').addEventListener('click', () => aktualisiere(true));
  $('leisteSpiel').addEventListener('click', () => player.umschalten());
  $('leisteWeiter').addEventListener('click', () => player.weiter());
  $('leisteInfo').addEventListener('click', () => { zeigePlayer(); oeffneBlatt(); });
  addEventListener('player', () => { zeichne(); });
  addEventListener('downloads', () => { zeichne(); });
  addEventListener('zeit', zeichneZeit);
  addEventListener('cast-laut', e => {
    if (e.detail?.taste) { lautBis = 0; zeigeLautFenster(); }
    zeichneLaut();
  });
  addEventListener('zeit', zeichneBalken);
  addEventListener('abspiel-fehler', () => melde(t('abspielFehler')));
  addEventListener('speicher-voll', () => melde(t('speicherVoll')));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { aktualisiere(false); sucheUpdate(false); } });

  // ---- Start ----
  $('appname').textContent = document.title = MARKE.name;
  if (MARKE.logo) { $('logo').src = MARKE.logo; $('logo').hidden = false; }
  // Nach einem Neuladen (Handy hat die App aus dem Speicher genommen) dort weitermachen, wo man war.
  const gemerkt = history.state;
  if (gemerkt?.sk) ({ seite, offen, bauen, einstOffen } = gemerkt);
  history.replaceState(navStand(), '');
  zeichne();
  raeumeNachgeladeneAuf();
  behalteDaten();
  sucheUpdate(false);
  aktualisiere(false);
  downloads.bereit.then(zeichne);
  assistent.nimmEinladung().then(ok => { if (ok) { melde(t('cfOk')); aktualisiere(true); } });
  // Ein Link, der in der schon offenen App ankommt, ändert nur den Teil hinter „#“: neu laden, damit er gelesen wird.
  addEventListener('hashchange', () => { if (/^#(geraet|einladung)=/.test(location.hash)) location.reload(); });
  // Geräte-Abgleich: beim Start holen, danach bei Änderungen (js/sync.js).
  window.abgleichBlockiert = () => !!(zieh || wisch);
  addEventListener('abgeglichen', () => { player.uebernimmStelle(); player.neuTempo(); zeichne(); aktualisiere(false); });
  addEventListener('abgleich-stand', () => { zeigeAbgleichBalken(); if (seite === 'einstellungen') zeichne(); });
  addEventListener('offline', zeigeAbgleichBalken);
  if (location.hash.startsWith('#geraet=')) abgleich.nimmKopplung().then(r => { zeichne(); if (r) melde(t(r === 'ok' ? 'syncGekoppelt' : 'syncFehler_' + r)); });
  else abgleich.abgleiche();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
