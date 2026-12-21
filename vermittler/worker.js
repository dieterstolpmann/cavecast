// CAVEcast-Vermittler für Cloudflare Workers.
// Holt Folgenlisten und Mediendateien, wenn der Anbieter dem Browser das Speichern nicht erlaubt.
// Nur wer den Zugangsschlüssel kennt, kommt durch.
// Außerdem hält er den Stand für den Geräte-Abgleich (KV-Speicher, Binding SPEICHER). Der Stand ist auf dem Gerät
// verschlüsselt; der Vermittler kann ihn nicht lesen.
const SCHLUESSEL = '__SCHLUESSEL__';
const ERLAUBT = /^(audio|video)\/|xml|rss|octet-stream/i;
const GROESSTE = 4000000;

export default {
  async fetch(request, env) {
    const cors = { 'Access-Control-Allow-Origin': '*' };
    const antworte = (text, status) => new Response(text, { status, headers: cors });
    const p = new URL(request.url).searchParams;
    const profil = p.get('profil');
    if (request.method !== 'GET' && !(request.method === 'POST' && profil !== null)) return antworte('Nur Abrufe', 405);
    if (p.get('key') !== SCHLUESSEL) return antworte('Kein Zugang', 403);
    if (p.has('test')) return antworte('CAVEcast ok', 200);

    // Abgleich: je Profil genau ein Eintrag, abrufbar nur mit seiner Kennung. Keine Liste.
    if (profil !== null) {
      if (!env?.SPEICHER) return antworte('Kein Speicher', 503);
      if (!/^[0-9a-f]{64}$/.test(profil)) return antworte('Kennung fehlt', 404);
      if (request.method === 'GET') {
        const stand = await env.SPEICHER.get('p:' + profil);
        return stand ? new Response(stand, { headers: { ...cors, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } }) : new Response(null, { status: 204, headers: cors });
      }
      const stand = await request.text();
      if (!stand || stand.length > GROESSTE) return antworte('Zu groß', 413);
      try { await env.SPEICHER.put('p:' + profil, stand); } catch { return antworte('Tagesgrenze erreicht', 429); }
      return antworte('gespeichert', 200);
    }

    let ziel;
    try { ziel = new URL(p.get('url')); } catch { return antworte('Adresse fehlt', 400); }
    if (ziel.protocol !== 'https:' && ziel.protocol !== 'http:') return antworte('Adresse nicht erlaubt', 400);

    const antwort = await fetch(ziel, { headers: { 'User-Agent': 'CAVEcast' } });
    const typ = antwort.headers.get('Content-Type') || '';
    if (!antwort.ok) return antworte('Anbieter antwortet ' + antwort.status, 502);
    if (!ERLAUBT.test(typ)) return antworte('Keine Podcast-Datei', 415);
    return new Response(antwort.body, { headers: { ...cors, 'Content-Type': typ } });
  }
};
