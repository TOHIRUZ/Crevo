'use client';

import { useState } from 'react';
import {
  MAX_EMBEDS_PER_POST,
  SLIDE_INTERVAL_SEC,
  embedThumbnailUrl,
  parseEmbedUrl,
  type EmbedInput,
  type EmbedView,
  type ImageLayout,
} from '@crevo/shared';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import s from '../studio.module.css';
import x from './extras.module.css';

/** Ссылка в редакторе: адрес, подпись и разобранный вид (для превью). */
export type EmbedDraft = EmbedInput & { key: string };

export const embedDraftsFrom = (embeds: EmbedView[]): EmbedDraft[] =>
  embeds.map((e) => ({ key: e.id, url: e.url, title: e.title }));

const PROVIDER: Record<string, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  rutube: 'Rutube',
  link: '',
};

/** «YouTube, Vimeo и ссылки»: автор вставляет адрес, видео встраивается в пост. */
export function EmbedsEditor({
  value,
  onChange,
}: {
  value: EmbedDraft[];
  onChange: (next: EmbedDraft[]) => void;
}) {
  const t = useT();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  function add() {
    const parsed = parseEmbedUrl(url);
    if (!parsed) {
      setError(t('Вставьте ссылку, которая начинается с https://'));
      return;
    }
    if (value.some((e) => parseEmbedUrl(e.url)?.url === parsed.url)) {
      setError(t('Эта ссылка уже добавлена.'));
      return;
    }
    setError(null);
    setUrl('');
    onChange([
      ...value,
      {
        key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        url: parsed.url,
        title: '',
      },
    ]);
  }

  const patch = (key: string, p: Partial<EmbedDraft>) =>
    onChange(value.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const move = (i: number, d: number) => {
    const next = [...value];
    const [it] = next.splice(i, 1);
    next.splice(i + d, 0, it);
    onChange(next);
  };

  return (
    <section className={s.section}>
      <h2 className={s.sectionTitle}>{t('YouTube, Vimeo и ссылки')}</h2>
      <span className={f.hint}>
        {t(
          'Видео с YouTube, Vimeo или Rutube встроится в пост и будет играть прямо на Crevo. Другие ссылки (Telegram, статья, магазин) покажутся списком. Видят только те, кому открыт пост.',
        )}
      </span>
      {value.length > 0 && (
        <div className={x.list}>
          {value.map((e, i) => {
            const p = parseEmbedUrl(e.url);
            const thumb = p && embedThumbnailUrl(p);
            const video = p && p.provider !== 'link';
            return (
              <div key={e.key} className={x.item}>
                <div
                  className={x.thumb}
                  data-provider={p?.provider}
                  style={
                    thumb ? { backgroundImage: `url("${thumb}")` } : undefined
                  }
                >
                  {video ? '▶' : '🔗'}
                </div>
                <div className={x.body}>
                  <span className={x.meta}>
                    {video ? PROVIDER[p.provider] : t('Ссылка')}
                    {p?.startSec ? ` · ${t('с {0} с', p.startSec)}` : ''}
                  </span>
                  <a
                    href={e.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={x.url}
                  >
                    {e.url}
                  </a>
                  <input
                    className={f.input}
                    style={{ height: 38 }}
                    placeholder={
                      video
                        ? t('Подпись к видео (необязательно)')
                        : t('Название ссылки, например «Наш Telegram»')
                    }
                    value={e.title ?? ''}
                    maxLength={200}
                    onChange={(ev) => patch(e.key, { title: ev.target.value })}
                  />
                </div>
                <div className={x.tools}>
                  <button
                    type="button"
                    className={s.tool}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label={t('Раньше')}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={s.tool}
                    disabled={i === value.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label={t('Позже')}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={s.tool}
                    onClick={() =>
                      onChange(value.filter((v) => v.key !== e.key))
                    }
                    aria-label={t('Убрать')}
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {value.length < MAX_EMBEDS_PER_POST && (
        <div className={x.add}>
          <input
            className={f.input}
            type="url"
            inputMode="url"
            placeholder="https://youtu.be/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
          <button
            type="button"
            className={s.ghost}
            onClick={add}
            disabled={!url.trim()}
          >
            {t('Добавить')}
          </button>
        </div>
      )}
      {error && <span className={f.error}>{error}</span>}
    </section>
  );
}

/** «Как показать фото»: галерея или слайд-шоу. Только если фото два и больше. */
export function LayoutPicker({
  layout,
  sec,
  hasAudio,
  onLayout,
  onSec,
}: {
  layout: ImageLayout;
  sec: number;
  hasAudio: boolean;
  onLayout: (l: ImageLayout) => void;
  onSec: (s: number) => void;
}) {
  const t = useT();
  const choices: { value: ImageLayout; title: string; hint: string }[] = [
    {
      value: 'gallery',
      title: t('Галерея'),
      hint: t('Зритель листает фото сам'),
    },
    {
      value: 'slideshow',
      title: t('Слайд-шоу'),
      hint: t('Фото сменяются сами, с плавным приближением'),
    },
  ];
  return (
    <section className={s.section}>
      <h2 className={s.sectionTitle}>{t('Как показать фото')}</h2>
      <div className={x.choices2}>
        {choices.map((c) => (
          <label
            key={c.value}
            className={layout === c.value ? s.choiceOn : s.choice}
          >
            <input
              type="radio"
              name="imageLayout"
              value={c.value}
              checked={layout === c.value}
              onChange={() => onLayout(c.value)}
            />
            <strong>{c.title}</strong>
            <span>{c.hint}</span>
          </label>
        ))}
      </div>
      {layout === 'slideshow' && (
        <>
          <label className={x.inline}>
            {t('Каждое фото')}
            <select
              className={s.select}
              value={sec}
              onChange={(e) => onSec(Number(e.target.value))}
            >
              {[3, 5, 8, 12, 20].map((n) =>
                n >= SLIDE_INTERVAL_SEC.min && n <= SLIDE_INTERVAL_SEC.max ? (
                  <option key={n} value={n}>
                    {t('{0} секунд', n)}
                  </option>
                ) : null,
              )}
            </select>
          </label>
          <span className={f.hint}>
            {hasAudio
              ? t(
                  'Музыка: первое аудио поста будет играть фоном (зритель включает звук сам).',
                )
              : t(
                  'Добавьте аудиофайл в пост, и он будет играть фоном как музыка к слайд-шоу.',
                )}
          </span>
        </>
      )}
    </section>
  );
}
