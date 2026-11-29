// MTGTop8: Turnierergebnisse eines Formats (HTML) und Decks über den MTGO-Text-Export.
import { getText } from '../http.js';
import { parseDecklist } from '../parse.js';
import { decodeEntities, textOf, unique, pageTitle } from '../html.js';

const BASE = 'https://mtgtop8.com';
export const URL_RE = /mtgtop8\.com\/event\?e=(\d+)(?:&(?:amp;)?d=(\d+))?/i;

/** Formatnamen -> MTGTop8-Kürzel (Kürzel selbst werden auch akzeptiert). */
export const FORMATS = {
  standard: 'ST', pioneer: 'PI', modern: 'MO', legacy: 'LE', vintage: 'VI', pauper: 'PAU',
  commander: 'EDH', 'duel commander': 'EDH', duel: 'EDH', edh: 'EDH', cedh: 'cEDH',
  premodern: 'PREM', peasant: 'PEA', explorer: 'EXP', historic: 'HI', highlander: 'HIGH',
};

export function formatCode(format = 'modern') {
  const f = String(format).trim();
  return FORMATS[f.toLowerCase()] ?? (Object.values(FORMATS).includes(f) ? f : f.toUpperCase());
}

/** Event-IDs aus der Formatseite, in Seitenreihenfolge (neueste zuerst). */
export function parseEventIds(html) {
  return unique([...html.matchAll(/event\?e=(\d+)&(?:amp;)?f=/g)].map((m) => m[1]));
}

/** Decks einer Event-Seite: [{ id, name, player }]. */
export function parseEventDecks(html) {
  const anchors = [...html.matchAll(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: decodeEntities(m[1]), text: textOf(m[2]), index: m.index }));
  const decks = new Map();
  for (const [i, a] of anchors.entries()) {
    const id = a.href.match(/[?&]d=(\d+)/)?.[1];
    if (!id || !/event\?/.test(a.href) || a.href.includes('switch=')) continue;
    const deck = decks.get(id) ?? { id, name: '', player: null };
    if (!deck.name && a.text) {
      deck.name = a.text;
      // Spieler: nächster Spieler-Link nach dem Decknamen (vor dem nächsten Deck)
      for (const b of anchors.slice(i + 1, i + 6)) {
        if (/[?&]d=\d+/.test(b.href) && b.text) break;
        const p = b.href.match(/search\?player=([^&]+)/)?.[1];
        if (p) { deck.player = b.text || decodeURIComponent(p.replace(/\+/g, ' ')); break; }
      }
    }
    decks.set(id, deck);
  }
  return [...decks.values()];
}

export function parseEventName(html) {
  return pageTitle(html).replace(/\s*@\s*mtgtop8\.com.*$/i, '').trim() || null;
}

export async function fetchDeck(id, { eventId, name, player, format, event } = {}) {
  const cards = parseDecklist(await getText(`${BASE}/mtgo?d=${id}`));
  if (!cards.length) throw new Error(`Keine Decklist für MTGTop8-Deck ${id} gefunden`);
  return {
    source: 'mtgtop8',
    sourceId: String(id),
    url: eventId ? `${BASE}/event?e=${eventId}&d=${id}` : `${BASE}/mtgo?d=${id}`,
    name: name || `MTGTop8 ${id}`,
    author: player ?? null,
    format: format ?? null,
    archetype: name || null,
    event: event ?? null,
    cards,
  };
}

/** Lädt die Decks eines Events (oder nur eines, wenn deckId gesetzt ist). */
export async function fetchEvent(eventId, { deckId, format, query = '', limit = Infinity } = {}) {
  const html = await getText(`${BASE}/event?e=${eventId}${deckId ? `&d=${deckId}` : ''}`);
  const event = parseEventName(html);
  let decks = parseEventDecks(html);
  if (deckId) decks = [decks.find((d) => d.id === String(deckId)) ?? { id: String(deckId), name: '', player: null }];
  const needle = query.trim().toLowerCase();
  if (needle) decks = decks.filter((d) => d.name.toLowerCase().includes(needle));
  const out = [];
  for (const d of decks.slice(0, limit)) {
    out.push(await fetchDeck(d.id, { eventId, name: d.name, player: d.player, format, event }));
  }
  return out;
}

/**
 * Crawlt die neuesten Turniere eines Formats (z. B. "modern", "pioneer", "legacy")
 * und lädt deren Top-Decks, bis `limit` erreicht ist. `query` filtert nach Decknamen.
 */
export async function crawl({ format = 'modern', query = '', limit = 10, maxEvents = 15, onProgress } = {}) {
  format ||= 'modern';
  const code = formatCode(format);
  const html = await getText(`${BASE}/format?f=${encodeURIComponent(code)}`);
  const eventIds = parseEventIds(html).slice(0, maxEvents);
  if (!eventIds.length) throw new Error(`Keine Turniere für Format "${format}" (${code}) bei MTGTop8 gefunden`);
  const fmt = String(format).toLowerCase();
  const decks = [];
  for (const [i, e] of eventIds.entries()) {
    if (decks.length >= limit) break;
    try {
      decks.push(...(await fetchEvent(e, { format: fmt, query, limit: limit - decks.length })));
      onProgress?.(`MTGTop8 Event ${i + 1}/${eventIds.length}: ${decks.length} Decks`);
    } catch (err) {
      onProgress?.(`MTGTop8 Event ${e} übersprungen: ${err.message}`);
    }
  }
  return decks;
}
