// MTGDecks.net: neueste Decklisten eines Formats (HTML) und Decks über den Text-Export.
// Hinweis: Die Seite liegt hinter Cloudflare und kann automatische Abrufe blockieren.
import { getText } from '../http.js';
import { parseDecklist } from '../parse.js';
import { decodeEntities } from '../html.js';

const BASE = 'https://mtgdecks.net';
export const URL_RE = /mtgdecks\.net\/([A-Za-z-]+)\/([a-z0-9-]+-(\d+))(?:[/?#]|$)/i;

const DECK_LINK_RE = /(?:https?:\/\/(?:www\.)?mtgdecks\.net)?\/([A-Za-z-]+)\/([a-z0-9-]+-decklist-by-[a-z0-9-]+?-(\d+))(?=["'/?#])/gi;

/** "modern" -> "Modern", "duel commander" -> "Duel-Commander" (Schreibweise der URLs). */
export function formatPath(format = 'modern') {
  return String(format).trim().split(/[\s-]+/).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('-');
}

const titleCase = (slug) => slug.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** Deck-Links aus einer Übersichtsseite: [{ format, slug, id, name, author }]. */
export function parseDeckLinks(html) {
  const seen = new Set();
  const out = [];
  for (const m of html.matchAll(DECK_LINK_RE)) {
    const [, format, slug, id] = m;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ format, slug, id, ...nameFromSlug(slug) });
  }
  return out;
}

export function nameFromSlug(slug) {
  const m = slug.match(/^(.*?)-decklist-by-(.*)-\d+$/);
  return m ? { name: titleCase(m[1]), author: titleCase(m[2]) } : { name: titleCase(slug.replace(/-\d+$/, '')), author: null };
}

/** Fallback: Decklist aus einem <textarea> der Deckseite (z. B. Export-Feld). */
export function parseListFromPage(html) {
  const lists = [...html.matchAll(/<textarea[^>]*>([\s\S]*?)<\/textarea>/gi)].map((m) => decodeEntities(m[1]));
  return lists.map(parseDecklist).sort((a, b) => b.length - a.length)[0] ?? [];
}

export async function fetchDeck(formatPathName, slug, { format } = {}) {
  const url = `${BASE}/${formatPathName}/${slug}`;
  let cards = [];
  try {
    cards = parseDecklist(await getText(`${url}/txt`));
  } catch { /* Fallback unten */ }
  if (!cards.length) cards = parseListFromPage(await getText(url));
  if (!cards.length) throw new Error(`Keine Decklist für MTGDecks-Deck ${slug} gefunden (Seite evtl. durch Cloudflare geschützt)`);
  const { name, author } = nameFromSlug(slug);
  return {
    source: 'mtgdecks',
    sourceId: slug.match(/-(\d+)$/)?.[1] ?? slug,
    url,
    name,
    author,
    format: format ?? formatPathName.toLowerCase(),
    archetype: name,
    cards,
  };
}

/** Crawlt die neuesten Decklisten eines Formats; `query` filtert nach Deckname. */
export async function crawl({ format = 'modern', query = '', limit = 10, onProgress } = {}) {
  format ||= 'modern';
  const fp = formatPath(format);
  const html = await getText(`${BASE}/${fp}/decklists`);
  let links = parseDeckLinks(html).filter((l) => l.format.toLowerCase() === fp.toLowerCase());
  if (!links.length) throw new Error(`Keine Decks für Format "${format}" bei MTGDecks gefunden (Seite evtl. durch Cloudflare geschützt)`);
  const needle = query.trim().toLowerCase().replace(/\s+/g, '-');
  if (needle) links = links.filter((l) => l.slug.includes(needle));
  const decks = [];
  for (const [i, l] of links.slice(0, limit).entries()) {
    try {
      decks.push(await fetchDeck(l.format, l.slug, { format: String(format).toLowerCase() }));
      onProgress?.(`MTGDecks ${i + 1}/${Math.min(limit, links.length)}: ${l.name}`);
    } catch (err) {
      onProgress?.(`MTGDecks ${l.slug} übersprungen: ${err.message}`);
    }
  }
  return decks;
}

