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
    // Gibt es schon einen Vermittler, MUSS dessen Schlüssel in den Code: ein neuer würde alle Eingeladenen aussperren.
    code = (await antwort.text()).replace('__SCHLUESSEL__', einst().vermittler?.schluessel || schluessel());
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

  // Vorhandenen Vermittler für den Geräte-Abgleich erweitern. Die Wörter in Anführungszeichen stehen so bei Cloudflare.
  function erweitern(fehler) {
    const name = (/\/\/([^./]+)/.exec(einst().vermittler?.adresse || '') || [])[1] || '';
    d.innerHTML = `<h3>${t('syncEinrichten')}</h3><p class="hinweis">${t('syncNurEigner')}</p>
      <ol class="schritte">
        <li>${t('syncSchritt1')}<div><a class="knopf" href="https://dash.cloudflare.com/" target="_blank" rel="noopener">${t('syncOeffnen')}</a></div></li>
        <li>${t('syncSchritt2')}</li>
        <li>${t('syncSchritt3')}<br><strong id="cfName"></strong><div><button type="button" data-cf="bindung">${t('syncNameKopieren')}</button></div></li>
        <li>${t('syncSchritt4')}<div><button type="button" data-cf="code">${t('cfKopieren')}</button></div></li>
      </ol>
      <p id="cfStatus" class="hinweis" role="status">${fehler ? t('syncFehler_' + fehler) : ''}</p>
      <div class="knoepfe"><button type="button" class="haupt" data-cf="abgleichAn">${t('syncPruefen')}</button><button type="button" data-cf="nein">${t('cfSpaeter')}</button></div>`;
    d.querySelector('#cfName').textContent = name ? 'Worker: ' + name : '';
    code = '';
    ladeCode().catch(() => {});
  }

  // Vor dem Einschalten fragen: neu einschalten legt immer ein neues, leeres Fach an.
  function frageAbgleich() {
    d.innerHTML = `<h3>${t('syncFrageTitel')}</h3><p>${t('syncFrage')}</p><p id="cfStatus" class="hinweis" role="status"></p>
      <div class="knoepfe"><button type="button" class="haupt" data-cf="neuEin">${t('syncNeuEin')}</button><button type="button" data-cf="nein">${t('syncAbbrechen')}</button></div>`;
  }

  // Direkt danach an den Link erinnern: ohne ihn ist nach einem Datenverlust das Fach nicht mehr erreichbar.
  function linkAufheben() {
    const fehler = abgleich.stand().fehler;
    d.innerHTML = `<h3>${t('syncAufhebenTitel')}</h3><p>${t('syncAufheben')}</p><p class="hinweis">${t('syncWerHat')}</p>
      <p id="cfStatus" class="hinweis" role="status">${fehler ? t('syncFehler_' + fehler) : ''}</p>
      <div class="knoepfe"><button type="button" class="haupt" data-cf="linkKopieren">${t('syncLinkKopieren')}</button><button type="button" data-cf="nein">${t('syncFertig')}</button></div>`;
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
    if (tun === 'bindung') {
      try { await navigator.clipboard.writeText('SPEICHER'); status().textContent = t('syncNameKopiert'); }
      catch { status().textContent = t('cfKopierFehler'); }
    }
    if (tun === 'abgleichAn') {
      const warAn = abgleich.an();
      status().textContent = t('laedt');
      let fehler;
      if (warAn) { await abgleich.abgleiche(); fehler = abgleich.stand().fehler; }
      else fehler = await abgleich.einschalten();
      if (fehler && (warAn || !abgleich.an())) status().textContent = t('syncFehler_' + fehler);
      else if (warAn) { status().textContent = '✅ ' + t('syncAn'); setTimeout(() => ende(true), 900); }
      else { weiter?.(); weiter = null; linkAufheben(); }
    }
    if (tun === 'neuEin') {
      const dann = weiter, knoepfe = [...d.querySelectorAll('button')];
      knoepfe.forEach(b => { b.disabled = true; });
      status().textContent = t('laedt');
      const fehler = await abgleich.einschalten();
      dann?.();
      if (abgleich.an()) {
        weiter = null;
        linkAufheben();
        (window.oeffneDialog || (x => x.showModal()))(d);
      } else if (fehler === 'alt' || fehler === 'speicher') {
        weiter = dann;
        erweitern(fehler);
      } else {
        status().textContent = t('syncFehler_' + fehler);
        knoepfe.forEach(b => { b.disabled = false; });
      }
    }
    if (tun === 'linkKopieren') {
      try { await navigator.clipboard.writeText(abgleich.link()); status().textContent = '✅ ' + t('syncLinkKopiert'); }
      catch { status().textContent = t('cfKopierFehler'); }
    }
    if (tun === 'pruefen') {
      const eingabe = d.querySelector('#cfAdresse').value.trim();
      if (!eingabe) return;
      // Auch der Geräte-Link darf hier hinein (die Android-App kann ihn nicht durch Antippen öffnen).
      const geraet = /#geraet=[A-Za-z0-9+/=]+/.exec(eingabe);
      if (geraet) { ende(false); location.hash = geraet[0]; return; }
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
    einrichten(dann) { weiter = dann || null; abbruch = null; anleitung(); (window.oeffneDialog || (x => x.showModal()))(d); },
    code: ladeCode,
    schalteEin(dann) { weiter = dann || null; abbruch = null; frageAbgleich(); (window.oeffneDialog || (x => x.showModal()))(d); },
    erweitern(fehler, dann) { weiter = dann || null; abbruch = null; erweitern(fehler); (window.oeffneDialog || (x => x.showModal()))(d); },
    // Nie ungefragt koppeln: ein fremder Link könnte sonst die eigenen Daten in ein fremdes Profil ziehen.
    frageKopplung(adresse) {
      return new Promise(antwort => {
        weiter = () => antwort(true);
        abbruch = () => antwort(false);
        d.innerHTML = `<h3>${t('syncKoppeln')}</h3><p>${t('syncKoppelnText')}</p><p class="hinweis" id="cfZiel"></p>
          <div class="knoepfe"><button type="button" class="haupt" data-cf="ja">${t('syncKoppelnJa')}</button><button type="button" data-cf="nein">${t('cfAnnehmenNein')}</button></div>`;
        d.querySelector('#cfZiel').textContent = adresse;
        (window.oeffneDialog || (x => x.showModal()))(d);
      });
    },
    einladungslink: () => einst().vermittler &&
      `${MARKE.adresse}#einladung=${btoa(JSON.stringify([einst().vermittler.adresse, einst().vermittler.schluessel]))}`,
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
