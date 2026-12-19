'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MAX_ONE_OFF_TIYIN,
  MEDIA_LIMITS,
  MIN_ONE_OFF_TIYIN,
  type CourseAccess,
  type CourseDetail,
} from '@crevo/shared';
import { api, errorText, formatSum } from '../../../../lib/api';
import { intlLocale, useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { formatDuration } from '../../_watch/format';
import { coursePath, lessonsText } from '../../_course/format';
import { parseSum } from '../earnings/status';
import { CoursePolls } from '../../_course/CoursePolls';
import s from '../studio.module.css';
import { useUploads } from './useUploads';

type Tier = {
  id: string;
  title: string;
  level: number;
  priceMonthlyTiyin: number;
};

const courseErrors: Record<string, string> = {
  course_empty: 'Добавьте хотя бы один урок, потом публикуйте.',
  course_has_students:
    'Курс уже купили: его нельзя удалить или спрятать. Можно убрать цену, чтобы новые ученики не покупали.',
};

/** Ключ пересоздаёт редактор при смене курса (Next сохраняет состояние страниц). */
export function CourseEditor() {
  const id = useSearchParams().get('id');
  return <Editor key={id ?? 'new'} courseId={id} />;
}

function Editor({ courseId }: { courseId: string | null }) {
  const t = useT();
  const router = useRouter();
  const { me, error: meError } = useMe(
    courseId ? `/studio/course?id=${courseId}` : '/studio/course',
  );
  const handle = me?.creatorProfile?.handle;
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [access, setAccess] = useState<CourseAccess>('paid');
  const [minTierId, setMinTierId] = useState('');
  const [sell, setSell] = useState(true);
  const [price, setPrice] = useState('');
  const cover = useUploads();
  const coverInput = useRef<HTMLInputElement>(null);
  const [newModule, setNewModule] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);

  const fail = (err: unknown) => {
    const code = (err as { code?: string }).code;
    setError(
      code && courseErrors[code] ? t(courseErrors[code]) : errorText(err),
    );
  };

  useEffect(() => {
    if (!handle) return;
    api<{ tiers: Tier[] }>(`/creators/${handle}`)
      .then((p) => {
        setTiers(p.tiers);
        setMinTierId((cur) => cur || p.tiers[0]?.id || '');
      })
      .catch(() => setTiers([]));
  }, [handle]);

  useEffect(() => {
    if (!courseId || !handle) return;
    api<CourseDetail>(`/courses/${courseId}`, { auth: true })
      .then((c) => {
        if (c.creatorId !== me?.creatorProfile?.id)
          throw new Error('not_owner');
        setCourse(c);
        setTitle(c.title);
        setDescription(c.description);
        setAccess(c.access);
        if (c.minTier) setMinTierId(c.minTier.id);
        setSell(Boolean(c.priceTiyin));
        setPrice(c.priceTiyin ? String(c.priceTiyin / 100) : '');
        cover.load(c.cover ? [c.cover] : []);
      })
      .catch(setLoadError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, handle]);

  const coverItem = cover.items[0];

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    let priceTiyin: number | null = null;
    if (access === 'paid' || (access !== 'free' && sell)) {
      priceTiyin = parseSum(price);
      if (
        !priceTiyin ||
        priceTiyin < MIN_ONE_OFF_TIYIN ||
        priceTiyin > MAX_ONE_OFF_TIYIN
      )
        return setError(
          t(
            'Цена курса: от {0} до {1}.',
            formatSum(MIN_ONE_OFF_TIYIN),
            formatSum(MAX_ONE_OFF_TIYIN),
          ),
        );
    }
    const body = {
      title,
      description,
      access,
      minTierId: access === 'tier' ? minTierId : null,
      priceTiyin,
      coverMediaId:
        coverItem?.media && !coverItem.error ? coverItem.media.id : null,
    };
    setBusy(true);
    try {
      if (courseId) {
        const c = await api<CourseDetail>(`/courses/${courseId}`, {
          method: 'PATCH',
          body,
          auth: true,
        });
        setCourse(c);
        cover.markSaved();
        setSaved(true);
      } else {
        const c = await api<CourseDetail>('/courses', { body, auth: true });
        cover.markSaved();
        router.replace(`/studio/course?id=${c.id}`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  /** Изменение оглавления или статуса: ответ сервера заменяет курс целиком. */
  async function mutate(path: string, method: string, body?: object) {
    setError(null);
    setBusy(true);
    try {
      const c = await api<CourseDetail | null>(path, {
        method,
        body,
        auth: true,
      });
      if (c) setCourse(c);
      else if (courseId)
        setCourse(
          await api<CourseDetail>(`/courses/${courseId}`, { auth: true }),
        );
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  /** Сдвиг модуля или урока; урок с края модуля переезжает в соседний модуль. */
  function outlineAfter(
    kind: 'module' | 'lesson',
    mi: number,
    li: number,
    delta: number,
  ) {
    const mods = course!.modules.map((m) => ({
      id: m.id,
      lessonIds: m.lessons.map((l) => l.id),
    }));
    if (kind === 'module') {
      const [m] = mods.splice(mi, 1);
      mods.splice(mi + delta, 0, m);
    } else {
      const list = mods[mi].lessonIds;
      const [id] = list.splice(li, 1);
      const to = li + delta;
      if (to < 0) mods[mi - 1].lessonIds.push(id);
      else if (to > list.length) mods[mi + 1].lessonIds.unshift(id);
      else list.splice(to, 0, id);
    }
    return { modules: mods };
  }

  async function removeCourse() {
    if (
      !courseId ||
      !window.confirm(t('Удалить курс со всеми уроками и файлами?'))
    )
      return;
    setBusy(true);
    try {
      await api(`/courses/${courseId}`, { method: 'DELETE', auth: true });
      router.push('/studio/courses');
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  if (meError || loadError)
    return (
      <div className={f.error}>
        {loadError instanceof Error && loadError.message === 'not_owner'
          ? t('Это не ваш курс.')
          : errorText(meError ?? loadError)}
      </div>
    );
  if (!me || (courseId && !course))
    return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile)
    return (
      <div className={s.empty}>
        <strong>{t('Сначала создайте страницу автора')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу')}
        </Link>
      </div>
    );

  const choices: {
    value: CourseAccess;
    title: string;
    hint: string;
    disabled?: boolean;
  }[] = [
    { value: 'paid', title: t('Платный'), hint: t('Разовая покупка навсегда') },
    { value: 'subscribers', title: t('Подписчикам'), hint: t('Любой тариф') },
    {
      value: 'tier',
      title: t('Тарифу и выше'),
      hint: tiers.length
        ? t('Например, только VIP')
        : t('Сначала создайте тарифы'),
      disabled: !tiers.length,
    },
    { value: 'free', title: t('Бесплатный'), hint: t('Открыт всем') },
  ];
  const lessonTotal = course?.lessonCount ?? 0;

  return (
    <>
      <div className={s.head}>
        <h1 className={f.title}>{courseId ? t('Курс') : t('Новый курс')}</h1>
        <Link href="/studio/courses" className={f.muted}>
          {t('← К курсам')}
        </Link>
      </div>

      {course && (
        <div
          className={s.notice}
          style={{
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <span style={{ marginRight: 'auto' }}>
            {course.draft
              ? t('Черновик: курс видите только вы.')
              : t(
                  'Курс опубликован: его видят все на вашей странице и в каталоге.',
                )}
          </span>
          <Link href={coursePath(course.id)} className={s.ghost}>
            {t('Открыть как ученик')}
          </Link>
          <button
            type="button"
            className={course.draft ? s.btn : s.ghost}
            disabled={busy}
            onClick={() =>
              void mutate(`/courses/${course.id}`, 'PATCH', {
                draft: !course.draft,
              })
            }
          >
            {course.draft ? t('Опубликовать') : t('Снять с публикации')}
          </button>
        </div>
      )}

      {error && (
        <div className={f.error} style={{ marginTop: 16 }}>
          {error}
        </div>
      )}

      {course && (
        <section className={s.section}>
          <h2 className={s.sectionTitle}>
            {t('Программа')} · {lessonsText(lessonTotal)}
          </h2>
          {course.modules.map((m, mi) => (
            <div key={m.id} className={s.module}>
              <div className={s.moduleHead}>
                <input
                  className={f.input}
                  defaultValue={m.title}
                  aria-label={t('Название модуля')}
                  maxLength={200}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== m.title)
                      void mutate(`/course-modules/${m.id}`, 'PATCH', {
                        title: v,
                      });
                  }}
                />
                <button
                  type="button"
                  className={s.tool}
                  disabled={busy || mi === 0}
                  onClick={() =>
                    void mutate(
                      `/courses/${course.id}/outline`,
                      'PUT',
                      outlineAfter('module', mi, 0, -1),
                    )
                  }
                  aria-label={t('Модуль выше')}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={s.tool}
                  disabled={busy || mi === course.modules.length - 1}
                  onClick={() =>
                    void mutate(
                      `/courses/${course.id}/outline`,
                      'PUT',
                      outlineAfter('module', mi, 0, 1),
                    )
                  }
                  aria-label={t('Модуль ниже')}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={s.tool}
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        m.lessons.length
                          ? t(
                              'Удалить модуль «{0}» и его уроки ({1})?',
                              m.title,
                              m.lessons.length,
                            )
                          : t('Удалить модуль «{0}»?', m.title),
                      )
                    )
                      void mutate(`/course-modules/${m.id}`, 'DELETE');
                  }}
                  aria-label={t('Удалить модуль')}
                >
                  ✕
                </button>
              </div>
              {m.lessons.map((l, li) => (
                <div key={l.id} className={s.lessonRow}>
                  <Link
                    href={`/studio/lesson?id=${l.id}`}
                    className={s.lessonLink}
                  >
                    <span>{l.title}</span>
                    <span className={s.meta}>
                      {l.isPreview && (
                        <span className={s.badge}>{t('Пробный')}</span>
                      )}
                      {l.hasQuiz && (
                        <span className={s.badge}>{t('Тест')}</span>
                      )}
                      {l.hasHomework && (
                        <span className={s.badge}>{t('ДЗ')}</span>
                      )}
                      {l.mediaCount.video > 0 && (
                        <span className={s.badge}>
                          ▶ {formatDuration(l.durationSec) || t('видео')}
                        </span>
                      )}
                      {l.mediaCount.image > 0 && (
                        <span className={s.badge}>
                          {t('{0} фото', l.mediaCount.image)}
                        </span>
                      )}
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={s.tool}
                    disabled={busy || (mi === 0 && li === 0)}
                    onClick={() =>
                      void mutate(
                        `/courses/${course.id}/outline`,
                        'PUT',
                        outlineAfter('lesson', mi, li, -1),
                      )
                    }
                    aria-label={t('Раньше')}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={s.tool}
                    disabled={
                      busy ||
                      (mi === course.modules.length - 1 &&
                        li === m.lessons.length - 1)
                    }
                    onClick={() =>
                      void mutate(
                        `/courses/${course.id}/outline`,
                        'PUT',
                        outlineAfter('lesson', mi, li, 1),
                      )
                    }
                    aria-label={t('Позже')}
                  >
                    ↓
                  </button>
                </div>
              ))}
              <Link
                href={`/studio/lesson?module=${m.id}`}
                className={s.addLesson}
              >
                {t('+ Урок')}
              </Link>
            </div>
          ))}
          <form
            className={s.moduleAdd}
            onSubmit={(e) => {
              e.preventDefault();
              const v = newModule.trim();
              if (!v) return;
              setNewModule('');
              void mutate(`/courses/${course.id}/modules`, 'POST', {
                title: v,
              });
            }}
          >
            <input
              className={f.input}
              placeholder={t('Название нового модуля')}
              value={newModule}
              maxLength={200}
              onChange={(e) => setNewModule(e.target.value)}
            />
            <button
              type="submit"
              className={s.ghost}
              disabled={busy || !newModule.trim()}
            >
              {t('+ Модуль')}
            </button>
          </form>
        </section>
      )}

      {course && (
        <CoursePolls
          courseId={course.id}
          manage
          classes={{ section: s.section, title: s.sectionTitle }}
        />
      )}

      <form onSubmit={(e) => void saveSettings(e)}>
        <section className={s.section}>
          <h2 className={s.sectionTitle}>{t('О курсе')}</h2>
          <div className={f.form}>
            <label className={f.field}>
              <span className={f.label}>{t('Название')}</span>
              <input
                className={f.input}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
              />
            </label>
            <label className={f.field}>
              <span className={f.label}>{t('Описание')}</span>
              <textarea
                className={f.textarea}
                style={{ minHeight: 140 }}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={10_000}
              />
              <span className={f.hint}>
                {t('Его видят все: чему научит курс, для кого он, что внутри.')}
              </span>
            </label>
          </div>
        </section>

        <section className={s.section}>
          <h2 className={s.sectionTitle}>{t('Обложка')}</h2>
          {coverItem ? (
            <div className={s.cover}>
              {(coverItem.preview ?? coverItem.media?.url) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverItem.preview ?? coverItem.media?.url ?? ''}
                  alt=""
                />
              )}
              {coverItem.error ? (
                <span className={s.tileErr}>{coverItem.error}</span>
              ) : (
                coverItem.progress !== undefined && (
                  <span
                    className={s.bar}
                    style={{ width: `${coverItem.progress * 100}%` }}
                  />
                )
              )}
              <div className={s.tools}>
                <button
                  type="button"
                  className={s.tool}
                  onClick={() => coverInput.current?.click()}
                  aria-label={t('Заменить обложку')}
                >
                  ↻
                </button>
                <button
                  type="button"
                  className={s.tool}
                  onClick={() => cover.remove(coverItem)}
                  aria-label={t('Убрать обложку')}
                >
                  ✕
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={s.coverEmpty}
              onClick={() => coverInput.current?.click()}
            >
              {t('Выбрать картинку для обложки')}
            </button>
          )}
          <input
            ref={coverInput}
            type="file"
            accept={MEDIA_LIMITS.image.contentTypes.join(',')}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void cover.upload(file, 'image');
              e.target.value = '';
            }}
          />
        </section>

        <section className={s.section}>
          <h2 className={s.sectionTitle}>{t('Доступ и цена')}</h2>
          <div className={s.choices}>
            {choices.map((c) => (
              <label
                key={c.value}
                className={
                  c.disabled
                    ? s.choiceOff
                    : access === c.value
                      ? s.choiceOn
                      : s.choice
                }
              >
                <input
                  type="radio"
                  name="access"
                  value={c.value}
                  checked={access === c.value}
                  disabled={c.disabled}
                  onChange={() => setAccess(c.value)}
                />
                <strong>{c.title}</strong>
                <span>{c.hint}</span>
              </label>
            ))}
          </div>
          {access === 'tier' && (
            <select
              className={s.select}
              value={minTierId}
              onChange={(e) => setMinTierId(e.target.value)}
            >
              {tiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {t(
                    '{0} ({1}) и выше',
                    tier.title,
                    t(
                      '{0} сум/мес',
                      (tier.priceMonthlyTiyin / 100).toLocaleString(
                        intlLocale(),
                      ),
                    ),
                  )}
                </option>
              ))}
            </select>
          )}
          {(access === 'subscribers' || access === 'tier') && (
            <label className={f.check}>
              <input
                type="checkbox"
                checked={sell}
                onChange={(e) => setSell(e.target.checked)}
              />
              {t('Ещё и продавать курс навсегда, без подписки')}
            </label>
          )}
          {(access === 'paid' || (access !== 'free' && sell)) && (
            <input
              className={f.input}
              style={{ maxWidth: 280 }}
              inputMode="numeric"
              placeholder={t('Цена в сумах, например 250 000')}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          )}
          <span className={f.hint}>
            {access === 'free'
              ? t('Все уроки открыты всем, даже без входа.')
              : t(
                  'Купить курс можно только на сайте (Payme, Click). Уроки с отметкой «Пробный» открыты всем. Приложение цены не показывает.',
                )}
          </span>
        </section>

        {saved && <div className={s.notice}>{t('Сохранено')}</div>}
        <div className={s.footer}>
          {courseId && (
            <button
              type="button"
              className={s.danger}
              onClick={() => void removeCourse()}
              disabled={busy}
              style={{ marginRight: 'auto' }}
            >
              {t('Удалить курс')}
            </button>
          )}
          <button
            type="submit"
            className={s.btn}
            disabled={busy || cover.uploading}
          >
            {busy
              ? t('Сохраняем…')
              : courseId
                ? t('Сохранить')
                : t('Создать курс и добавить уроки')}
          </button>
        </div>
      </form>
    </>
  );
}
