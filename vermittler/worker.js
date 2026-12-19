// CAVEcast-Vermittler für Cloudflare Workers.
// Holt Folgenlisten und Mediendateien, wenn der Anbieter dem Browser das Speichern nicht erlaubt.
// Nur wer den Zugangsschlüssel kennt, kommt durch.
const SCHLUESSEL = '__SCHLUESSEL__';
const ERLAUBT = /^(audio|video)\/|xml|rss|octet-stream/i;

export default {
  async fetch(request) {
    const cors = { 'Access-Control-Allow-Origin': '*' };
    const antworte = (text, status) => new Response(text, { status, headers: cors });
    const p = new URL(request.url).searchParams;
    if (request.method !== 'GET') return antworte('Nur Abrufe', 405);
    if (p.get('key') !== SCHLUESSEL) return antworte('Kein Zugang', 403);
    if (p.has('test')) return antworte('CAVEcast ok', 200);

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
