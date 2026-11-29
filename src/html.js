// Kleine Helfer zum Auslesen von HTML-Seiten ohne Abhängigkeiten.

export const decodeEntities = (s) =>
  String(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Text eines HTML-Fragments: Tags entfernen, Entities auflösen, Leerraum zusammenfassen. */
export const textOf = (html) => decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export const unique = (xs) => [...new Set(xs)];

export function pageTitle(html) {
  return textOf(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
}
