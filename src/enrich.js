// Isletmenin web sitesini ziyaret edip e-posta, telefon, sosyal medya ve LinkedIn linklerini toplar.
import {
  extractEmails,
  extractLinks,
  extractPhones,
  extractSocials,
  findContactPages,
} from './extract.js';

const UA =
  'Mozilla/5.0 (compatible; letmereach/0.1; +https://github.com/pandnyr/letmereach)';
const MAX_BYTES = 1_500_000;

async function fetchHtml(url, { timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, finalUrl: res.url || url, html: '' };
    const type = res.headers.get('content-type') || '';
    if (type && !/html|xml|text\/plain/i.test(type)) {
      return { ok: false, status: res.status, finalUrl: res.url || url, html: '' };
    }
    const reader = res.body?.getReader?.();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (bytes > MAX_BYTES) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
    } else {
      html = (await res.text()).slice(0, MAX_BYTES);
    }
    return { ok: true, status: res.status, finalUrl: res.url || url, html };
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, html: '', error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Bir web sitesini zenginlestirir: ana sayfa + en fazla `maxExtraPages` iletisim/hakkimizda sayfasi.
 */
export async function enrichWebsite(siteUrl, { maxExtraPages = 3, timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const result = {
    site_status: '',
    emails: [],
    phones: [],
    socials: {},
    pages_checked: 0,
  };
  if (!siteUrl || !/^https?:\/\//i.test(siteUrl)) {
    result.site_status = 'no_website';
    return result;
  }

  const home = await fetchHtml(siteUrl, { timeoutMs, fetchImpl });
  result.pages_checked = 1;
  if (!home.ok) {
    result.site_status = home.error === 'timeout' ? 'timeout' : `error_${home.status || 'network'}`;
    return result;
  }
  result.site_status = 'ok';

  const htmls = [home.html];
  const homeLinks = extractLinks(home.html, home.finalUrl);
  let allLinks = [...homeLinks];

  let extra = findContactPages(homeLinks, home.finalUrl, maxExtraPages);
  if (extra.length === 0) {
    // Link bulunamadiysa yaygin yollari dene.
    const base = new URL(home.finalUrl);
    extra = ['/iletisim', '/contact'].map((p) => new URL(p, base).toString()).slice(0, maxExtraPages);
  }

  for (const url of extra) {
    const page = await fetchHtml(url, { timeoutMs, fetchImpl });
    result.pages_checked++;
    if (!page.ok) continue;
    htmls.push(page.html);
    allLinks = allLinks.concat(extractLinks(page.html, page.finalUrl));
  }

  const joined = htmls.join('\n');
  result.emails = extractEmails(joined, home.finalUrl);
  result.phones = extractPhones(joined);
  result.socials = extractSocials(allLinks);
  return result;
}
