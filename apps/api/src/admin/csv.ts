// CSV для Excel: разделитель «;» (русская локаль Excel), BOM, чтобы кириллица открылась без настроек.

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  const s =
    v instanceof Date
      ? v.toISOString()
      : typeof v === 'bigint'
        ? v.toString()
        : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v as string | number | boolean);
  // Защита от формул в Excel (=, +, -, @ в начале ячейки из пользовательского текста).
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: object[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const lines = [cols.join(';')];
  for (const r of rows)
    lines.push(cols.map((c) => cell((r as Record<string, unknown>)[c])).join(';'));
  return `﻿${lines.join('\r\n')}\r\n`;
}
