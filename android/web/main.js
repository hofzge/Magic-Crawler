// Einstieg der Android-App: führt die Logik von server.js direkt im Handy aus.
import { DeckApp } from '/src/app.js';
import { SOURCES } from '/src/sources/index.js';

const app = new DeckApp('data');

const routes = [
  ['GET', /^\/sources$/, () => Object.fromEntries(Object.entries(SOURCES).map(([k, v]) => [k, v.label]))],
  ['GET', /^\/decks$/, (_, q) => app.listDecks({ q: q.get('q'), format: q.get('format') })],
  ['GET', /^\/decks\/([\w-]+)$/, ([id]) => app.getDeckWithCards(id)],
  ['DELETE', /^\/decks\/([\w-]+)$/, ([id]) => ({ deleted: app.remove(id) })],
  ['GET', /^\/decks\/([\w-]+)\/similar$/, ([id], q) =>
    app.similar(id, { limit: Number(q.get('limit') ?? 10), sameFormat: q.get('sameFormat') === '1' })],
  ['GET', /^\/diff\/([\w-]+)\/([\w-]+)$/, ([a, b]) => app.diff(a, b)],
  ['POST', /^\/crawl$/, async (_, __, body) =>
    app.crawl(body.source, { query: body.query, format: body.format, limit: Math.min(Number(body.limit) || 10, 50) })],
  ['POST', /^\/import$/, async (_, __, body) =>
    body.url ? app.importUrl(body.url) : [app.importText(body.text ?? '', body)]],
];

// Gleiche Schnittstelle wie der Webserver, nur ohne HTTP.
window.MobileApi = async (pathWithQuery, { method = 'GET', body } = {}) => {
  const url = new URL(pathWithQuery, 'http://local');
  for (const [m, re, handler] of routes) {
    const match = url.pathname.match(re);
    if (match && m === method) {
      // Kopie, damit die Oberfläche nicht direkt im gespeicherten Objekt herumschreibt
      return structuredClone(await handler(match.slice(1), url.searchParams, body ?? {}));
    }
  }
  throw new Error('Unbekannter Endpunkt');
};

// Handy-Layout: Crawl/Import-Bereich ein- und ausklappbar, Status immer sichtbar.
const aside = document.querySelector('aside');
const status = document.querySelector('#status');
document.querySelector('.layout').prepend(status);
const toggle = document.createElement('button');
toggle.id = 'aside-toggle';
toggle.type = 'button';
toggle.textContent = 'Decks holen';
toggle.addEventListener('click', () => aside.classList.toggle('open'));
document.querySelector('header').append(toggle);
for (const form of aside.querySelectorAll('form')) {
  form.addEventListener('submit', () => aside.classList.remove('open'));
}

await import('/app.js');
