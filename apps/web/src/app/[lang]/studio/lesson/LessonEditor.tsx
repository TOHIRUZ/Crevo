'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MAX_MEDIA_PER_POST,
  MEDIA_LIMITS,
  type LessonView,
} from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { MediaTile } from '../post/PostEditor';
import { useUploads } from '../course/useUploads';
import s from '../studio.module.css';

const ACCEPT = [
  ...MEDIA_LIMITS.image.contentTypes,
  ...MEDIA_LIMITS.video.contentTypes,
].join(',');

/** Урок курса: ?id= изменить, ?module= новый урок в модуле. */
export function LessonEditor() {
  const params = useSearchParams();
  const id = params.get('id');
  const moduleId = params.get('module');
  return <Editor key={`${id}:${moduleId}`} lessonId={id} moduleId={moduleId} />;
}

function Editor({
  lessonId,
  moduleId,
}: {
  lessonId: string | null;
  moduleId: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const [courseId, setCourseId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!lessonId);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isPreview, setIsPreview] = useState(false);
  const files = useUploads();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lessonId) return;
    api<LessonView>(`/lessons/${lessonId}`, { auth: true })
      .then((l) => {
        if (l.accessReason !== 'owner') throw new Error('not_owner');
        setCourseId(l.courseId);
        setTitle(l.title);
        setBody(l.body ?? '');
        setIsPreview(l.isPreview);
        files.load(l.media);
        setLoaded(true);
      })
      .catch((err: unknown) =>
        setError(
          err instanceof Error && err.message === 'not_owner'
            ? t('Это не ваш урок.')
            : errorText(err),
        ),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const room = MAX_MEDIA_PER_POST - files.items.length;
    if (list.length > room)
      setError(t('В урок можно добавить до {0} файлов.', MAX_MEDIA_PER_POST));
    Array.from(list)
      .slice(0, Math.max(room, 0))
      .forEach((file) => void files.upload(file));
  }

  const back = (id: string | null) =>
    router.push(id ? `/studio/course?id=${id}` : '/studio/courses');

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const payload = { title, body, isPreview, mediaIds: files.ids };
    try {
      const l = lessonId
        ? await api<LessonView>(`/lessons/${lessonId}`, {
            method: 'PATCH',
            body: payload,
            auth: true,
          })
        : await api<LessonView>(`/course-modules/${moduleId}/lessons`, {
            body: payload,
            auth: true,
          });
      files.markSaved();
      back(l.courseId);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!lessonId || !window.confirm(t('Удалить урок вместе с файлами?')))
      return;
    setBusy(true);
    try {
      await api(`/lessons/${lessonId}`, { method: 'DELETE', auth: true });
      back(courseId);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (!loaded)
    return error ? (
      <div className={f.error}>{error}</div>
    ) : (
      <p className={f.muted}>{t('Загрузка…')}</p>
    );

  return (
    <form onSubmit={(e) => void save(e)}>
      <div className={s.head}>
        <h1 className={f.title}>{lessonId ? t('Урок') : t('Новый урок')}</h1>
        {courseId ? (
          <Link href={`/studio/course?id=${courseId}`} className={f.muted}>
            {t('← К курсу')}
          </Link>
        ) : (
          <Link href="/studio/courses" className={f.muted}>
            {t('← К курсам')}
          </Link>
        )}
      </div>

      <div className={f.form}>
        <label className={f.field}>
          <span className={f.label}>{t('Название урока')}</span>
          <input
            className={f.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Текст урока')}</span>
          <textarea
            className={f.textarea}
            style={{ minHeight: 200 }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={100_000}
          />
          <span className={f.hint}>
            {t('Конспект, задание, ссылки. Показывается под видео.')}
          </span>
        </label>
        <label className={f.check}>
          <input
            type="checkbox"
            checked={isPreview}
            onChange={(e) => setIsPreview(e.target.checked)}
          />
          {t('Пробный урок: открыт всем, даже без покупки и подписки')}
        </label>
      </div>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>{t('Видео и фото')}</h2>
        <span className={f.hint}>
          {t('Первое видео станет плеером урока, фото покажутся галереей.')}
        </span>
        {files.items.length > 0 && (
          <div className={s.grid}>
            {files.items.map((it, i) => (
              <MediaTile
                key={it.key}
                item={it}
                first={i === 0}
                last={i === files.items.length - 1}
                onUp={() => files.move(i, -1)}
                onDown={() => files.move(i, 1)}
                onRemove={() => files.remove(it)}
              />
            ))}
          </div>
        )}
        {files.items.length < MAX_MEDIA_PER_POST && (
          <div
            role="button"
            tabIndex={0}
            className={dragOver ? s.dropOn : s.drop}
            onClick={() => fileInput.current?.click()}
            onKeyDown={(e) =>
              (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()
            }
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            <strong>{t('Перетащите файлы или нажмите, чтобы выбрать')}</strong>
            <span>
              {t(
                'Фото JPG, PNG, WebP, GIF до 20 МБ · видео MP4, MOV, WebM до 4 ГБ',
              )}
            </span>
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        )}
      </section>

      {error && (
        <div className={f.error} style={{ marginTop: 20 }}>
          {error}
        </div>
      )}
      {files.uploading && (
        <div className={s.notice}>
          {t('Дождитесь окончания загрузки файлов.')}
        </div>
      )}
      <div className={s.footer}>
        {lessonId && (
          <button
            type="button"
            className={s.danger}
            onClick={() => void remove()}
            disabled={busy}
            style={{ marginRight: 'auto' }}
          >
            {t('Удалить')}
          </button>
        )}
        <button
          type="submit"
          className={s.btn}
          disabled={busy || files.uploading}
        >
          {busy ? t('Сохраняем…') : t('Сохранить урок')}
        </button>
      </div>
    </form>
  );
}
