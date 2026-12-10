// Uctan uca test: sahte bir Places API + sahte web siteleri sunan yerel sunucu.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { searchText, searchTextPage } from '../src/places.js';

const run = promisify(execFile);
const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const KEY = 'test-key-123';

let server;
let base;
const calls = [];
let tokenFailOnce = true;

function makePlace(i, overrides = {}) {
  return {
    id: `place-${i}`,
    displayName: { text: `Kafe ${i}`, languageCode: 'tr' },
    formattedAddress: `Adres ${i}, İstanbul`,
    googleMapsUri: `https://maps.google.com/?cid=${i}`,
    primaryTypeDisplayName: { text: 'Kafe', languageCode: 'tr' },
    types: ['cafe'],
    businessStatus: 'OPERATIONAL',
    location: { latitude: 41 + i / 1000, longitude: 29 },
    nationalPhoneNumber: `0212 555 00 ${String(i).padStart(2, '0')}`,
    rating: 4.5,
    userRatingCount: 50 + i,
    ...overrides,
  };
}

function placesHandler(req, res, body) {
  const json = JSON.parse(body || '{}');
  calls.push({ headers: req.headers, body: json });
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  if (req.headers['x-goog-api-key'] !== KEY) {
    return send(403, { error: { code: 403, message: 'The provided API key is invalid.', status: 'PERMISSION_DENIED' } });
  }
  if (!req.headers['x-goog-fieldmask']) {
    return send(400, { error: { code: 400, message: 'FieldMask is a required parameter', status: 'INVALID_ARGUMENT' } });
  }
  const q = json.textQuery;
  if (q === 'token-retry') {
    if (!json.pageToken) return send(200, { places: [makePlace(90)], nextPageToken: 'tok' });
    if (tokenFailOnce) {
      tokenFailOnce = false;
      return send(400, { error: { code: 400, message: 'Invalid page token', status: 'INVALID_ARGUMENT' } });
    }
    return send(200, { places: [makePlace(91)] });
  }
  if (q === 'kafe Kadıköy İstanbul') {
    // 3 sayfa: 20 + 20 + 5 = 45 sonuc
    const page = json.pageToken ? Number(json.pageToken.split('-')[1]) : 0;
    const start = page * 20;
    const count = page < 2 ? 20 : 5;
    const places = Array.from({ length: count }, (_, k) => {
      const i = start + k;
      if (i === 0) return makePlace(i, { websiteUri: `${base}/site-a/`, rating: 3.6, userRatingCount: 12 });
      if (i === 1) return makePlace(i, { websiteUri: `${base}/site-b/` });
      if (i === 2) return makePlace(i, { businessStatus: 'CLOSED_PERMANENTLY' });
      return makePlace(i);
    });
    return send(200, { places, ...(page < 2 ? { nextPageToken: `page-${page + 1}` } : {}) });
  }
  if (q === 'kafe Beşiktaş İstanbul') {
    // place-0 ve place-3 tekrar (dedupe edilmeli) + 1 yeni
    return send(200, { places: [makePlace(0, { websiteUri: `${base}/site-a/` }), makePlace(3), makePlace(100)] });
  }
  return send(200, {});
}

const SITE_A_HOME = `<html><body>
  <a href="/site-a/iletisim">İletişim</a>
  <a href="https://www.instagram.com/kafe0/">Instagram</a>
  <a href="https://www.linkedin.com/company/kafe-0/">LinkedIn</a>
</body></html>`;
const SITE_A_CONTACT = `<html><body>
  <a href="mailto:info@127.0.0.1">mail</a>
  <p>siparis@kafe0.com.tr</p>
  <a href="tel:+902125550000">Ara</a>
  <a href="https://wa.me/905320000000">WhatsApp</a>
</body></html>`;

before(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/v1/places:searchText') return placesHandler(req, res, body);
      if (req.url === '/site-a/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(SITE_A_HOME);
      }
      if (req.url === '/site-a/iletisim') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(SITE_A_CONTACT);
      }
      res.writeHead(req.url.startsWith('/site-b') ? 500 : 404);
      res.end('err');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('searchTextPage: header, field mask ve body dogru gider', async () => {
  calls.length = 0;
  await searchTextPage({ apiKey: KEY, textQuery: 'kafe Beşiktaş İstanbul', mode: 'full', baseUrl: base, includedType: 'cafe' });
  const c = calls[0];
  assert.equal(c.headers['x-goog-api-key'], KEY);
  const mask = c.headers['x-goog-fieldmask'].split(',');
  for (const f of ['places.id', 'places.websiteUri', 'places.rating', 'places.userRatingCount', 'nextPageToken']) {
    assert.ok(mask.includes(f), f);
  }
  assert.deepEqual(c.body, {
    textQuery: 'kafe Beşiktaş İstanbul',
    pageSize: 20,
    languageCode: 'tr',
    regionCode: 'TR',
    includedType: 'cafe',
  });
});

test('lite mod Enterprise alanlarini istemez', async () => {
  calls.length = 0;
  await searchTextPage({ apiKey: KEY, textQuery: 'x', mode: 'lite', baseUrl: base });
  const mask = calls[0].headers['x-goog-fieldmask'];
  assert.ok(!mask.includes('websiteUri') && !mask.includes('rating') && !mask.includes('PhoneNumber'));
});

test('searchText: sayfalama, max sinir ve istek sayisi', async () => {
  const all = await searchText({ apiKey: KEY, textQuery: 'kafe Kadıköy İstanbul', baseUrl: base, pageDelayMs: 0 });
  assert.equal(all.places.length, 45);
  assert.equal(all.requests, 3);
  const limited = await searchText({ apiKey: KEY, textQuery: 'kafe Kadıköy İstanbul', baseUrl: base, maxResults: 25, pageDelayMs: 0 });
  assert.equal(limited.places.length, 25);
  assert.equal(limited.requests, 2);
});

test('pageToken hazir degilse bir kez bekleyip tekrar dener', async () => {
  const r = await searchText({ apiKey: KEY, textQuery: 'token-retry', baseUrl: base, pageDelayMs: 0 });
  assert.deepEqual(r.places.map((p) => p.id), ['place-90', 'place-91']);
});

test('gecersiz anahtar anlasilir hata verir', async () => {
  await assert.rejects(
    searchTextPage({ apiKey: 'yanlis', textQuery: 'x', baseUrl: base, retries: 0 }),
    (e) => e.status === 403 && /PERMISSION_DENIED/.test(e.message) && /Places API \(New\)/.test(e.message),
  );
});

test('CLI uctan uca: arama, dedupe, filtre, site taramasi, CSV/JSON', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'letmereach-'));
  const { stderr } = await run(
    process.execPath,
    [CLI, 'search', 'kafe', '--city', 'İstanbul', '--areas', 'Kadıköy,Beşiktaş', '--yes', '--concurrency', '2'],
    { cwd: dir, env: { ...process.env, GOOGLE_MAPS_API_KEY: KEY, LETMEREACH_PLACES_BASE_URL: base } },
  );
  assert.match(stderr, /Toplam 46 benzersiz isletme, filtre sonrasi 45/);
  assert.match(stderr, /Harcanan istek\s+: 4/);

  const files = readdirSync(join(dir, 'output'));
  const csvFile = files.find((f) => f.endsWith('.csv'));
  const jsonFile = files.find((f) => f.endsWith('.json'));
  assert.ok(csvFile.startsWith('kafe-'));
  const leads = JSON.parse(readFileSync(join(dir, 'output', jsonFile), 'utf8'));
  assert.equal(leads.length, 45);
  assert.ok(!leads.some((l) => l.place_id === 'place-2'), 'kapali isletme elenmeli');

  const a = leads.find((l) => l.place_id === 'place-0');
  assert.equal(a.site_status, 'ok');
  assert.equal(a.email, 'siparis@kafe0.com.tr');
  assert.equal(a.instagram, 'https://www.instagram.com/kafe0');
  assert.equal(a.linkedin_company, 'https://www.linkedin.com/company/kafe-0');
  assert.equal(a.whatsapp, 'https://wa.me/905320000000');
  assert.deepEqual(a.site_phones, ['+902125550000']);
  assert.ok(a.opportunity_signals.includes('dusuk_puan'));
  assert.equal(a.query, 'kafe Kadıköy İstanbul');

  const b = leads.find((l) => l.place_id === 'place-1');
  assert.equal(b.site_status, 'error_500');
  assert.ok(b.opportunity_signals.includes('site_acilmiyor'));

  const noSite = leads.find((l) => l.place_id === 'place-5');
  assert.equal(noSite.site_status, 'no_website');
  assert.ok(noSite.opportunity_signals.includes('web_sitesi_yok'));
  assert.ok(noSite.linkedin_search.startsWith('https://www.google.com/search?q='));

  // firsat puanina gore sirali
  for (let i = 1; i < leads.length; i++) assert.ok(leads[i - 1].opportunity_score >= leads[i].opportunity_score);

  const csv = readFileSync(join(dir, 'output', csvFile), 'utf8');
  assert.ok(csv.startsWith('﻿name,category,address,phone,website,email'));
  assert.equal(csv.trim().split('\r\n').length, 46); // baslik + 45 satir

  // --skip-seen: ikinci calismada hepsi daha once goruldu
  const second = await run(
    process.execPath,
    [CLI, 'search', 'kafe', '--city', 'İstanbul', '--areas', 'Beşiktaş', '--skip-seen', '--no-enrich', '--yes'],
    { cwd: dir, env: { ...process.env, GOOGLE_MAPS_API_KEY: KEY, LETMEREACH_PLACES_BASE_URL: base } },
  );
  assert.match(second.stderr, /yeni olan 0/);
});

test('CLI --dry-run istek atmaz, anahtar istemez', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'letmereach-'));
  calls.length = 0;
  const { stderr } = await run(
    process.execPath,
    [CLI, 'run', fileURLToPath(new URL('../campaigns/ornek-kafeler.json', import.meta.url)), '--dry-run'],
    { cwd: dir, env: { ...process.env, GOOGLE_MAPS_API_KEY: '', LETMEREACH_PLACES_BASE_URL: base } },
  );
  assert.equal(calls.length, 0);
  assert.match(stderr, /Sorgu sayisi : 10/);
  assert.match(stderr, /Tahmini istek: en fazla 30/);
  assert.match(stderr, /Text Search Enterprise/);
});

test('CLI anahtar yoksa anlasilir hata', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'letmereach-'));
  await assert.rejects(
    run(process.execPath, [CLI, 'search', 'kuaför', '--city', 'Ankara', '--yes'], {
      cwd: dir,
      env: { ...process.env, GOOGLE_MAPS_API_KEY: '' },
    }),
    (e) => /GOOGLE_MAPS_API_KEY bulunamadi/.test(e.stderr),
  );
});

test('CLI lite modda puan filtresi reddedilir', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'letmereach-'));
  await assert.rejects(
    run(process.execPath, [CLI, 'search', 'kuaför', '--mode', 'lite', '--min-rating', '4'], { cwd: dir }),
    (e) => /sadece --mode full/.test(e.stderr),
  );
});
