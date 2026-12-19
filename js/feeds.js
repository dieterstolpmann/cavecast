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

  function sekunden(s) {
    if (!s) return 0;
    return s.split(':').reduce((summe, teil) => summe * 60 + (parseFloat(teil) || 0), 0);
  }

  function zerlege(text) {
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    const kanal = erstes(xml, 'channel');
    if (!kanal || xml.getElementsByTagName('parsererror').length) throw new Error('kein Feed');
    const folgen = [...xml.getElementsByTagName('item')].map(item => {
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
        text: klartext(wert(item, 'description'))
      };
    }).filter(Boolean);
    const bild = kind(kanal, 'itunes:image')?.getAttribute('href')
      || kind(kanal, 'image')?.getElementsByTagName('url')[0]?.textContent;
    return {
      titel: (kind(kanal, 'title')?.textContent || '').trim(),
      bild: netz((bild || '').trim()),
      nachrichten: [...kanal.getElementsByTagName('itunes:category')].some(k => /news/i.test(k.getAttribute('text') || '')),
      folgen
    };
  }

  async function lade(url) {
    let quelle = url, erster;
    try {
      erster = await liesText(quelle, MAX_FOLGEN);
    } catch (fehler) {
      // Erlaubt der Anbieter dem Browser die Liste nicht, geht es (nur dann) über den Vermittler.
      if (!window.vermittler?.hat() || !navigator.onLine) throw fehler;
      quelle = vermittler.adresse(url);
      erster = await liesText(quelle, MAX_FOLGEN);
    }
    let { text, gelesen } = erster;
    let feed = zerlege(text);
    const f = feed.folgen;
    // Steht die älteste Folge vorn, reicht der Anfang nicht: dann alles lesen.
    if (f.length > 1 && f[0].datum < f[f.length - 1].datum) {
      ({ text, gelesen } = await liesText(quelle, Infinity));
      feed = zerlege(text);
    }
    feed.folgen = feed.folgen.sort((a, b) => b.datum - a.datum).slice(0, MAX_FOLGEN);
    feed.geholt = Date.now();
    feed.gelesen = gelesen;
    return feed;
  }

  function opmlAdressen(text) {
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    return [...xml.getElementsByTagName('outline')].map(o => o.getAttribute('xmlUrl')).filter(netz);
  }

  window.feeds = { lade, opmlAdressen };
})();
