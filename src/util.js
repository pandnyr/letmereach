import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Ayni anda en fazla `limit` is calistirir, sirayi korur. */
export async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

export function slugify(s) {
  const map = { ç: 'c', ğ: 'g', ı: 'i', i̇: 'i', ö: 'o', ş: 's', ü: 'u' };
  return String(s)
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (ch) => map[ch] || ch)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'arama';
}

/** Daha once bulunan place_id'leri hatirlar (data/seen.json). */
export class SeenStore {
  constructor(path) {
    this.path = path;
    this.data = {};
    if (existsSync(path)) {
      try {
        this.data = JSON.parse(readFileSync(path, 'utf8'));
      } catch {
        this.data = {};
      }
    }
  }
  has(id) {
    return Boolean(this.data[id]);
  }
  add(id, info) {
    if (!this.data[id]) this.data[id] = info;
  }
  save() {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(this.data, null, 2));
  }
}

export function loadEnv(path = '.env') {
  if (!existsSync(path)) return;
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(path);
    return;
  }
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
