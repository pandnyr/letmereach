import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from '../src/csv.js';
import {
  extractEmails,
  extractLinks,
  extractPhones,
  extractSocials,
  findContactPages,
} from '../src/extract.js';
import { linkedinSearchUrl, opportunitySignals, passesFilters } from '../src/lead.js';
import { slugify } from '../src/util.js';

test('extractEmails: mailto, metin, entity, %40 ve cop filtreleri', () => {
  const html = `
    <a href="mailto:Info@Kafe.com.tr?subject=Merhaba">Mail</a>
    <p>siparis&#64;kafe.com.tr</p>
    <p>destek%40baska.com</p>
    <img src="logo@2x.png"> <span>user@example.com</span>
    <script>"dsn":"abcdef0123456789abcdef0123@o123.ingest.sentry.io"</script>
    <p>x@sentry.wixpress.com</p>`;
  const emails = extractEmails(html, 'https://www.kafe.com.tr/');
  assert.deepEqual(emails.slice(0, 2).sort(), ['info@kafe.com.tr', 'siparis@kafe.com.tr']);
  assert.ok(emails.includes('destek@baska.com'));
  assert.ok(!emails.some((e) => e.includes('example.com')));
  assert.ok(!emails.some((e) => e.endsWith('.png')));
  assert.ok(!emails.some((e) => e.includes('sentry')));
  // site alan adindakiler once gelir
  assert.ok(emails.indexOf('destek@baska.com') > emails.indexOf('info@kafe.com.tr'));
});

test('extractEmails: ayni cagrinin tekrari ayni sonucu verir (global regex durumu yok)', () => {
  const html = '<p>a@firma.com b@firma.com c@firma.com</p>';
  assert.deepEqual(extractEmails(html), extractEmails(html));
  assert.equal(extractEmails(html).length, 3);
});

test('extractPhones: sadece tel: linkleri', () => {
  const html = `<a href="tel:+90 (212) 555 44 33">ara</a><a href='tel:05325554433'>x</a><p>2024 yılı 1234567</p>`;
  assert.deepEqual(extractPhones(html), ['+902125554433', '05325554433']);
});

test('extractLinks + extractSocials', () => {
  const html = `
    <a href="https://www.instagram.com/kafex/?hl=tr">ig</a>
    <a href="https://www.instagram.com/p/abc123/">post</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a>
    <a href="https://facebook.com/kafex">fb</a>
    <a href="https://tr.linkedin.com/company/kafe-x?trk=1">li</a>
    <a href="https://www.linkedin.com/in/ahmet-yilmaz-123/">kisi</a>
    <a href="https://wa.me/905325554433?text=merhaba">wa</a>
    <a href="https://x.com/kafex">x</a>
    <a href="/iletisim">İletişim</a>
    <a href="javascript:void(0)">js</a>`;
  const links = extractLinks(html, 'https://kafex.com/');
  assert.ok(links.includes('https://kafex.com/iletisim'));
  assert.ok(!links.some((l) => l.startsWith('javascript')));
  const s = extractSocials(links);
  assert.equal(s.instagram, 'https://www.instagram.com/kafex');
  assert.equal(s.facebook, 'https://facebook.com/kafex');
  assert.equal(s.linkedin_company, 'https://tr.linkedin.com/company/kafe-x');
  assert.equal(s.linkedin_person, 'https://www.linkedin.com/in/ahmet-yilmaz-123');
  assert.equal(s.whatsapp, 'https://wa.me/905325554433');
  assert.equal(s.twitter, 'https://x.com/kafex');
});

test('findContactPages: ayni domain, iletisim/hakkimizda, limitli', () => {
  const links = [
    'https://kafex.com/hakkimizda',
    'https://kafex.com/iletisim?ref=nav',
    'https://kafex.com/contact',
    'https://kafex.com/about-us',
    'https://baska.com/iletisim',
    'https://kafex.com/blog',
  ];
  const pages = findContactPages(links, 'https://kafex.com/', 3);
  assert.deepEqual(pages, ['https://kafex.com/hakkimizda', 'https://kafex.com/iletisim', 'https://kafex.com/contact']);
});

test('opportunitySignals ve passesFilters', () => {
  const noSite = { website: '', rating: 3.5, review_count: 8, site_status: 'no_website' };
  const r1 = opportunitySignals(noSite);
  assert.deepEqual(r1.signals, ['web_sitesi_yok', 'dusuk_puan', 'az_yorum']);
  assert.equal(r1.score, 6);

  const good = { website: 'https://a.com', rating: 4.8, review_count: 300, site_status: 'ok', instagram: 'x', email: 'a@a.com' };
  assert.deepEqual(opportunitySignals(good).signals, []);

  const lead = { business_status: 'OPERATIONAL', rating: 4.2, review_count: 15, website: '' };
  assert.equal(passesFilters(lead, { minRating: 4 }), true);
  assert.equal(passesFilters(lead, { minReviews: 20 }), false);
  assert.equal(passesFilters(lead, { website: 'required' }), false);
  assert.equal(passesFilters(lead, { website: 'none' }), true);
  assert.equal(passesFilters({ ...lead, business_status: 'CLOSED_PERMANENTLY' }, {}), false);
  assert.equal(passesFilters({ ...lead, business_status: 'CLOSED_PERMANENTLY' }, { onlyOperational: false }), true);
});

test('linkedinSearchUrl', () => {
  const u = new URL(linkedinSearchUrl('Kafe X', 'İstanbul'));
  assert.equal(u.hostname, 'www.google.com');
  const q = u.searchParams.get('q');
  assert.ok(q.startsWith('site:linkedin.com/in '));
  assert.ok(q.includes('"Kafe X"'));
  assert.ok(q.endsWith('İstanbul'));
  assert.equal(linkedinSearchUrl(''), '');
});

test('toCsv: BOM, kacis, formul korumasi, telefon dokunulmaz', () => {
  const csv = toCsv(
    [{ a: 'Ali, "Veli"', b: '=HYPERLINK("x")', c: '+90 532 555 44 33', d: ['x', 'y'], e: -3 }],
    ['a', 'b', 'c', 'd', 'e'],
  );
  assert.ok(csv.startsWith('﻿a,b,c,d,e\r\n'));
  const row = csv.split('\r\n')[1];
  assert.equal(row, `"Ali, ""Veli""","'=HYPERLINK(""x"")",+90 532 555 44 33,x | y,-3`);
});

test('slugify Turkce', () => {
  assert.equal(slugify('Çay Bahçesi İstanbul Şişli'), 'cay-bahcesi-istanbul-sisli');
});
