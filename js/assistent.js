// Fenster, das erklärt, wozu Cloudflare gut ist, und durch die Einrichtung führt.
(function () {
  const d = document.getElementById('assistent');
  let weiter = null, abbruch = null, code = '';

  const t = k => SPRACHEN[store.daten.einstellungen.sprache]?.[k] ?? SPRACHEN.de[k] ?? k;
  const einst = () => store.daten.einstellungen;

  function schluessel() {
    if (!einst().schluessel) {
      einst().schluessel = [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join('');
      store.sichern('einstellungen');
    }
    return einst().schluessel;
  }

  async function ladeCode() {
    const antwort = await fetch('vermittler/worker.js');
    code = (await antwort.text()).replace('__SCHLUESSEL__', schluessel());
    return code;
  }

  // Einladungslink: …#einladung=<Adresse und Schlüssel>
  function liesEinladung(text) {
    const m = /#einladung=([A-Za-z0-9+/=]+)/.exec(text);
    if (!m) return null;
    try {
      const [adresse, key] = JSON.parse(atob(m[1]));
      return { adresse, schluessel: key };
    } catch { return null; }
  }

  async function pruefe(v) {
    const antwort = await fetch(`${v.adresse}?test&key=${encodeURIComponent(v.schluessel)}`);
    return antwort.ok && (await antwort.text()) === 'CAVEcast ok';
  }

  function ende(erfolg) {
    const [w, a] = [weiter, abbruch];
    weiter = abbruch = null;
    if (d.open) d.close();
    if (erfolg) w?.(); else a?.();
  }

  function frage(anlass) {
    d.innerHTML = `<h3>${t(anlass === 'feed' ? 'cfTitelFeed' : 'cfTitel')}</h3><p>${t(anlass === 'feed' ? 'cfWarumFeed' : 'cfWarum')}</p><p class="hinweis">${t('cfKosten')}</p>
      <div class="knoepfe"><button type="button" class="haupt" data-cf="einrichten">${t('cfJa')}</button>
      <button type="button" data-cf="nein">${t('cfNein')}</button></div>`;
  }

  function anleitung() {
    d.innerHTML = `<h3>${t('cfEinrichten')}</h3>
      <ol class="schritte">
        <li>${t('cfSchritt1')}<div><a class="knopf" href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">${t('cfKonto')}</a></div></li>
        <li>${t('cfSchritt2')}<div><button type="button" data-cf="code">${t('cfKopieren')}</button></div></li>
        <li>${t('cfSchritt3')}</li>
        <li>${t('cfSchritt4')}<div><input type="url" id="cfAdresse" placeholder="https://….workers.dev" aria-label="${t('cfSchritt4')}">
          <button type="button" class="haupt" data-cf="pruefen">${t('cfPruefen')}</button></div></li>
      </ol>
      <p id="cfStatus" class="hinweis" role="status"></p>
      <div class="knoepfe"><button type="button" data-cf="nein">${t('cfSpaeter')}</button></div>`;
    ladeCode().catch(() => {});
  }

  d.addEventListener('click', async e => {
    const tun = e.target.closest('[data-cf]')?.dataset.cf;
    if (!tun) return;
    const status = () => d.querySelector('#cfStatus');
    if (tun === 'nein') return ende(false);
    if (tun === 'ja') return ende(true);
    if (tun === 'einrichten') return anleitung();
    if (tun === 'code') {
      try {
        await navigator.clipboard.writeText(code || await ladeCode());
        status().textContent = t('cfKopiert');
      } catch { status().textContent = t('cfKopierFehler'); }
    }
    if (tun === 'pruefen') {
      const eingabe = d.querySelector('#cfAdresse').value.trim();
      if (!eingabe) return;
      let v = liesEinladung(eingabe);
      if (!v) {
        const adresse = (/^https?:\/\//i.test(eingabe) ? eingabe : 'https://' + eingabe).split(/[?#]/)[0].replace(/\/+$/, '');
        v = { adresse, schluessel: schluessel() };
      }
      status().textContent = t('laedt');
      if (await pruefe(v).catch(() => false)) {
        einst().vermittler = v;
        store.sichern('einstellungen');
        status().textContent = '✅ ' + t('cfOk');
        setTimeout(() => ende(true), 900);
      } else status().textContent = t('cfFehler');
    }
  });
  d.addEventListener('cancel', e => { e.preventDefault(); ende(false); });

  window.assistent = {
    zeige(dann, sonst, anlass) {
      weiter = dann || null;
      abbruch = sonst || null;
      frage(anlass);
      (window.oeffneDialog || (x => x.showModal()))(d);
    },
    einrichten() { weiter = abbruch = null; anleitung(); (window.oeffneDialog || (x => x.showModal()))(d); },
    code: ladeCode,
    einladungslink: () => einst().vermittler &&
      `${location.origin}${location.pathname}#einladung=${btoa(JSON.stringify([einst().vermittler.adresse, einst().vermittler.schluessel]))}`,
    // Wurde die App über einen Einladungslink geöffnet?
    async nimmEinladung() {
      const v = liesEinladung(location.hash);
      if (!v) return false;
      history.replaceState(null, '', location.pathname + location.search);
      // Nie ungefragt übernehmen: ein fremder Link könnte sonst einen fremden Vermittler unterschieben.
      const ja = await new Promise(antwort => {
        weiter = () => antwort(true);
        abbruch = () => antwort(false);
        d.innerHTML = `<h3>${t('cfAnnehmen')}</h3><p>${t('cfAnnehmenText')}</p><p class="hinweis" id="cfZiel"></p>
          <div class="knoepfe"><button type="button" class="haupt" data-cf="ja">${t('cfAnnehmenJa')}</button><button type="button" data-cf="nein">${t('cfAnnehmenNein')}</button></div>`;
        d.querySelector('#cfZiel').textContent = v.adresse;
        (window.oeffneDialog || (x => x.showModal()))(d);
      });
      if (!ja) return false;
      if (!await pruefe(v).catch(() => false)) return false;
      einst().vermittler = v;
      store.sichern('einstellungen');
      return true;
    }
  };
})();
