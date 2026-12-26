// How old a live cluster's snapshot is, and when Atlas stops calling it live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sinceRead } from '../src/core/util.js';
import { httpSource } from '../src/data/source.js';

const NOW = Date.UTC(2027, 0, 1, 12), min = 6e4;
const live = (minutes, ttlSeconds = 60) => ({ kind: 'live', fetchedAt: new Date(NOW - minutes * min).toISOString(), readAt: NOW - minutes * min, ttlSeconds });

test('the age reads as a person would say it', () => {
  const says = (m) => sinceRead(live(m), NOW).t;
  assert.deepEqual([0, 0.9, 1, 14.5, 61, 60 * 50].map(says), ['just now', 'just now', '1m ago', '14m ago', '1h ago', '2d ago']);
});

test('old: three of the feed\'s own intervals without a new snapshot', () => {
  assert.deepEqual([2.9, 3.1].map((m) => sinceRead(live(m), NOW).old), [false, true]);
  assert.deepEqual([14, 16].map((m) => sinceRead(live(m, 300), NOW).old), [false, true]);      // a feed read every 5 minutes
  assert.equal(sinceRead({ kind: 'sample', fetchedAt: '2020-01-01T00:00:00Z' }, NOW).old, false);      // no feed, so none to stop
});

test('the browser\'s clock does not matter: the age at arrival is what the server\'s own clock says', async () => {
  const held = { fetchedAt: '2027-01-01T12:00:00Z', ttlSeconds: 60, items: [] }, was = globalThis.fetch, got = [];
  globalThis.fetch = async (url) => (/\/cluster/.test(url) ? new Response(JSON.stringify(held), { headers: { Date: 'Fri, 01 Jan 2027 12:00:20 GMT' } }) : new Response('', { status: 503 }));
  try { await httpSource('/api').refresh({ setCluster: (items, source) => got.push(source) }); } finally { globalThis.fetch = was; }
  const s = sinceRead(got[0], Date.now()).s;
  assert.ok(s >= 20 && s < 25, `read ${s} s ago`);
});
