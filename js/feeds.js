// Feeds lesen. Große Listen werden nur so weit geladen, bis genug Folgen da sind.
(function () {
  const MAX_FOLGEN = 25;

  async function liesText(url, maxFolgen) {
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), 30000);
    try {
      const antwort = await fetch(url, { signal: abbruch.signal, cache: 'no-cache' });
      if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
      const leser = antwort.body.getReader();
      const dekoder = new TextDecoder();
      let text = '', anzahl = 0, ab = 0, gelesen = 0;
      for (;;) {
        const { done, value } = await leser.read();
        if (done) return { text: text + dekoder.decode(), gelesen };
        gelesen += value.length;
        text += dekoder.decode(value, { stream: true });
        let i;
        while ((i = text.indexOf('</item>', ab)) !== -1) {
          ab = i + 7;
          if (++anzahl >= maxFolgen) {
            leser.cancel().catch(() => {});
            return { text: text.slice(0, ab) + '</channel></rss>', gelesen };
          }
        }
      }
    } finally {
      clearTimeout(uhr);
    }
  }

  const erstes = (el, name) => el.getElementsByTagName(name)[0];
  const wert = (el, name) => (erstes(el, name)?.textContent || '').trim();
  const kind = (el, name) => [...el.children].find(k => k.nodeName === name);
  const netz = u => /^https?:\/\//i.test(u || '') ? u : '';
  const klartext = html => (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').trim().slice(0, 600);

  // Shownotes sind fremder HTML-Text. Es wird nichts „gereinigt“, sondern aus einer festen Liste erlaubter Elemente
  // neu aufgebaut: Absätze, Listen, Überschriften, fett/kursiv und Links (nur http, https, mailto). Alles andere
  // (Skripte, Bilder, Rahmen, Formulare, Stile, Attribute) fällt weg; unbekannte Elemente behalten nur ihren Text.
  const NEU = { P: 'p', BR: 'br', UL: 'ul', OL: 'ol', LI: 'li', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', BLOCKQUOTE: 'blockquote',
    H1: 'h4', H2: 'h4', H3: 'h4', H4: 'h4', H5: 'h4', H6: 'h4' };
  const WEG = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'IMG', 'SVG', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'NOSCRIPT', 'VIDEO', 'AUDIO', 'LINK', 'META', 'HEAD', 'TITLE']);
  const MAX_NOTIZEN = 8000;
  function link(href, text) {
    const a = document.createElement('a');
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = text;
    return a;
  }
  function sicher(href) {
    try { const u = new URL(href, 'https://x.invalid/'); return /^(https?:|mailto:)$/.test(u.protocol) && !/^https:\/\/x\.invalid/.test(u.href) ? u.href : ''; } catch { return ''; }
  }
  function sauber(roh) {
    roh = String(roh || '');
    // Reiner Text (ohne Auszeichnung): Zeilenumbrüche behalten.
    if (!/<[a-z!][^>]*>|&[a-z#0-9]+;/i.test(roh)) roh = '<p>' + roh.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\r?\n\s*\r?\n/g, '</p><p>').replace(/\r?\n/g, '<br>') + '</p>';
    const doc = new DOMParser().parseFromString(roh, 'text/html');
    const aus = document.createElement('div');
    const text = (daten, nach, inLink) => {
      if (inLink) return nach.append(daten);
      let ab = 0;
      for (const m of daten.matchAll(/https?:\/\/[^\s<>"]+/g)) {
        const adresse = m[0].replace(/[.,;:!?)\]]+$/, '');
        if (!sicher(adresse)) continue;
        nach.append(daten.slice(ab, m.index), link(adresse, adresse));
        ab = m.index + adresse.length;
      }
      nach.append(daten.slice(ab));
    };
    const gehe = (von, nach, inLink) => {
      for (const k of von.childNodes) {
        if (k.nodeType === 3) { text(k.data, nach, inLink); continue; }
        if (k.nodeType !== 1 || WEG.has(k.nodeName.toUpperCase())) continue;
        const name = k.nodeName.toUpperCase();
        if (name === 'A') {
          const href = sicher(k.getAttribute('href'));
          if (href && !inLink) { const a = link(href, ''); gehe(k, a, true); if (a.textContent.trim()) nach.append(a); } else gehe(k, nach, inLink);
        } else if (NEU[name]) {
          const e = document.createElement(NEU[name]);
          if (NEU[name] !== 'br') gehe(k, e, inLink);
          nach.append(e);
        } else gehe(k, nach, inLink);
      }
    };
    gehe(doc.body, aus, false);
    // Leere Absätze weg, Länge begrenzen (der Speicher der App ist klein und wird mit anderen Apps geteilt).
    aus.querySelectorAll('p, li').forEach(e => { if (!e.textContent.trim() && !e.querySelector('br')) e.remove(); });
    while (aus.innerHTML.length > MAX_NOTIZEN && aus.lastChild) aus.lastChild.remove();
    return aus.innerHTML;
  }

  function sekunden(s) {
    if (!s) return 0;
    return s.split(':').reduce((summe, teil) => summe * 60 + (parseFloat(teil) || 0), 0);
  }

  function zerlege(text) {
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    const kanal = erstes(xml, 'channel');
    if (!kanal || xml.getElementsByTagName('parsererror').length) throw new Error('kein Feed');
    const folgen = [...xml.getElementsByTagName('item')].map((item, i) => {
      const datei = erstes(item, 'enclosure');
      const audio = netz(datei?.getAttribute('url'));
      return audio && {
        guid: wert(item, 'guid') || audio,
        titel: wert(item, 'title'),
        datum: Date.parse(wert(item, 'pubDate')) || 0,
        audio,
        typ: datei.getAttribute('type') || 'audio/mpeg',
        dauer: sekunden(wert(item, 'itunes:duration')),
        bild: netz(erstes(item, 'itunes:image')?.getAttribute('href')),
        text: klartext(wert(item, 'description')),
        // Ausführliche Shownotes nur für die neuesten Folgen: so bleibt der gemeinsame Speicher klein.
        html: i < 8 ? sauber(wert(item, 'content:encoded') || wert(item, 'description')) : ''
      };
    }).filter(Boolean);
    const bild = kind(kanal, 'itunes:image')?.getAttribute('href')
      || kind(kanal, 'image')?.getElementsByTagName('url')[0]?.textContent;
    return {
      titel: (kind(kanal, 'title')?.textContent || '').trim(),
      beschr: klartext(kind(kanal, 'itunes:summary')?.textContent || kind(kanal, 'description')?.textContent || '').slice(0, 220),
      bild: netz((bild || '').trim()),
      nachrichten: [...kanal.getElementsByTagName('itunes:category')].some(k => /news/i.test(k.getAttribute('text') || '')),
      folgen
    };
  }

  // anzahl: wie viele der neuesten Folgen (mehr nur beim Nachladen älterer).
  async function lade(url, anzahl = MAX_FOLGEN) {
    let quelle = url, erster;
    try {
      erster = await liesText(quelle, anzahl);
    } catch (fehler) {
      // Erlaubt der Anbieter dem Browser die Liste nicht, geht es (nur dann) über den Vermittler.
      if (!window.vermittler?.hat() || !navigator.onLine) throw fehler;
      quelle = vermittler.adresse(url);
      erster = await liesText(quelle, anzahl);
    }
    let { text, gelesen } = erster;
    let feed = zerlege(text);
    const f = feed.folgen;
    // Steht die älteste Folge vorn, reicht der Anfang nicht: dann alles lesen.
    if (f.length > 1 && f[0].datum < f[f.length - 1].datum) {
      ({ text, gelesen } = await liesText(quelle, Infinity));
      feed = zerlege(text);
    }
    feed.folgen = feed.folgen.sort((a, b) => b.datum - a.datum).slice(0, anzahl);
    feed.geholt = Date.now();
    feed.gelesen = gelesen;
    return feed;
  }

  function opmlAdressen(text) {
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    return [...xml.getElementsByTagName('outline')].map(o => o.getAttribute('xmlUrl')).filter(netz);
  }

  window.feeds = { lade, opmlAdressen, sauber };
})();
