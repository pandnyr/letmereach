#!/usr/bin/env node
// letmereach: Google Maps'ten isletme/musteri bulma CLI'i.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { enrichWebsite } from './enrich.js';
import { toCsv } from './csv.js';
import { OUTPUT_COLUMNS, linkedinSearchUrl, normalizePlace, opportunitySignals, passesFilters } from './lead.js';
import { MAX_RESULTS_PER_QUERY, MODES, estimateRequests, searchText } from './places.js';
import { SeenStore, loadEnv, mapPool, slugify } from './util.js';

const HELP = `letmereach - Google Maps'ten isletme / musteri bulma

KULLANIM
  letmereach search "<sorgu>" [sorgu2 ...] [secenekler]
  letmereach run <kampanya.json> [secenekler]

ORNEKLER
  letmereach search "kafe" --city İstanbul --areas "Kadıköy,Beşiktaş,Şişli"
  letmereach search "dental clinic" --city London --lang en --region GB --max 40
  letmereach search "kuaför" --city Ankara --website none      (sitesi olmayanlar)
  letmereach run campaigns/ornek-kafeler.json --dry-run

SECENEKLER
  --city <sehir>           Sorguya eklenecek sehir
  --areas <a,b,c>          Ilce/semt listesi. Her biri ayri sorgu olur (60 sonuc limitini asmak icin)
  --max <n>                Sorgu basina en fazla sonuc (1-60, varsayilan 60)
  --mode full|lite         full: web/telefon/puan dahil (varsayilan). lite: daha ucuz, sadece isim/adres/link
  --no-enrich              Web sitelerini ziyaret etme (e-posta/sosyal medya cikarma kapali)
  --min-rating <x>         En dusuk Google puani
  --max-rating <x>         En yuksek Google puani (ornek: itibar yonetimi icin 3.9)
  --min-reviews <n>        En az yorum sayisi
  --max-reviews <n>        En fazla yorum sayisi
  --website required|none|any   Sadece sitesi olanlar / olmayanlar / hepsi (varsayilan any)
  --type <tur>             Google place type (ornek: cafe, gym, restaurant). Sonuclari o ture yonlendirir
  --strict-type            --type ile sadece o turdekileri getir
  --include-closed         Kapali isletmeleri de dahil et
  --skip-seen              Daha onceki calismalarda bulunanlari atla (data/seen.json)
  --sort score|rating|reviews|none   Siralama (varsayilan score = firsat puani)
  --lang <kod>             Sonuc dili (varsayilan tr)
  --region <kod>           Ulke kodu (varsayilan TR)
  --concurrency <n>        Ayni anda ziyaret edilecek site sayisi (varsayilan 5)
  --out <klasor>           Cikti klasoru (varsayilan output)
  --dry-run                API'ye istek atmadan plani ve tahmini istek sayisini goster
  --yes                    Onay sormadan calistir
  -h, --help               Bu yardim
`;

const OPTIONS = {
  city: { type: 'string' },
  areas: { type: 'string' },
  max: { type: 'string' },
  mode: { type: 'string' },
  'no-enrich': { type: 'boolean' },
  'min-rating': { type: 'string' },
  'max-rating': { type: 'string' },
  'min-reviews': { type: 'string' },
  'max-reviews': { type: 'string' },
  website: { type: 'string' },
  type: { type: 'string' },
  'strict-type': { type: 'boolean' },
  'include-closed': { type: 'boolean' },
  'skip-seen': { type: 'boolean' },
  sort: { type: 'string' },
  lang: { type: 'string' },
  region: { type: 'string' },
  concurrency: { type: 'string' },
  out: { type: 'string' },
  'dry-run': { type: 'boolean' },
  yes: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

const log = (...a) => console.error(...a);
const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

function fail(msg) {
  log(`\nHata: ${msg}\n`);
  process.exit(1);
}

/** CLI bayraklari ve (varsa) kampanya dosyasini tek bir yapilandirmaya birlestirir. */
export function buildConfig(command, positionals, flags, campaign = {}) {
  const f = campaign.filters || {};
  const cfg = {
    name: campaign.name || '',
    queries: command === 'search' ? positionals : campaign.queries || [],
    city: flags.city ?? campaign.city ?? '',
    areas: flags.areas ? flags.areas.split(',').map((s) => s.trim()).filter(Boolean) : campaign.areas || [],
    maxPerQuery: num(flags.max) ?? campaign.maxPerQuery ?? MAX_RESULTS_PER_QUERY,
    mode: flags.mode ?? campaign.mode ?? 'full',
    enrich: flags['no-enrich'] ? false : campaign.enrich ?? true,
    type: flags.type ?? campaign.type,
    strictType: flags['strict-type'] ?? campaign.strictType ?? false,
    filters: {
      minRating: num(flags['min-rating']) ?? f.minRating,
      maxRating: num(flags['max-rating']) ?? f.maxRating,
      minReviews: num(flags['min-reviews']) ?? f.minReviews,
      maxReviews: num(flags['max-reviews']) ?? f.maxReviews,
      website: flags.website ?? f.website ?? 'any',
      onlyOperational: flags['include-closed'] ? false : f.onlyOperational ?? true,
    },
    skipSeen: flags['skip-seen'] ?? campaign.skipSeen ?? false,
    sort: flags.sort ?? campaign.sort ?? 'score',
    language: flags.lang ?? campaign.language ?? process.env.LETMEREACH_LANGUAGE ?? 'tr',
    region: flags.region ?? campaign.region ?? process.env.LETMEREACH_REGION ?? 'TR',
    concurrency: num(flags.concurrency) ?? campaign.concurrency ?? 5,
    outDir: flags.out ?? campaign.outDir ?? 'output',
  };

  if (!cfg.queries.length) throw new Error('En az bir sorgu gerekli. Ornek: letmereach search "kafe" --city İstanbul');
  if (!MODES[cfg.mode]) throw new Error(`--mode full ya da lite olmali (verilen: ${cfg.mode})`);
  if (!['any', 'required', 'none'].includes(cfg.filters.website)) throw new Error('--website any | required | none olmali');
  if (!['score', 'rating', 'reviews', 'none'].includes(cfg.sort)) throw new Error('--sort score | rating | reviews | none olmali');
  if (!(cfg.maxPerQuery >= 1 && cfg.maxPerQuery <= MAX_RESULTS_PER_QUERY)) throw new Error('--max 1 ile 60 arasinda olmali');
  if (cfg.mode === 'lite') {
    if (cfg.enrich) cfg.enrich = false; // lite modda web sitesi alani yok
    const f2 = cfg.filters;
    if (f2.minRating || f2.maxRating || f2.minReviews || f2.maxReviews || f2.website !== 'any') {
      throw new Error('Puan/yorum/website filtreleri sadece --mode full ile calisir.');
    }
  }
  return cfg;
}

export function buildTextQueries(cfg) {
  const areas = cfg.areas.length ? cfg.areas : [null];
  const out = [];
  for (const q of cfg.queries) {
    for (const area of areas) out.push([q, area, cfg.city].filter(Boolean).join(' '));
  }
  return [...new Set(out)];
}

function printPlan(cfg, textQueries) {
  const m = MODES[cfg.mode];
  const est = estimateRequests(textQueries.length, cfg.maxPerQuery);
  log(`\nPlan${cfg.name ? ` (${cfg.name})` : ''}:`);
  log(`  Sorgu sayisi : ${textQueries.length}`);
  for (const q of textQueries.slice(0, 8)) log(`    - ${q}`);
  if (textQueries.length > 8) log(`    ... +${textQueries.length - 8} sorgu`);
  log(`  Sorgu basina : en fazla ${cfg.maxPerQuery} sonuc`);
  log(`  Mod          : ${cfg.mode} -> Google SKU: ${m.sku}`);
  log(`  Tahmini istek: en fazla ${est} (her sayfa = 20 sonuc = 1 istek)`);
  log(`  Ucretsiz kota: ayda ${m.freePerMonth.toLocaleString('tr-TR')} istek, sonrasi 1.000 istek basi ~$${m.usdPer1000}`);
  log(`  Site taramasi: ${cfg.enrich ? 'acik (e-posta, sosyal medya, LinkedIn)' : 'kapali'}`);
  return est;
}

async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(question);
  rl.close();
  return /^(e|evet|y|yes)$/i.test(answer.trim());
}

function sortLeads(leads, sort) {
  const n = (v) => (v === '' ? -1 : v);
  if (sort === 'score') leads.sort((a, b) => n(b.opportunity_score) - n(a.opportunity_score));
  if (sort === 'rating') leads.sort((a, b) => n(b.rating) - n(a.rating));
  if (sort === 'reviews') leads.sort((a, b) => n(b.review_count) - n(a.review_count));
  return leads;
}

export async function run(cfg, { apiKey, dryRun = false, yes = false, fetchImpl = fetch, dataDir = 'data' } = {}) {
  const textQueries = buildTextQueries(cfg);
  const est = printPlan(cfg, textQueries);
  if (dryRun) {
    log('\n--dry-run: API istegi atilmadi.\n');
    return { leads: [], requests: 0, dryRun: true };
  }
  if (!apiKey) {
    throw new Error('GOOGLE_MAPS_API_KEY bulunamadi. .env.example dosyasini .env olarak kopyalayip anahtarini yaz.');
  }
  if (est > 30 && !yes) {
    const ok = await confirm(`\n${est} istege kadar harcanabilir. Devam edilsin mi? (e/h) `);
    if (!ok) {
      log('Iptal edildi. Onay sormadan calistirmak icin --yes ekle.');
      return { leads: [], requests: 0, cancelled: true };
    }
  }

  // 1) Arama
  const byId = new Map();
  let requests = 0;
  for (const [i, q] of textQueries.entries()) {
    log(`[${i + 1}/${textQueries.length}] Araniyor: ${q}`);
    const { places, requests: r } = await searchText({
      apiKey,
      textQuery: q,
      mode: cfg.mode,
      maxResults: cfg.maxPerQuery,
      languageCode: cfg.language,
      regionCode: cfg.region,
      includedType: cfg.type,
      strictTypeFiltering: cfg.strictType,
      fetchImpl,
    });
    requests += r;
    let added = 0;
    for (const p of places) {
      if (p.id && !byId.has(p.id)) {
        byId.set(p.id, normalizePlace(p, { query: q }));
        added++;
      }
    }
    log(`    ${places.length} sonuc, ${added} yeni`);
  }

  // 2) Filtre + daha once gorulenler
  const seen = new SeenStore(join(dataDir, 'seen.json'));
  let leads = [...byId.values()].filter((l) => passesFilters(l, cfg.filters));
  const afterFilter = leads.length;
  if (cfg.skipSeen) leads = leads.filter((l) => !seen.has(l.place_id));
  log(`\nToplam ${byId.size} benzersiz isletme, filtre sonrasi ${afterFilter}${cfg.skipSeen ? `, yeni olan ${leads.length}` : ''}.`);

  // 3) Web sitesi taramasi
  const toEnrich = cfg.enrich ? leads.filter((l) => l.website) : [];
  if (toEnrich.length) log(`${toEnrich.length} web sitesi taraniyor...`);
  let done = 0;
  const enrichMap = new Map();
  await mapPool(toEnrich, cfg.concurrency, async (lead) => {
    const r = await enrichWebsite(lead.website, { fetchImpl });
    enrichMap.set(lead.place_id, r);
    done++;
    if (done % 10 === 0 || done === toEnrich.length) log(`    ${done}/${toEnrich.length}`);
  });

  // 4) Satirlari tamamla
  const now = new Date().toISOString();
  for (const lead of leads) {
    const e = enrichMap.get(lead.place_id);
    const s = e?.socials || {};
    Object.assign(lead, {
      site_status: !lead.website ? (cfg.mode === 'lite' ? 'not_checked' : 'no_website') : e ? e.site_status : 'not_checked',
      email: e?.emails[0] || '',
      all_emails: e?.emails || [],
      site_phones: e?.phones || [],
      whatsapp: s.whatsapp || '',
      instagram: s.instagram || '',
      facebook: s.facebook || '',
      linkedin_company: s.linkedin_company || '',
      linkedin_person: s.linkedin_person || '',
      twitter: s.twitter || '',
      tiktok: s.tiktok || '',
      youtube: s.youtube || '',
      linkedin_search: linkedinSearchUrl(lead.name, cfg.city),
      found_at: now,
    });
    if (cfg.mode === 'full') {
      const { signals, score } = opportunitySignals(lead);
      lead.opportunity_signals = signals;
      lead.opportunity_score = score;
    } else {
      lead.opportunity_signals = [];
      lead.opportunity_score = '';
    }
    seen.add(lead.place_id, { name: lead.name, first_seen: now });
  }
  sortLeads(leads, cfg.sort);
  seen.save();

  return { leads, requests };
}

export function writeOutputs(leads, cfg) {
  mkdirSync(cfg.outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const base = `${slugify(cfg.name || cfg.queries.join(' '))}-${stamp}`;
  const csvPath = resolve(cfg.outDir, `${base}.csv`);
  const jsonPath = resolve(cfg.outDir, `${base}.json`);
  writeFileSync(csvPath, toCsv(leads, OUTPUT_COLUMNS));
  writeFileSync(jsonPath, JSON.stringify(leads, null, 2));
  return { csvPath, jsonPath };
}

function summary(leads, requests, paths) {
  const c = (fn) => leads.filter(fn).length;
  log('\nOzet');
  log(`  Isletme            : ${leads.length}`);
  log(`  Telefonu olan      : ${c((l) => l.phone)}`);
  log(`  Web sitesi olan    : ${c((l) => l.website)}`);
  log(`  E-posta bulunan    : ${c((l) => l.email)}`);
  log(`  Instagram bulunan  : ${c((l) => l.instagram)}`);
  log(`  LinkedIn (sirket)  : ${c((l) => l.linkedin_company)}`);
  log(`  Harcanan istek     : ${requests}`);
  if (paths) {
    log(`\n  CSV : ${paths.csvPath}`);
    log(`  JSON: ${paths.jsonPath}\n`);
  }
}

async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (e) {
    fail(`${e.message}\n\n${HELP}`);
  }
  const { values: flags, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (flags.help || !command || command === 'help') {
    console.log(HELP);
    return;
  }

  loadEnv();
  let campaign = {};
  if (command === 'run') {
    if (!rest[0]) fail('Kampanya dosyasi gerekli: letmereach run campaigns/ornek.json');
    try {
      campaign = JSON.parse(readFileSync(rest[0], 'utf8'));
    } catch (e) {
      fail(`Kampanya dosyasi okunamadi: ${e.message}`);
    }
  } else if (command !== 'search') {
    fail(`Bilinmeyen komut: ${command}\n\n${HELP}`);
  }

  let cfg;
  try {
    cfg = buildConfig(command, rest, flags, campaign);
  } catch (e) {
    fail(e.message);
  }

  try {
    const result = await run(cfg, {
      apiKey: process.env.GOOGLE_MAPS_API_KEY,
      dryRun: flags['dry-run'],
      yes: flags.yes,
    });
    if (result.dryRun || result.cancelled) return;
    const paths = writeOutputs(result.leads, cfg);
    summary(result.leads, result.requests, paths);
  } catch (e) {
    fail(e.message);
  }
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isDirectRun()) main(process.argv.slice(2));
