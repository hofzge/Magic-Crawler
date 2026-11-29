import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as mtgtop8 from '../src/sources/mtgtop8.js';
import * as mtgdecks from '../src/sources/mtgdecks.js';
import { parseDecklist } from '../src/parse.js';

const fixture = (f) => fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

test('MTGTop8: Formatkürzel', () => {
  assert.equal(mtgtop8.formatCode('modern'), 'MO');
  assert.equal(mtgtop8.formatCode('Pauper'), 'PAU');
  assert.equal(mtgtop8.formatCode('cEDH'), 'cEDH');
  assert.equal(mtgtop8.formatCode('LE'), 'LE');
});

test('MTGTop8: Events und Decks', () => {
  assert.deepEqual(mtgtop8.parseEventIds(fixture('mtgtop8-format.html')), ['94360', '94355']);
  const html = fixture('mtgtop8-event.html');
  assert.equal(mtgtop8.parseEventName(html), 'Nationals Italy 2026');
  assert.deepEqual(mtgtop8.parseEventDecks(html), [
    { id: '916231', name: 'Pinnacle Affinity', player: 'Andrea Abbarchi' },
    { id: '916232', name: 'Broodscale Bloodchief', player: 'Decio Sacco' },
  ]);
});

test('MTGTop8: MTGO-Export mit Sideboard-Zeile', () => {
  const cards = parseDecklist('4 Kappa Cannoneer\n4 Urza\'s Saga\nSideboard\n2 Metallic Rebuke\n');
  assert.deepEqual(cards.map((c) => [c.board, c.qty]), [['main', 4], ['main', 4], ['side', 2]]);
});

test('MTGDecks: Deck-Links und Namen', () => {
  assert.equal(mtgdecks.formatPath('modern'), 'Modern');
  assert.equal(mtgdecks.formatPath('duel commander'), 'Duel-Commander');
  assert.deepEqual(mtgdecks.parseDeckLinks(fixture('mtgdecks-list.html')), [
    { format: 'Modern', slug: 'boros-energy-decklist-by-jane-doe-2401234', id: '2401234', name: 'Boros Energy', author: 'Jane Doe' },
    { format: 'Modern', slug: 'ruby-storm-decklist-by-bob-2401200', id: '2401200', name: 'Ruby Storm', author: 'Bob' },
  ]);
  assert.equal(mtgdecks.parseListFromPage('<textarea>4 Lightning Bolt\n\n2 Blood Moon</textarea>').length, 2);
});

test('URL-Erkennung neue Quellen', () => {
  const m = 'https://mtgtop8.com/event?e=94360&d=916231&f=MO'.match(mtgtop8.URL_RE);
  assert.deepEqual([m[1], m[2]], ['94360', '916231']);
  assert.equal('https://mtgtop8.com/event?e=94360&f=MO'.match(mtgtop8.URL_RE)[2], undefined);
  const d = 'https://mtgdecks.net/Modern/boros-energy-decklist-by-jane-doe-2401234'.match(mtgdecks.URL_RE);
  assert.deepEqual([d[1], d[2]], ['Modern', 'boros-energy-decklist-by-jane-doe-2401234']);
});
