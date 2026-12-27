// Google Cast mit dem Standard-Empfänger. Die ganze Reihe wird auf einmal übergeben,
// damit der Lautsprecher ohne die App weiterspielt.
(function () {
  if (window.Capacitor?.Plugins?.CaveCast) return; // In der Android-App gilt js/cast_apk.js.
  let kontext = null, fern = null, steuerung = null, bibliothek = '';
  const sitzung = () => kontext?.getCurrentSession() || null;
  const medium = () => sitzung()?.getMediaSession() || null;
  const melde = () => window.dispatchEvent(new Event('player'));
  // Eigenes Ereignis, damit nicht bei jedem Lautstärkeschritt die ganze Seite neu aufgebaut wird.
  const meldeLaut = () => window.dispatchEvent(new CustomEvent('cast-laut'));

  // Alles vor der laufenden Folge gilt als gehört (auch wenn das Handy zwischendurch schlief).
  function abgleich() {
    const m = medium();
    const adresse = m?.media?.contentId;
    if (!adresse) return;
    const liste = player.reihe();
    const i = liste.findIndex(f => f.audio === adresse);
    if (i < 0) return melde();
    liste.slice(0, i).forEach(f => { if (!store.folge(f.key).gehoert) store.setzeFolge(f.key, { gehoert: true, gehoertAm: Date.now(), pos: 0 }); });
    if (m.playerState === 'IDLE' && m.idleReason === 'FINISHED') store.setzeFolge(liste[i].key, { gehoert: true, gehoertAm: Date.now(), pos: 0 });
    player.setzeNr(i);
  }

  function spiele(liste, start) {
    const eintraege = liste.map(f => {
      const info = new chrome.cast.media.MediaInfo(f.audio, f.typ === 'audio/x-m4a' ? 'audio/mp4' : f.typ);
      const meta = new chrome.cast.media.MusicTrackMediaMetadata();
      meta.title = f.titel;
      meta.artist = f.podcast;
      if (f.bild) meta.images = [new chrome.cast.Image(f.bild)];
      info.metadata = meta;
      const e = new chrome.cast.media.QueueItem(info);
      e.startTime = store.folge(f.key).pos || 0;
      return e;
    });
    const anfrage = new chrome.cast.media.QueueLoadRequest(eintraege);
    anfrage.startIndex = start;
    sitzung().getSessionObj().queueLoad(anfrage,
      m => { m.addUpdateListener(abgleich); abgleich(); },
      () => window.dispatchEvent(new Event('abspiel-fehler')));
  }

  window.cast_ = {
    aktiv: () => !!sitzung(),
    geraet: () => sitzung()?.getCastDevice?.()?.friendlyName || '',
    // Für die Anzeige im Menü: woran hängt es?
    stand() {
      if (!kontext) return bibliothek === 'fehlt' ? 'fehlt' : 'laedt';
      if (sitzung()) return 'verbunden';
      return kontext.getCastState() === cast.framework.CastState.NO_DEVICES_AVAILABLE ? 'keine' : 'bereit';
    },
    // Öffnet die Geräteauswahl. Liefert '' wenn alles gut ging (oder man selbst abgebrochen hat), sonst den Grund.
    oeffne() {
      if (!kontext) return Promise.resolve('kein-cast');
      const ohne = () => kontext.getCastState() === cast.framework.CastState.NO_DEVICES_AVAILABLE;
      return kontext.requestSession()
        .then(code => code || '', code => String(code?.code || code || 'fehler'))
        .then(code => code === 'cancel' && !ohne() ? '' : code);
    },
    laeuft: () => !!fern && fern.isConnected && !fern.isPaused,
    spiele,
    // Lautstärke am Lautsprecher, 0 bis 1 (null = nicht verbunden).
    laut: () => sitzung() && fern ? fern.volumeLevel : null,
    setzeLaut(v) {
      if (!sitzung() || !fern) return;
      if (fern.isMuted && v > 0) steuerung.muteOrUnmute();
      fern.volumeLevel = Math.min(1, Math.max(0, v));
      steuerung.setVolumeLevel();
      meldeLaut();
    },
    umschalten: () => steuerung.playOrPause(),
    stelle: () => fern?.currentTime || 0,
    springeZu(s) { fern.currentTime = Math.max(0, s); steuerung.seek(); },
    springe(s) { fern.currentTime = Math.max(0, fern.currentTime + s); steuerung.seek(); },
    weiter: () => medium()?.queueNext(() => {}, () => {}),
    zurueck: () => medium()?.queuePrev(() => {}, () => {})
  };

  window.__onGCastApiAvailable = da => {
    if (!da || !window.cast?.framework) { bibliothek = 'fehlt'; return melde(); }
    kontext = cast.framework.CastContext.getInstance();
    kontext.setOptions({
      receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
    });
    fern = new cast.framework.RemotePlayer();
    steuerung = new cast.framework.RemotePlayerController(fern);
    steuerung.addEventListener(cast.framework.RemotePlayerEventType.IS_PAUSED_CHANGED, melde);
    steuerung.addEventListener(cast.framework.RemotePlayerEventType.VOLUME_LEVEL_CHANGED, meldeLaut);
    steuerung.addEventListener(cast.framework.RemotePlayerEventType.IS_MUTED_CHANGED, meldeLaut);
    let gesichert = 0;
    steuerung.addEventListener(cast.framework.RemotePlayerEventType.CURRENT_TIME_CHANGED, () => {
      const f = player.aktuell();
      if (f && fern.currentTime > 5 && medium()?.media?.contentId === f.audio && Date.now() - gesichert > 5000) {
        gesichert = Date.now();
        store.setzeFolge(f.key, { pos: Math.floor(fern.currentTime) });
      }
    });
    kontext.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, e => {
      if (e.sessionState === cast.framework.SessionState.SESSION_STARTED && player.aktuell()) {
        player.ton.pause();
        spiele(player.reihe(), player.nr());
      }
      if (e.sessionState === cast.framework.SessionState.SESSION_RESUMED) {
        medium()?.addUpdateListener(abgleich);
        abgleich();
      }
      melde();
    });
    kontext.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, melde);
    melde();
  };

  // Cast gibt es nur, wenn die App von einer Adresse (http/https) geladen wird.
  if (location.protocol.startsWith('http')) {
    const s = document.createElement('script');
    s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    s.onerror = () => { bibliothek = 'fehlt'; melde(); };
    document.head.append(s);
  }
})();
