// Places sonucunu duz bir lead satirina cevirir, LinkedIn arama linki ve firsat sinyallerini ekler.
import { hostOf } from './extract.js';

export function normalizePlace(place, { query = '' } = {}) {
  return {
    place_id: place.id || '',
    name: place.displayName?.text || '',
    category: place.primaryTypeDisplayName?.text || (place.types || [])[0] || '',
    address: place.formattedAddress || '',
    phone: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
    phone_international: place.internationalPhoneNumber || '',
    website: place.websiteUri || '',
    rating: typeof place.rating === 'number' ? place.rating : '',
    review_count: typeof place.userRatingCount === 'number' ? place.userRatingCount : '',
    business_status: place.businessStatus || '',
    maps_url: place.googleMapsUri || '',
    lat: place.location?.latitude ?? '',
    lng: place.location?.longitude ?? '',
    query,
  };
}

/** LinkedIn'e dokunmadan, karar vericiyi bulmak icin hazir Google arama linki. */
export function linkedinSearchUrl(name, city = '') {
  if (!name) return '';
  const roles = '(owner OR founder OR CEO OR "kurucu" OR "sahibi" OR "genel müdür")';
  const cleanName = String(name).replace(/["“”]/g, '').trim();
  const q = `site:linkedin.com/in ${roles} "${cleanName}"${city ? ` ${city}` : ''}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

/**
 * Satis firsati sinyalleri. Ornegin web ajansi icin "web sitesi yok" iyi bir firsattir,
 * itibar yonetimi icin "dusuk puan" iyi bir firsattir. Puan sadece siralama icindir.
 */
export function opportunitySignals(lead) {
  const signals = [];
  if (!lead.website) signals.push('web_sitesi_yok');
  else if (/^http:\/\//i.test(lead.website)) signals.push('https_yok');
  if (lead.website && lead.site_status && lead.site_status !== 'ok' && lead.site_status !== 'not_checked') {
    signals.push('site_acilmiyor');
  }
  if (lead.rating !== '' && lead.rating < 4.0) signals.push('dusuk_puan');
  if (lead.review_count !== '' && lead.review_count < 20) signals.push('az_yorum');
  if (lead.website && lead.site_status === 'ok') {
    if (!lead.instagram) signals.push('instagram_yok');
    if (!lead.email) signals.push('email_bulunamadi');
  }
  if (lead.website && /(wixsite|business\.site|blogspot|wordpress\.com|weebly)/i.test(hostOf(lead.website))) {
    signals.push('ucretsiz_site_altyapisi');
  }
  const weights = {
    web_sitesi_yok: 3,
    site_acilmiyor: 3,
    https_yok: 1,
    dusuk_puan: 2,
    az_yorum: 1,
    instagram_yok: 1,
    email_bulunamadi: 0,
    ucretsiz_site_altyapisi: 2,
  };
  const score = signals.reduce((s, k) => s + (weights[k] ?? 0), 0);
  return { signals, score };
}

export function passesFilters(lead, f = {}) {
  if (f.onlyOperational !== false && lead.business_status && lead.business_status !== 'OPERATIONAL') return false;
  if (typeof f.minRating === 'number' && lead.rating !== '' && lead.rating < f.minRating) return false;
  if (typeof f.maxRating === 'number' && lead.rating !== '' && lead.rating > f.maxRating) return false;
  if (typeof f.minReviews === 'number' && (lead.review_count === '' || lead.review_count < f.minReviews)) return false;
  if (typeof f.maxReviews === 'number' && lead.review_count !== '' && lead.review_count > f.maxReviews) return false;
  if (f.website === 'required' && !lead.website) return false;
  if (f.website === 'none' && lead.website) return false;
  return true;
}

export const OUTPUT_COLUMNS = [
  'name',
  'category',
  'address',
  'phone',
  'website',
  'email',
  'all_emails',
  'site_phones',
  'whatsapp',
  'instagram',
  'facebook',
  'linkedin_company',
  'linkedin_person',
  'linkedin_search',
  'twitter',
  'tiktok',
  'youtube',
  'rating',
  'review_count',
  'opportunity_score',
  'opportunity_signals',
  'maps_url',
  'site_status',
  'business_status',
  'query',
  'place_id',
  'lat',
  'lng',
  'found_at',
];
