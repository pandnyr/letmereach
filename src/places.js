// Google Places API (New) - Text Search istemcisi.
// Doküman: https://developers.google.com/maps/documentation/places/web-service/text-search

const DEFAULT_BASE_URL = 'https://places.googleapis.com';

// Pro alanlari: isim, adres, link, tur, durum, konum.
const LITE_FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.googleMapsUri',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.businessStatus',
  'places.location',
  'nextPageToken',
];

// Enterprise alanlari: web sitesi, telefon, puan, yorum sayisi.
const FULL_FIELDS = [
  ...LITE_FIELDS,
  'places.websiteUri',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.rating',
  'places.userRatingCount',
];

export const MODES = {
  // Google fiyat sayfasi (Aralik 2026): Text Search Pro aylik 5.000 ucretsiz istek, sonra 1.000 istek basi 32$.
  lite: { fields: LITE_FIELDS, sku: 'Text Search Pro', freePerMonth: 5000, usdPer1000: 32 },
  // Text Search Enterprise aylik 1.000 ucretsiz istek, sonra 1.000 istek basi 35$.
  full: { fields: FULL_FIELDS, sku: 'Text Search Enterprise', freePerMonth: 1000, usdPer1000: 35 },
};

export const PAGE_SIZE = 20;
export const MAX_RESULTS_PER_QUERY = 60; // API limiti: tum sayfalar toplami en fazla 60

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class PlacesApiError extends Error {
  constructor(message, { status, code, body } = {}) {
    super(message);
    this.name = 'PlacesApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function describeApiError(status, body) {
  const err = body && body.error;
  const apiStatus = err?.status || '';
  const msg = err?.message || `HTTP ${status}`;
  let hint = '';
  if (status === 403 || apiStatus === 'PERMISSION_DENIED') {
    hint =
      ' -> API anahtarini, Places API (New) servisinin acik oldugunu ve projede faturalandirmanin bagli oldugunu kontrol et.';
  } else if (status === 400 && /API key/i.test(msg)) {
    hint = ' -> API anahtari gecersiz gorunuyor. .env icindeki GOOGLE_MAPS_API_KEY degerini kontrol et.';
  } else if (status === 429) {
    hint = ' -> Kota/limit asildi. Biraz bekleyip tekrar dene ya da Cloud Console kotalarina bak.';
  }
  return `${apiStatus ? `${apiStatus}: ` : ''}${msg}${hint}`;
}

/**
 * Tek bir Text Search istegi (1 sayfa). Her cagri Google tarafinda 1 faturalanan istektir.
 */
export async function searchTextPage({
  apiKey,
  textQuery,
  mode = 'full',
  pageToken,
  pageSize = PAGE_SIZE,
  languageCode = 'tr',
  regionCode = 'TR',
  includedType,
  strictTypeFiltering,
  minRating,
  baseUrl = process.env.LETMEREACH_PLACES_BASE_URL || DEFAULT_BASE_URL,
  fetchImpl = fetch,
  retries = 3,
}) {
  if (!apiKey) throw new PlacesApiError('GOOGLE_MAPS_API_KEY eksik.');
  const modeCfg = MODES[mode];
  if (!modeCfg) throw new PlacesApiError(`Bilinmeyen mod: ${mode} (lite | full)`);

  const body = { textQuery, pageSize, languageCode };
  if (regionCode) body.regionCode = regionCode;
  if (includedType) body.includedType = includedType;
  if (strictTypeFiltering) body.strictTypeFiltering = true;
  if (typeof minRating === 'number' && minRating > 0) body.minRating = minRating;
  if (pageToken) body.pageToken = pageToken;

  let attempt = 0;
  for (;;) {
    attempt++;
    let res;
    try {
      res = await fetchImpl(`${baseUrl}/v1/places:searchText`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': modeCfg.fields.join(','),
        },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (attempt <= retries) {
        await sleep(1000 * attempt);
        continue;
      }
      throw new PlacesApiError(`Places API'ye ulasilamadi: ${e.message}`);
    }

    let json = null;
    const text = await res.text();
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = null;
    }

    if (res.ok) return { places: json?.places || [], nextPageToken: json?.nextPageToken || null };

    const retryable = res.status === 429 || res.status >= 500;
    // Yeni uretilen pageToken bazen hemen gecerli olmayabiliyor: bir kez bekleyip tekrar dene.
    const tokenNotReady = res.status === 400 && pageToken && attempt === 1;
    if ((retryable || tokenNotReady) && attempt <= retries) {
      await sleep(tokenNotReady ? 2000 : 1500 * attempt);
      continue;
    }
    throw new PlacesApiError(describeApiError(res.status, json), {
      status: res.status,
      code: json?.error?.status,
      body: json ?? text,
    });
  }
}

/**
 * Bir sorgu icin sayfalari dolasir (en fazla maxResults, ust sinir 60).
 * Donus: { places, requests } -> requests = faturalanan istek sayisi.
 */
export async function searchText(opts) {
  const maxResults = Math.min(Math.max(1, opts.maxResults ?? MAX_RESULTS_PER_QUERY), MAX_RESULTS_PER_QUERY);
  const places = [];
  let pageToken;
  let requests = 0;
  do {
    const remaining = maxResults - places.length;
    const pageSize = Math.min(PAGE_SIZE, remaining);
    const page = await searchTextPage({ ...opts, pageToken, pageSize });
    requests++;
    places.push(...page.places);
    pageToken = page.nextPageToken;
    if (pageToken && places.length < maxResults) await sleep(opts.pageDelayMs ?? 300);
  } while (pageToken && places.length < maxResults);
  return { places: places.slice(0, maxResults), requests };
}

export function estimateRequests(queryCount, maxResults) {
  const perQuery = Math.ceil(Math.min(maxResults, MAX_RESULTS_PER_QUERY) / PAGE_SIZE);
  return queryCount * perQuery;
}
