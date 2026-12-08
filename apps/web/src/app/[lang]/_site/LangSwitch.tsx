'use client';

import { LANG_NAMES, LANGS } from '@crevo/shared';
import { switchLang, useLang } from '../../../lib/i18n';

/** Переключатель языка: «Русский · O'zbekcha». Выбор хранится в cookie. */
export function LangSwitch({
  className,
  onDark = false,
}: {
  className?: string;
  /** На тёмном или цветном фоне (боковая панель входа). */
  onDark?: boolean;
}) {
  const lang = useLang();
  const active = onDark ? '#fff' : 'var(--brand)';
  const idle = onDark ? 'rgba(255, 255, 255, 0.75)' : 'var(--muted)';
  return (
    <div
      className={className}
      role="group"
      aria-label="Til / Язык"
      style={{ display: 'flex', gap: 4, fontSize: 13 }}
    >
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => l !== lang && switchLang(l)}
          aria-pressed={l === lang}
          style={{
            border: 0,
            borderRadius: 99,
            padding: '5px 10px',
            font: 'inherit',
            fontWeight: 700,
            cursor: l === lang ? 'default' : 'pointer',
            color: l === lang ? active : idle,
            background:
              l === lang
                ? onDark
                  ? 'rgba(255, 255, 255, 0.18)'
                  : 'color-mix(in srgb, var(--brand) 10%, transparent)'
                : 'transparent',
          }}
        >
          {LANG_NAMES[l]}
        </button>
      ))}
    </div>
  );
}
