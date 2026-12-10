// Excel ve Google Sheets'in Turkce karakterleri dogru acmasi icin BOM'lu UTF-8 CSV.

function cell(value) {
  if (value === null || value === undefined) return '';
  let s = Array.isArray(value) ? value.join(' | ') : String(value);
  // CSV formul enjeksiyonuna karsi (=, +, -, @ ile baslayan metinler). Sayilara ve
  // "+90 532 ..." gibi telefon numaralarina dokunma.
  const phoneLike = /^[+\-]?[\d ()|+\-]+$/.test(s);
  if (typeof value !== 'number' && !phoneLike && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r;]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows, columns) {
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}
