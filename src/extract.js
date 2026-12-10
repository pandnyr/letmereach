// HTML'den iletisim bilgisi cikaran saf fonksiyonlar (ag erisimi yok, test edilebilir).

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g;
const EMAIL_FULL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/;

const JUNK_EMAIL_DOMAINS = [
  'example.com',
  'example.org',
  'domain.com',
  'email.com',
  'yourdomain.com',
  'sentry.io',
  'sentry-next.wixpress.com',
  'wixpress.com',
  'sentry.wixpress.com',
  'mysite.com',
  'site.com',
  'test.com',
];
const JUNK_EMAIL_EXT = /\.(png|jpe?g|gif|webp|svg|css|js|ico|bmp|tiff?|mp4|webm|woff2?)$/i;

export function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function safeDecodeURIComponent(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function isPlausibleEmail(email) {
  const e = email.toLowerCase();
  if (e.length > 80) return false;
  if (JUNK_EMAIL_EXT.test(e)) return false;
  const [local, domain] = e.split('@');
  if (!local || !domain) return false;
  if (JUNK_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return false;
  if (/^(u00|x00)/.test(local)) return false; // kacisli JSON artiklari
  if (/^[0-9a-f]{20,}$/.test(local)) return false; // hash benzeri (sentry vb.)
  return true;
}

/** HTML icindeki e-postalar. Sitenin kendi alan adindakiler basa alinir. */
export function extractEmails(html, siteUrl = '') {
  const text = decodeEntities(safeDecodeURIComponent(String(html).replace(/%40/gi, '@')));
  const found = new Set();
  for (const m of text.matchAll(/mailto:([^"'?>\s]+)/gi)) {
    for (const e of m[1].split(/[,;]/)) found.add(e.trim().toLowerCase());
  }
  for (const m of text.matchAll(EMAIL_RE)) found.add(m[0].toLowerCase());

  const siteHost = hostOf(siteUrl);
  const emails = [...found]
    .map((e) => e.replace(/^[.\-_]+|[.\-_]+$/g, ''))
    .filter((e) => EMAIL_FULL_RE.test(e) && isPlausibleEmail(e));
  const unique = [...new Set(emails)];
  const own = (e) => siteHost && (e.endsWith(`@${siteHost}`) || e.split('@')[1]?.endsWith(`.${siteHost}`));
  return unique.sort((a, b) => Number(own(b)) - Number(own(a)));
}

/** tel: linklerinden telefonlar (metin regex'i cok gurultulu oldugu icin sadece tel:). */
export function extractPhones(html) {
  const out = new Set();
  for (const m of String(html).matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)) {
    const p = safeDecodeURIComponent(m[1]).replace(/[^\d+]/g, '');
    if (p.replace(/\D/g, '').length >= 7) out.add(p);
  }
  return [...out];
}

/** Sayfadaki tum href degerleri (mutlak URL'ye cevrilmis). */
export function extractLinks(html, baseUrl) {
  const out = [];
  for (const m of String(html).matchAll(/href\s*=\s*["']([^"'#][^"']*)["']/gi)) {
    const raw = decodeEntities(m[1].trim());
    if (/^(javascript|mailto|tel|data):/i.test(raw)) continue;
    try {
      out.push(new URL(raw, baseUrl).toString());
    } catch {
      /* gecersiz link */
    }
  }
  return out;
}

const SOCIAL_PATTERNS = {
  instagram: /^https?:\/\/(www\.)?instagram\.com\/(?!p\/|reel\/|explore\/|accounts\/|sharer)([A-Za-z0-9._]+)\/?/i,
  facebook: /^https?:\/\/(www\.|m\.|tr-tr\.)?facebook\.com\/(?!sharer|share\.php|dialog|plugins|tr\/|login)([^?#]+)/i,
  linkedin_company: /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(company|school)\/([^/?#]+)/i,
  linkedin_person: /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#]+)/i,
  twitter: /^https?:\/\/(www\.)?(twitter|x)\.com\/(?!intent|share|home|i\/)([A-Za-z0-9_]{1,15})\/?$/i,
  tiktok: /^https?:\/\/(www\.)?tiktok\.com\/@([^/?#]+)/i,
  youtube: /^https?:\/\/(www\.)?youtube\.com\/(@[^/?#]+|channel\/[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)/i,
};

function cleanUrl(u) {
  try {
    const url = new URL(u);
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return u;
  }
}

/** Sosyal medya + WhatsApp linkleri. Her tur icin ilk bulunan doner. */
export function extractSocials(links) {
  const out = {};
  for (const link of links) {
    for (const [key, re] of Object.entries(SOCIAL_PATTERNS)) {
      if (!out[key] && re.test(link)) out[key] = cleanUrl(link);
    }
    if (!out.whatsapp) {
      const wa =
        link.match(/^https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=|web\.whatsapp\.com\/send\/?\?phone=)\+?(\d{7,15})/i) ||
        null;
      if (wa) out.whatsapp = `https://wa.me/${wa[1]}`;
    }
  }
  return out;
}

const CONTACT_HINT = /(iletisim|ileti%c5%9fim|iletişim|contact|kontakt|hakkimizda|hakkımızda|about|kunye|künye|ekibimiz|team|impressum)/i;

/** Ayni sitedeki iletisim/hakkimizda sayfalarini bulur (en fazla `limit`). */
export function findContactPages(links, siteUrl, limit = 3) {
  const host = hostOf(siteUrl);
  const picked = [];
  for (const l of links) {
    if (hostOf(l) !== host) continue;
    if (!CONTACT_HINT.test(l)) continue;
    const clean = cleanUrl(l);
    if (clean === cleanUrl(siteUrl) || picked.includes(clean)) continue;
    if (/\.(pdf|jpe?g|png|zip|docx?)$/i.test(clean)) continue;
    picked.push(clean);
    if (picked.length >= limit) break;
  }
  return picked;
}
