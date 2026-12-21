// Podcastsuche in zwei freien Verzeichnissen: Apple (viel, gut sortiert, aber ohne Sprachangabe)
// und fyyd (kennt die Sprache). Bei Apple-Treffern wird die Sprache im Kopf des Feeds nachgesehen.
(function () {
  const LAND = { de: 'DE', en: 'US', fr: 'FR', es: 'ES', it: 'IT' };
  const netz = u => /^https?:\/\//i.test(u || '') ? u : '';
  const gleich = s => String(s || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '').trim();

  async function json(url) {
    const antwort = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
    return antwort.json();
  }

  async function apple(begriff, sprache) {
    const p = new URLSearchParams({ term: begriff, media: 'podcast', country: LAND[sprache] || 'DE', limit: '20' });
    const d = await json('https://itunes.apple.com/search?' + p);
    return d.results.filter(t => netz(t.feedUrl)).map(t => ({
      feed: t.feedUrl, titel: t.collectionName || '', autor: t.artistName || '', genre: t.primaryGenreName || '',
      bild: netz(t.artworkUrl100), sprache: ''
    }));
  }

  async function fyyd(begriff, sprache) {
    const p = new URLSearchParams({ term: begriff, count: '12' });
    if (sprache) p.set('language', sprache);
    const d = await json('https://api.fyyd.de/0.2/search/podcast?' + p);
    return (d.data || []).filter(t => netz(t.xmlURL)).map(t => ({
      feed: t.xmlURL, titel: t.title || '', autor: t.author || '', genre: '',
      bild: netz(t.smallImageURL || t.thumbImageURL || t.imgURL), sprache: (t.language || '').slice(0, 2).toLowerCase()
    }));
  }

  // Liest nur den Anfang des Feeds, bis die Sprache dasteht oder die erste Folge beginnt.
  async function feedSprache(url, signal) {
    const antwort = await fetch(url, { signal });
    if (!antwort.ok) return '';
    const leser = antwort.body.getReader(), dekoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await leser.read();
      if (value) text += dekoder.decode(value, { stream: true });
      const m = /<language>\s*(?:<!\[CDATA\[)?\s*([a-z]{2})/i.exec(text);
      if (m || done || text.includes('<item') || text.length > 200000) {
        leser.cancel().catch(() => {});
        return m ? m[1].toLowerCase() : '';
      }
    }
  }

  // sprache '' = alle Sprachen
  async function findeEine(begriff, sprache) {
    const [a, f] = await Promise.allSettled([apple(begriff, sprache), fyyd(begriff, sprache)]);
    if (a.status === 'rejected' && f.status === 'rejected') throw a.reason;
    const vonApple = a.value || [], vonFyyd = f.value || [];
    const schon = new Map();
    for (const t of vonFyyd) { schon.set(gleich(t.feed), t); schon.set(gleich(t.titel), t); }
    for (const t of vonApple) t.sprache = (schon.get(gleich(t.feed)) || schon.get(gleich(t.titel)))?.sprache || '';

    if (sprache) {
      const ende = AbortSignal.timeout(4000);
      await Promise.all(vonApple.filter(t => !t.sprache).map(async t => {
        t.sprache = await feedSprache(t.feed, ende).catch(() => '');
      }));
    }

    const gesehen = new Set();
    return vonApple.concat(vonFyyd).filter(t => {
      // Unbekannte Sprache bleibt drin, lieber ein Treffer zu viel als der gesuchte zu wenig.
      if (sprache && t.sprache && t.sprache !== sprache) return false;
      const marken = [gleich(t.feed), gleich(t.titel) + '|' + gleich(t.autor), gleich(t.titel)];
      if (gesehen.has(marken[0]) || gesehen.has(marken[1]) || (!t.genre && gesehen.has(marken[2]))) return false;
      marken.forEach(m => gesehen.add(m));
      return true;
    }).slice(0, 25);
  }

  // sprachen: Liste (leer = alle). Jede Sprache wird einzeln gesucht, die Treffer wechseln sich ab, damit keine Sprache untergeht.
  async function finde(begriff, sprachen) {
    const liste = Array.isArray(sprachen) ? sprachen : [sprachen || ''];
    if (liste.length <= 1) return findeEine(begriff, liste[0] || '');
    const ergebnisse = await Promise.allSettled(liste.map(s => findeEine(begriff, s)));
    const guten = ergebnisse.filter(e => e.status === 'fulfilled').map(e => e.value);
    if (!guten.length) throw ergebnisse[0].reason;
    const gesehen = new Set(), aus = [];
    for (let i = 0; aus.length < 30 && guten.some(g => i < g.length); i++) {
      for (const g of guten) {
        if (i < g.length && !gesehen.has(g[i].feed)) { gesehen.add(g[i].feed); aus.push(g[i]); }
      }
    }
    return aus;
  }

  // ---- Ähnliche Podcasts (Empfehlungen von fyyd) ----
  // Zu einem Podcast sucht fyyd die Nummer heraus, danach liefert es etwa zehn ähnliche. Dabei geht nur der Name (und die Feed-Adresse) des Podcasts an fyyd.
  const nummern = new Map();
  async function fyydNummer(podcast) {
    const schluessel = gleich(podcast.feed || podcast.titel);
    if (!nummern.has(schluessel)) {
      nummern.set(schluessel, (async () => {
        const d = await json('https://api.fyyd.de/0.2/search/podcast?' + new URLSearchParams({ title: podcast.titel, count: '8' }));
        const liste = d.data || [];
        const treffer = liste.find(t => gleich(t.xmlURL) === gleich(podcast.feed)) || liste.find(t => gleich(t.title) === gleich(podcast.titel));
        return treffer ? treffer.id : 0;
      })());
    }
    let id = 0;
    try { id = await nummern.get(schluessel); } catch (fehler) { nummern.delete(schluessel); throw fehler; }   // Fehlschläge nicht merken
    if (!id) nummern.delete(schluessel);
    return id;
  }

  async function aehnlicheZu(podcast) {
    const id = await fyydNummer(podcast);
    if (!id) return [];
    const d = await json('https://api.fyyd.de/0.2/podcast/recommend?' + new URLSearchParams({ podcast_id: id }));
    return (d.data || []).filter(t => netz(t.xmlURL)).map((t, rang) => ({
      feed: t.xmlURL, titel: t.title || '', autor: t.author || '', genre: '',
      bild: netz(t.smallImageURL || t.thumbImageURL || t.imgURL), sprache: (t.language || '').slice(0, 2).toLowerCase(), rang
    }));
  }

  // podcasts: [{ feed, titel }], gesucht wird zu höchstens 8 davon. Wer von mehreren Podcasts empfohlen wird, steht weiter oben.
  // schon: Feed-Adressen, die nicht mehr vorgeschlagen werden sollen (die eigenen Abos). sprachen: leer = alle.
  async function aehnliche(podcasts, { schon = [], sprachen = [] } = {}) {
    const quellen = podcasts.slice(0, 8);
    const ergebnisse = await Promise.allSettled(quellen.map(aehnlicheZu));
    if (quellen.length && ergebnisse.every(e => e.status === 'rejected')) throw ergebnisse[0].reason;
    const bekannt = new Set(schon.map(gleich)), titelBekannt = new Set(podcasts.map(p => gleich(p.titel)));
    const sammlung = new Map();
    ergebnisse.forEach((e, i) => {
      if (e.status !== 'fulfilled') return;
      for (const t of e.value) {
        if (bekannt.has(gleich(t.feed)) || titelBekannt.has(gleich(t.titel))) continue;
        if (sprachen.length && t.sprache && !sprachen.includes(t.sprache)) continue;
        const k = gleich(t.titel) + '|' + gleich(t.autor), alt = sammlung.get(k) || Object.assign(t, { punkte: 0, wegen: [] });   // derselbe Podcast unter zwei Adressen zählt einmal
        alt.punkte += 12 - t.rang;
        if (!alt.wegen.includes(quellen[i].titel)) alt.wegen.push(quellen[i].titel);
        sammlung.set(k, alt);
      }
    });
    return [...sammlung.values()].sort((x, y) => y.wegen.length - x.wegen.length || y.punkte - x.punkte).slice(0, 20);
  }

  window.suche = { finde, aehnliche };
})();
