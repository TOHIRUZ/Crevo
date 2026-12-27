'use client';

import type { Translate } from '@crevo/shared';
import { useT, intlLocale } from '../../../../lib/i18n';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MAX_MEDIA_PER_POST,
  MAX_ONE_OFF_TIYIN,
  MIN_ONE_OFF_TIYIN,
  MEDIA_LIMITS,
  SLIDE_INTERVAL_SEC,
  isAllowedMediaType,
  mediaKindForFile,
  type ImageLayout,
  type MediaKind,
  type MediaView,
  type PollInput,
  type PollView,
  type PostView,
  type PostVisibility,
  type UploadTicket,
} from '@crevo/shared';
import { api, errorText, putFile } from '../../../../lib/api';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import {
  PollCard,
  PollFields,
  type PollDraft,
  emptyPollDraft,
  pollDraftInput,
} from '../../_site/Poll';
import { parseSum } from '../earnings/status';
import s from '../studio.module.css';
import {
  EmbedsEditor,
  LayoutPicker,
  embedDraftsFrom,
  type EmbedDraft,
} from './ContentExtras';
import x from './extras.module.css';

type Tier = {
  id: string;
  title: string;
  level: number;
  priceMonthlyTiyin: number;
};

/** Файл в редакторе: ещё грузится (file + progress) или уже на сервере (media). */
export type Item = {
  key: string;
  kind: MediaKind;
  media?: MediaView;
  /** Локальное превью только что выбранного файла. */
  preview?: string;
  /** Имя выбранного файла (для аудио и файлов, пока сервер не ответил). */
  fileName?: string;
  progress?: number;
  error?: string;
};

/** Длина аудио: её знает браузер, сервер файл не разбирает. */
export function audioDuration(file: File) {
  return new Promise<number | undefined>((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v?: number) => {
      URL.revokeObjectURL(url);
      resolve(v && Number.isFinite(v) && v > 0 ? v : undefined);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done();
    setTimeout(() => done(), 5000);
    a.src = url;
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const som = (tiyin: number, t: Translate) =>
  t('{0} сум/мес', (tiyin / 100).toLocaleString(intlLocale()));

/** datetime-local ожидает местное время без часового пояса. */
function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function duration(sec: number | null) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

/**
 * Next сохраняет состояние страниц при переходах туда и обратно, поэтому после сохранения
 * форму пересоздаём (новый key), иначе «Новый пост» открылся бы с прошлым текстом.
 */
/** Опрос не меняли: не пересоздаём его при сохранении поста. */
function samePoll(saved: PollView | null, input: PollInput) {
  if (!saved) return false;
  return (
    saved.question === input.question &&
    saved.multiple === input.multiple &&
    (saved.closesAt ? new Date(saved.closesAt).getTime() : null) ===
      (input.closesAt ? input.closesAt.getTime() : null) &&
    saved.options.map((o) => o.text).join('\n') === input.options.join('\n')
  );
}

export function PostEditor() {
  const router = useRouter();
  const postId = useSearchParams().get('id');
  const [round, setRound] = useState(0);
  const done = () => {
    setRound((r) => r + 1);
    router.push('/studio/posts');
  };
  return (
    <Editor key={`${postId ?? 'new'}:${round}`} postId={postId} onDone={done} />
  );
}

function Editor({
  postId,
  onDone,
}: {
  postId: string | null;
  onDone: () => void;
}) {
  const t = useT();
  const { me, error: meError } = useMe(
    postId ? `/studio/post?id=${postId}` : '/studio/post',
  );
  const handle = me?.creatorProfile?.handle;

  const [loaded, setLoaded] = useState(!postId);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [title, setTitle] = useState('');
  const [teaser, setTeaser] = useState('');
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('subscribers');
  const [minTierId, setMinTierId] = useState('');
  const [schedule, setSchedule] = useState(false);
  /** Продавать пост отдельно (разовая покупка на сайте). */
  const [sell, setSell] = useState(false);
  const [price, setPrice] = useState('');
  const [publishAt, setPublishAt] = useState('');
  const [wasDraft, setWasDraft] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [embeds, setEmbeds] = useState<EmbedDraft[]>([]);
  const [imageLayout, setImageLayout] = useState<ImageLayout>('gallery');
  const [slideSec, setSlideSec] = useState<number>(SLIDE_INTERVAL_SEC.default);
  /** Обложка: видна всем, даже без доступа к посту. */
  const [cover, setCover] = useState<Omit<Item, 'key' | 'kind'> | null>(null);
  const savedCoverId = useRef<string | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  // Опрос в посте: «что снять дальше». С голосами вопрос и варианты уже не меняются.
  const [withPoll, setWithPoll] = useState(false);
  const [pollDraft, setPollDraft] = useState<PollDraft>(emptyPollDraft);
  const [savedPoll, setSavedPoll] = useState<PollView | null>(null);
  const pollFrozen = Boolean(savedPoll?.voters);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  /** Файлы, уже прикреплённые к посту: их удаляет сохранение, а не кнопка ✕. */
  const attached = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patchItem = (key: string, patch: Partial<Item>) =>
    setItems((list) =>
      list.map((it) => (it.key === key ? { ...it, ...patch } : it)),
    );

  /** Mux обрабатывает видео: спрашиваем статус, пока не станет ready или errored. */
  async function pollVideo(key: string, mediaId: string) {
    for (let i = 0; i < 180 && alive.current; i++) {
      await sleep(i < 10 ? 3000 : 10_000);
      try {
        const m = await api<MediaView>(`/media/${mediaId}`, { auth: true });
        patchItem(key, { media: m });
        if (m.status === 'ready' || m.status === 'errored') return;
      } catch {
        /* сеть моргнула, пробуем дальше */
      }
    }
  }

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
    if (!postId || !handle) return;
    api<PostView>(`/posts/${postId}`, { auth: true })
      .then((p) => {
        if (p.creatorId !== me?.creatorProfile?.id)
          throw new Error('not_owner');
        setTitle(p.title);
        setTeaser(p.teaser);
        setBody(p.body ?? '');
        setVisibility(p.visibility);
        if (p.minTier) setMinTierId(p.minTier.id);
        if (p.priceTiyin) {
          setSell(true);
          setPrice(String(p.priceTiyin / 100));
        }
        setWasDraft(p.draft);
        if (new Date(p.publishedAt) > new Date()) {
          setSchedule(true);
          setPublishAt(toLocalInput(p.publishedAt));
        }
        attached.current = new Set(p.media.map((m) => m.id));
        savedCoverId.current = p.cover?.id ?? null;
        setCover(p.cover ? { media: p.cover } : null);
        if (p.poll) {
          setWithPoll(true);
          setSavedPoll(p.poll);
          setPollDraft({
            question: p.poll.question,
            options: p.poll.options.map((o) => o.text),
            multiple: p.poll.multiple,
            closesAt: p.poll.closesAt ? toLocalInput(p.poll.closesAt) : '',
          });
        }
        setItems(p.media.map((m) => ({ key: m.id, kind: m.kind, media: m })));
        setEmbeds(embedDraftsFrom(p.embeds));
        setImageLayout(p.imageLayout);
        setSlideSec(p.slideSec);
        for (const m of p.media)
          if (m.status === 'processing') void pollVideo(m.id, m.id);
        setLoaded(true);
      })
      .catch(setLoadError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, handle]);

  async function upload(file: File) {
    // Фото, видео и аудио определяем по типу; остальное — файл для скачивания.
    const { kind, contentType } = mediaKindForFile(file.type, file.name);
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const preview =
      kind === 'image' || kind === 'video'
        ? URL.createObjectURL(file)
        : undefined;
    setItems((list) => [
      ...list,
      { key, kind, preview, progress: 0, fileName: file.name },
    ]);
    const fail = (msg: string) =>
      patchItem(key, { error: msg, progress: undefined });
    if (!isAllowedMediaType(kind, contentType, file.name)) {
      return fail(t('Такие файлы загружать нельзя'));
    }
    if (file.size > MEDIA_LIMITS[kind].maxBytes) {
      return fail(
        t(
          'Больше {0} МБ',
          Math.round(MEDIA_LIMITS[kind].maxBytes / 1024 / 1024),
        ),
      );
    }
    try {
      const ticket = await api<UploadTicket>('/media/uploads', {
        auth: true,
        body: {
          kind,
          contentType,
          sizeBytes: file.size,
          fileName: file.name,
          durationSec: kind === 'audio' ? await audioDuration(file) : undefined,
        },
      });
      patchItem(key, { media: ticket.media });
      await putFile(ticket.upload.url, file, ticket.upload.headers, (p) =>
        patchItem(key, { progress: p }),
      );
      const done = await api<MediaView>(`/media/${ticket.media.id}/complete`, {
        method: 'POST',
        auth: true,
      });
      patchItem(key, { media: done, progress: undefined });
      if (done.status === 'processing') void pollVideo(key, done.id);
    } catch (err) {
      fail(errorText(err));
    }
  }

  async function uploadCover(file: File) {
    dropCover();
    const preview = URL.createObjectURL(file);
    setCover({ preview, progress: 0 });
    const fail = (msg: string) =>
      setCover((c) => c && { ...c, error: msg, progress: undefined });
    const limits = MEDIA_LIMITS.image;
    if (!(limits.contentTypes as readonly string[]).includes(file.type))
      return fail(t('Формат не поддерживается'));
    if (file.size > limits.maxBytes)
      return fail(
        t('Больше {0} МБ', Math.round(limits.maxBytes / 1024 / 1024)),
      );
    try {
      const ticket = await api<UploadTicket>('/media/uploads', {
        auth: true,
        body: {
          kind: 'image',
          contentType: file.type,
          sizeBytes: file.size,
          fileName: file.name,
        },
      });
      setCover((c) => c && { ...c, media: ticket.media });
      await putFile(ticket.upload.url, file, ticket.upload.headers, (p) =>
        setCover((c) => c && { ...c, progress: p }),
      );
      const done = await api<MediaView>(`/media/${ticket.media.id}/complete`, {
        method: 'POST',
        auth: true,
      });
      setCover((c) => c && { ...c, media: done, progress: undefined });
    } catch (err) {
      fail(errorText(err));
    }
  }

  /** Убрать обложку из редактора. Новую удаляем сразу, сохранённую удалит сервер при сохранении. */
  function dropCover() {
    setCover((c) => {
      if (c?.preview) URL.revokeObjectURL(c.preview);
      if (c?.media && c.media.id !== savedCoverId.current) {
        void api(`/media/${c.media.id}`, {
          method: 'DELETE',
          auth: true,
        }).catch(() => undefined);
      }
      return null;
    });
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    const room = MAX_MEDIA_PER_POST - items.length;
    if (files.length > room)
      setError(t('В пост можно добавить до {0} файлов.', MAX_MEDIA_PER_POST));
    Array.from(files)
      .slice(0, Math.max(room, 0))
      .forEach((file) => void upload(file));
  }

  function removeItem(it: Item) {
    setItems((list) => list.filter((x) => x.key !== it.key));
    if (it.preview) URL.revokeObjectURL(it.preview);
    // Новый файл удаляем сразу; прикреплённый к посту удалится при сохранении.
    if (it.media && !attached.current.has(it.media.id)) {
      void api(`/media/${it.media.id}`, { method: 'DELETE', auth: true }).catch(
        () => undefined,
      );
    }
  }

  function move(index: number, delta: number) {
    setItems((list) => {
      const next = [...list];
      const [it] = next.splice(index, 1);
      next.splice(index + delta, 0, it);
      return next;
    });
  }

  const uploading =
    items.some((it) => it.progress !== undefined && !it.error) ||
    Boolean(cover && cover.progress !== undefined && !cover.error);

  async function save(e: FormEvent, draft: boolean) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError(t('Добавьте заголовок.'));
    if (visibility === 'tier' && !minTierId)
      return setError(t('Выберите тариф.'));
    if (schedule && !publishAt) return setError(t('Укажите дату публикации.'));
    const priceTiyin = visibility !== 'public' && sell ? parseSum(price) : null;
    if (
      visibility !== 'public' &&
      sell &&
      (!priceTiyin ||
        priceTiyin < MIN_ONE_OFF_TIYIN ||
        priceTiyin > MAX_ONE_OFF_TIYIN)
    )
      return setError(t('Цена поста: от 1 000 до 10 000 000 сум.'));
    if (schedule && !draft && new Date(publishAt) <= new Date())
      return setError(
        t('Время публикации уже прошло. Выберите время в будущем.'),
      );
    const pollInput =
      withPoll && !pollFrozen ? pollDraftInput(pollDraft) : null;
    if (withPoll && !pollFrozen && !pollInput)
      return setError(t('В опросе нужен вопрос и хотя бы два варианта.'));
    const mediaIds = items
      .filter((it) => it.media && it.media.status !== 'errored' && !it.error)
      .map((it) => it.media!.id);
    const payload = {
      title: title.trim(),
      teaser,
      body,
      visibility,
      minTierId: visibility === 'tier' ? minTierId : null,
      draft,
      mediaIds,
      embeds: embeds.map((e) => ({
        url: e.url,
        title: e.title?.trim() || undefined,
      })),
      imageLayout,
      slideSec,
      priceTiyin,
      coverMediaId:
        cover?.media && !cover.error && cover.media.status !== 'errored'
          ? cover.media.id
          : null,
      // Публикуем сейчас: при переходе из черновика ставим текущее время.
      ...(schedule
        ? { publishedAt: new Date(publishAt).toISOString() }
        : !draft && (wasDraft || !postId)
          ? { publishedAt: new Date().toISOString() }
          : {}),
    };
    setBusy(true);
    try {
      const saved = await api<PostView>(
        postId ? `/posts/${postId}` : '/posts',
        {
          method: postId ? 'PATCH' : 'POST',
          auth: true,
          body: payload,
        },
      );
      if (pollInput && !samePoll(savedPoll, pollInput))
        await api(`/posts/${saved.id}/poll`, {
          method: 'PUT',
          auth: true,
          body: pollInput,
        });
      else if (!withPoll && savedPoll)
        await api(`/posts/${saved.id}/poll`, { method: 'DELETE', auth: true });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function removePost() {
    if (
      !postId ||
      !window.confirm(
        t('Удалить пост вместе с фото и видео? Это нельзя отменить.'),
      )
    )
      return;
    setBusy(true);
    try {
      await api(`/posts/${postId}`, { method: 'DELETE', auth: true });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (meError || loadError) {
    return (
      <div className={f.error}>
        {loadError instanceof Error && loadError.message === 'not_owner'
          ? t('Это не ваш пост.')
          : errorText(meError ?? loadError)}
      </div>
    );
  }
  if (!me || !loaded) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Сначала создайте страницу автора')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу')}
        </Link>
      </div>
    );
  }

  const choices: {
    value: PostVisibility;
    title: string;
    hint: string;
    disabled?: boolean;
  }[] = [
    { value: 'public', title: t('Всем'), hint: t('Видят даже гости') },
    { value: 'subscribers', title: t('Подписчикам'), hint: t('Любой тариф') },
    {
      value: 'tier',
      title: t('Тарифу и выше'),
      hint: tiers.length
        ? t('Например, только VIP')
        : t('Сначала создайте тарифы'),
      disabled: !tiers.length,
    },
  ];

  return (
    <form onSubmit={(e) => void save(e, false)}>
      <div className={s.head}>
        <h1 className={f.title}>
          {postId ? t('Изменить пост') : t('Новый пост')}
        </h1>
        <Link href="/studio/posts" className={f.muted}>
          {t('← К публикациям')}
        </Link>
      </div>

      <div className={f.form}>
        <label className={f.field}>
          <span className={f.label}>{t('Заголовок')}</span>
          <input
            className={f.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Превью')}</span>
          <textarea
            className={f.textarea}
            style={{ minHeight: 70 }}
            value={teaser}
            onChange={(e) => setTeaser(e.target.value)}
            maxLength={1000}
          />
          <span className={f.hint}>
            {t('Его видят все, даже без подписки. Расскажите, что внутри.')}
          </span>
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Текст поста')}</span>
          <textarea
            className={f.textarea}
            style={{ minHeight: 200 }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={100_000}
          />
        </label>
      </div>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>{t('Фото, видео, аудио и файлы')}</h2>
        {items.length > 0 && (
          <div className={s.grid}>
            {items.map((it, i) => (
              <MediaTile
                key={it.key}
                item={it}
                first={i === 0}
                last={i === items.length - 1}
                onUp={() => move(i, -1)}
                onDown={() => move(i, 1)}
                onRemove={() => removeItem(it)}
              />
            ))}
          </div>
        )}
        {items.length < MAX_MEDIA_PER_POST && (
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
            <span>
              {t(
                'Аудио MP3, M4A, WAV, OGG, FLAC до 500 МБ · любые файлы для скачивания (PDF, ZIP, DOCX, пресеты) до 2 ГБ',
              )}
            </span>
            <input
              ref={fileInput}
              type="file"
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

      {items.filter((it) => it.kind === 'image').length > 1 && (
        <LayoutPicker
          layout={imageLayout}
          sec={slideSec}
          hasAudio={items.some((it) => it.kind === 'audio')}
          onLayout={setImageLayout}
          onSec={setSlideSec}
        />
      )}

      <EmbedsEditor value={embeds} onChange={setEmbeds} />

      <section className={s.section}>
        <h2 className={s.sectionTitle}>{t('Обложка')}</h2>
        <span className={f.hint}>
          {t(
            'Её видят все, даже без подписки: в ленте, на странице автора и на закрытом посте. Лучше картинка 16:9.',
          )}
        </span>
        {cover ? (
          <div className={s.cover}>
            {(cover.preview ?? cover.media?.url) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover.preview ?? cover.media?.url ?? ''} alt="" />
            )}
            {cover.error ? (
              <span className={s.tileErr}>{cover.error}</span>
            ) : (
              cover.progress !== undefined && (
                <span
                  className={s.bar}
                  style={{ width: `${cover.progress * 100}%` }}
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
                onClick={dropCover}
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
            if (file) void uploadCover(file);
            e.target.value = '';
          }}
        />
      </section>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>{t('Опрос')}</h2>
        {pollFrozen && savedPoll ? (
          <>
            <p className={f.muted}>
              {t('За опрос уже голосуют: вопрос и варианты изменить нельзя.')}
            </p>
            <PollCard poll={savedPoll} />
          </>
        ) : (
          <>
            <label className={f.check}>
              <input
                type="checkbox"
                checked={withPoll}
                onChange={(e) => setWithPoll(e.target.checked)}
              />
              {t('Добавить опрос: спросите подписчиков, что снять дальше')}
            </label>
            {withPoll && (
              <PollFields value={pollDraft} onChange={setPollDraft} />
            )}
          </>
        )}
      </section>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>{t('Кто увидит пост')}</h2>
        <div className={s.choices}>
          {choices.map((c) => (
            <label
              key={c.value}
              className={
                c.disabled
                  ? s.choiceOff
                  : visibility === c.value
                    ? s.choiceOn
                    : s.choice
              }
            >
              <input
                type="radio"
                name="visibility"
                value={c.value}
                checked={visibility === c.value}
                disabled={c.disabled}
                onChange={() => setVisibility(c.value)}
              />
              <strong>{c.title}</strong>
              <span>{c.hint}</span>
            </label>
          ))}
        </div>
        {visibility === 'tier' && (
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
                  som(tier.priceMonthlyTiyin, t),
                )}
              </option>
            ))}
          </select>
        )}
        <span className={f.hint}>
          {t(
            'Без подписки виден только заголовок, превью и число фото и видео.',
          )}
        </span>
        {visibility !== 'public' && (
          <>
            <label className={f.check}>
              <input
                type="checkbox"
                checked={sell}
                onChange={(e) => setSell(e.target.checked)}
              />
              {t('Продавать пост отдельно, без подписки')}
            </label>
            {sell && (
              <input
                className={f.input}
                style={{ maxWidth: 280 }}
                inputMode="numeric"
                placeholder={t('Цена в сумах, например 15 000')}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            )}
            {sell && (
              <span className={f.hint}>
                {t(
                  'Купить можно только на сайте. Купивший видит пост навсегда, подписчики открывают его как обычно.',
                )}
              </span>
            )}
          </>
        )}
      </section>

      <section className={s.section}>
        <label className={f.check}>
          <input
            type="checkbox"
            checked={schedule}
            onChange={(e) => setSchedule(e.target.checked)}
          />
          {t('Опубликовать позже')}
        </label>
        {schedule && (
          <input
            type="datetime-local"
            className={f.input}
            style={{ maxWidth: 280 }}
            value={publishAt}
            min={toLocalInput(new Date().toISOString())}
            onChange={(e) => setPublishAt(e.target.value)}
          />
        )}
        {schedule && (
          <span className={f.hint}>
            {t(
              'Пост появится в это время, и подписчики сразу получат уведомление в приложении.',
            )}
          </span>
        )}
      </section>

      {error && (
        <div className={f.error} style={{ marginTop: 20 }}>
          {error}
        </div>
      )}
      {uploading && (
        <div className={s.notice}>
          {t('Дождитесь окончания загрузки файлов.')}
        </div>
      )}

      <div className={s.footer}>
        {postId && (
          <button
            type="button"
            className={s.danger}
            onClick={() => void removePost()}
            disabled={busy}
            style={{ marginRight: 'auto' }}
          >
            {t('Удалить')}
          </button>
        )}
        <button
          type="button"
          className={s.ghost}
          onClick={(e) => void save(e, true)}
          disabled={busy || uploading}
        >
          {t('Сохранить черновик')}
        </button>
        <button type="submit" className={s.btn} disabled={busy || uploading}>
          {busy
            ? t('Сохраняем…')
            : schedule
              ? t('Запланировать')
              : postId && !wasDraft
                ? t('Сохранить')
                : t('Опубликовать')}
        </button>
      </div>
    </form>
  );
}

export function MediaTile(props: {
  item: Item;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const { item } = props;
  const m = item.media;
  const failed =
    item.error ?? (m?.status === 'errored' ? t('Не удалось обработать') : null);
  let label: string | null = null;
  if (item.progress !== undefined && !failed)
    label = t('Загрузка {0}%', Math.round(item.progress * 100));
  else if (m?.status === 'processing') label = t('Видео обрабатывается…');
  else if (m?.kind === 'video' && m.status === 'ready')
    label = t('▶ Видео {0}', duration(m.durationSec));
  else if (m?.kind === 'audio' && m.status === 'ready')
    label = t('♪ Аудио {0}', duration(m.durationSec));
  else if (m?.kind === 'file' && m.status === 'ready') label = t('Файл');

  if (item.kind === 'audio' || item.kind === 'file') {
    const name = m?.fileName || item.fileName || '';
    const ext = /\.([a-z0-9]{1,6})$/i.exec(name)?.[1]?.toUpperCase();
    return (
      <div className={s.tile}>
        <div className={x.fileTile}>
          <b>{item.kind === 'audio' ? '♪' : '📄'}</b>
          {ext && <em>{ext}</em>}
          <span title={name}>{name}</span>
        </div>
        <TileTools {...props} />
        {failed ? (
          <span className={s.tileErr}>{failed}</span>
        ) : (
          label && <span className={s.tileLabel}>{label}</span>
        )}
        {item.progress !== undefined && !failed && (
          <span
            className={s.bar}
            style={{ width: `${item.progress * 100}%` }}
          />
        )}
      </div>
    );
  }

  const src =
    item.preview ??
    (m?.kind === 'image' ? m.url : (m?.posterUrl ?? m?.url)) ??
    undefined;
  return (
    <div className={s.tile}>
      {!src ? (
        <span className={s.icon}>{item.kind === 'video' ? '▶' : '🖼'}</span>
      ) : item.kind === 'video' && (item.preview || !m?.posterUrl) ? (
        <video src={`${src}#t=0.5`} muted playsInline preload="metadata" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={m?.fileName ?? ''} />
      )}
      <TileTools {...props} />
      {failed ? (
        <span className={s.tileErr}>{failed}</span>
      ) : (
        label && <span className={s.tileLabel}>{label}</span>
      )}
      {item.progress !== undefined && !failed && (
        <span className={s.bar} style={{ width: `${item.progress * 100}%` }} />
      )}
    </div>
  );
}

function TileTools(props: {
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const { first, last } = props;
  return (
    <div className={s.tools}>
      <button
        type="button"
        className={s.tool}
        onClick={props.onUp}
        disabled={first}
        aria-label={t('Раньше')}
      >
        ←
      </button>
      <button
        type="button"
        className={s.tool}
        onClick={props.onDown}
        disabled={last}
        aria-label={t('Позже')}
      >
        →
      </button>
      <button
        type="button"
        className={s.tool}
        onClick={props.onRemove}
        aria-label={t('Убрать')}
      >
        ✕
      </button>
    </div>
  );
}
