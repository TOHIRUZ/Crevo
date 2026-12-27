'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { EmbedView, MediaView, PostView } from '@crevo/shared';
import { useT } from '../../../lib/i18n';
import { VideoPlayer } from '../_site/VideoPlayer';
import { formatDuration, gradientFor } from '../_watch/format';
import { ChevronIcon } from '../_watch/icons';
import {
  Back15Icon,
  DownloadIcon,
  FileIcon,
  FullscreenIcon,
  Fwd15Icon,
  LinkIcon,
  MusicIcon,
  MuteIcon,
  PauseIcon,
  PlayFillIcon,
  SoundIcon,
} from './icons';
import s from './content.module.css';

const PROVIDER_NAMES: Record<EmbedView['provider'], string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  rutube: 'Rutube',
  link: '',
};

const ready = (m: MediaView) => m.status === 'ready' && Boolean(m.url);

/** 2 400 000 -> «2,3 МБ». */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace('.', ',')} ${units[i]}`;
}

/** «PDF», «ZIP», «DOCX» по имени файла. */
export function fileExt(name: string) {
  return /\.([a-z0-9]{1,6})$/i.exec(name)?.[1]?.toUpperCase() ?? '';
}

/** Главная область страницы поста: что показать сверху. */
export type StageContent =
  | { type: 'video'; media: MediaView }
  | { type: 'embed'; embed: EmbedView }
  | { type: 'photos'; photos: MediaView[] }
  | { type: 'audio'; media: MediaView }
  | { type: 'text' };

/**
 * Порядок: своё видео, видео по ссылке (YouTube…), фото (галерея или слайд-шоу),
 * аудио (подкаст), иначе текст. Остальное уходит в «Материалы» под описанием.
 */
export function pickStage(post: PostView): StageContent {
  const video = post.media.find((m) => m.kind === 'video');
  if (video) return { type: 'video', media: video };
  const embed = post.embeds.find((e) => e.playerUrl);
  if (embed) return { type: 'embed', embed };
  const photos = post.media.filter((m) => m.kind === 'image' && ready(m));
  if (photos.length) return { type: 'photos', photos };
  const audio = post.media.find((m) => m.kind === 'audio' && ready(m));
  if (audio) return { type: 'audio', media: audio };
  return { type: 'text' };
}

// ---------- YouTube / Vimeo / Rutube ----------

/**
 * Плеер площадки. Пока зритель не нажал «играть», показываем превью: страница не грузит
 * YouTube заранее (быстрее и без чужих cookie).
 */
export function EmbedPlayer({
  embed,
  autoLoad = false,
}: {
  embed: EmbedView;
  autoLoad?: boolean;
}) {
  const t = useT();
  const [on, setOn] = useState(autoLoad);
  if (!embed.playerUrl) return null;
  const src = `${embed.playerUrl}${embed.playerUrl.includes('?') ? '&' : '?'}autoplay=1`;
  return (
    <div className={s.embed}>
      {on ? (
        <iframe
          src={src}
          title={embed.title || PROVIDER_NAMES[embed.provider]}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button
          type="button"
          className={s.embedFacade}
          style={{
            background: embed.thumbnailUrl
              ? `center / cover no-repeat url("${embed.thumbnailUrl}"), #000`
              : gradientFor(embed.id),
          }}
          onClick={() => setOn(true)}
          aria-label={t('Смотреть на {0}', PROVIDER_NAMES[embed.provider])}
        >
          <span className={s.embedPlay} data-provider={embed.provider}>
            <PlayFillIcon size={30} />
          </span>
          <span className={s.embedLabel}>
            {embed.title && <strong>{embed.title}</strong>}
            <span>{PROVIDER_NAMES[embed.provider]}</span>
          </span>
        </button>
      )}
    </div>
  );
}

// ---------- Аудио ----------

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

/** Аудиоплеер: пауза, перемотка ±15 с, полоска, скорость. Один играющий трек на странице. */
export function AudioPlayer({
  media,
  title,
  big = false,
}: {
  media: MediaView;
  title?: string;
  big?: boolean;
}) {
  const t = useT();
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(media.durationSec ?? 0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    // Другой трек начал играть: этот ставим на паузу.
    const onPlay = (e: Event) => {
      if (e.target !== ref.current && e.target instanceof HTMLMediaElement)
        ref.current?.pause();
    };
    document.addEventListener('play', onPlay, true);
    return () => document.removeEventListener('play', onPlay, true);
  }, []);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => undefined);
    else a.pause();
  };
  const seek = (to: number) => {
    const a = ref.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min(to, dur || a.duration || 0));
    setPos(a.currentTime);
  };
  const name = title ?? media.fileName.replace(/\.[a-z0-9]{1,5}$/i, '');

  return (
    <div className={big ? s.audioBig : s.audio}>
      <audio
        ref={ref}
        src={media.url ?? undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) =>
          Number.isFinite(e.currentTarget.duration) &&
          setDur(e.currentTarget.duration)
        }
      />
      <button
        type="button"
        className={s.audioPlay}
        onClick={toggle}
        aria-label={playing ? t('Пауза') : t('Слушать')}
      >
        {playing ? (
          <PauseIcon size={big ? 30 : 22} />
        ) : (
          <PlayFillIcon size={big ? 30 : 22} />
        )}
      </button>
      <div className={s.audioMain}>
        <div className={s.audioTop}>
          <span className={s.audioName}>{name || t('Аудио')}</span>
          <span className={s.audioTime}>
            {formatDuration(pos)} / {formatDuration(dur) || '—'}
          </span>
        </div>
        <input
          type="range"
          className={s.audioRange}
          min={0}
          max={dur || 1}
          step={0.1}
          value={Math.min(pos, dur || 1)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={t('Перемотка')}
          style={{ ['--p' as string]: `${dur ? (pos / dur) * 100 : 0}%` }}
        />
        <div className={s.audioTools}>
          <button
            type="button"
            onClick={() => seek(pos - 15)}
            aria-label={t('Назад на 15 секунд')}
          >
            <Back15Icon size={20} />
          </button>
          <button
            type="button"
            onClick={() => seek(pos + 15)}
            aria-label={t('Вперёд на 15 секунд')}
          >
            <Fwd15Icon size={20} />
          </button>
          <button
            type="button"
            className={s.speed}
            onClick={() => {
              const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
              setSpeed(next);
              if (ref.current) ref.current.playbackRate = next;
            }}
            aria-label={t('Скорость')}
          >
            {String(speed).replace('.', ',')}×
          </button>
        </div>
      </div>
    </div>
  );
}

/** Аудио-пост сверху страницы: обложка и большой плеер, как у подкаста. */
export function AudioStage({
  post,
  media,
}: {
  post: PostView;
  media: MediaView;
}) {
  const t = useT();
  const cover = post.cover?.status === 'ready' ? post.cover.url : null;
  return (
    <div className={s.audioStage} style={{ background: gradientFor(post.id) }}>
      <div className={s.audioCover}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" />
        ) : (
          <MusicIcon size={64} />
        )}
      </div>
      <div className={s.audioStageMain}>
        <span className={s.audioStageLabel}>
          <MusicIcon size={14} />{' '}
          {post.mediaCount.audio > 1
            ? t('Аудио: {0}', post.mediaCount.audio)
            : t('Аудио')}
        </span>
        <h2 className={s.audioStageTitle}>{post.title}</h2>
        <AudioPlayer media={media} big />
      </div>
    </div>
  );
}

// ---------- Слайд-шоу ----------

/**
 * Слайд-шоу: кадры сменяются сами через sec секунд, с плавным приближением (эффект Кена Бёрнса).
 * Сверху полоски, как в историях; пробел — пауза, стрелки — листать. music: фоновая музыка.
 */
export function Slideshow({
  photos,
  sec,
  music,
}: {
  photos: MediaView[];
  sec: number;
  music?: MediaView | null;
}) {
  const t = useT();
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const n = photos.length;

  const go = useCallback(
    (d: number) => {
      setI((x) => (x + d + n) % n);
      setElapsed(0);
    },
    [n],
  );

  useEffect(() => {
    if (!playing || n < 2) return;
    const started = Date.now() - elapsed;
    const id = setInterval(() => {
      const e = Date.now() - started;
      if (e >= sec * 1000) go(1);
      else setElapsed(e);
    }, 100);
    return () => clearInterval(id);
    // elapsed нужен только при старте таймера (после паузы продолжаем с того же места).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, i, sec, n, go]);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (playing && soundOn) void a.play().catch(() => setSoundOn(false));
    else a.pause();
  }, [playing, soundOn]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === ' ') {
      e.preventDefault();
      setPlaying((p) => !p);
    }
  }

  return (
    <div
      ref={box}
      className={s.slides}
      tabIndex={0}
      onKeyDown={onKey}
      aria-roledescription={t('Слайд-шоу')}
    >
      {photos.map((m, n2) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={m.id}
          src={m.url!}
          alt=""
          className={`${s.slide} ${n2 === i ? s.slideOn : ''}`}
          style={{
            animationDuration: `${sec + 1.2}s`,
            animationPlayState: playing ? 'running' : 'paused',
            ['--kb' as string]: n2 % 2 ? 'kb2' : 'kb1',
          }}
          loading={Math.abs(n2 - i) <= 1 ? 'eager' : 'lazy'}
        />
      ))}
      {music?.url && <audio ref={audio} src={music.url} loop preload="none" />}
      <div className={s.bars}>
        {photos.map((m, n2) => (
          <button
            key={m.id}
            type="button"
            className={s.barTrack}
            onClick={() => {
              setI(n2);
              setElapsed(0);
            }}
            aria-label={t('Кадр {0}', n2 + 1)}
          >
            <span
              style={{
                width:
                  n2 < i
                    ? '100%'
                    : n2 === i
                      ? `${Math.min(100, (elapsed / (sec * 1000)) * 100)}%`
                      : '0%',
              }}
            />
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`${s.slideNav} ${s.slideNavLeft}`}
        onClick={() => go(-1)}
        aria-label={t('Предыдущее фото')}
      >
        <ChevronIcon dir="left" />
      </button>
      <button
        type="button"
        className={`${s.slideNav} ${s.slideNavRight}`}
        onClick={() => go(1)}
        aria-label={t('Следующее фото')}
      >
        <ChevronIcon />
      </button>
      <div className={s.slideControls}>
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? t('Пауза') : t('Смотреть')}
        >
          {playing ? <PauseIcon size={18} /> : <PlayFillIcon size={18} />}
        </button>
        <span>
          {i + 1} / {n}
        </span>
        {music?.url && (
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            aria-label={soundOn ? t('Выключить музыку') : t('Включить музыку')}
            title={soundOn ? t('Выключить музыку') : t('Включить музыку')}
          >
            {soundOn ? <SoundIcon size={18} /> : <MuteIcon size={18} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void box.current?.requestFullscreen?.();
          }}
          aria-label={t('На весь экран')}
        >
          <FullscreenIcon size={18} />
        </button>
      </div>
      {music?.url && !soundOn && (
        <button
          type="button"
          className={s.musicHint}
          onClick={() => setSoundOn(true)}
        >
          <MusicIcon size={15} /> {t('Включить музыку')}
        </button>
      )}
    </div>
  );
}

// ---------- Материалы под описанием ----------

export function FileRow({ media }: { media: MediaView }) {
  const t = useT();
  const ext = fileExt(media.fileName);
  return (
    <a
      className={s.row}
      href={media.url ?? undefined}
      download={media.fileName || true}
      aria-disabled={!media.url}
    >
      <span className={s.rowIcon} data-ext={ext}>
        <FileIcon size={22} />
        {ext && <em>{ext}</em>}
      </span>
      <span className={s.rowText}>
        <strong>{media.fileName || t('Файл')}</strong>
        <span>
          {[ext, formatBytes(media.sizeBytes)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={s.rowAction}>
        <DownloadIcon size={18} /> {t('Скачать')}
      </span>
    </a>
  );
}

function LinkRow({ embed }: { embed: EmbedView }) {
  let host = embed.url;
  try {
    host = new URL(embed.url).hostname.replace(/^www\./, '');
  } catch {
    /* оставим адрес как есть */
  }
  return (
    <a
      className={s.row}
      href={embed.url}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
    >
      <span className={s.rowIcon}>
        <LinkIcon size={20} />
      </span>
      <span className={s.rowText}>
        <strong>{embed.title || host}</strong>
        <span>{embed.title ? host : embed.url}</span>
      </span>
      <span className={s.rowAction}>↗</span>
    </a>
  );
}

/**
 * Всё, что не поместилось сверху: другие видео (свои и YouTube), фото, аудио-плейлист,
 * файлы для скачивания и ссылки. Только у открытого поста.
 */
export function Materials({
  post,
  stage,
}: {
  post: PostView;
  stage: StageContent;
}) {
  const t = useT();
  if (post.locked) return null;
  const videos = post.media.filter(
    (m) =>
      m.kind === 'video' &&
      !(stage.type === 'video' && stage.media.id === m.id),
  );
  const embeds = post.embeds.filter(
    (e) => e.playerUrl && !(stage.type === 'embed' && stage.embed.id === e.id),
  );
  const photos =
    stage.type === 'photos'
      ? []
      : post.media.filter((m) => m.kind === 'image' && ready(m));
  // В слайд-шоу первое аудио играет музыкой: в список его не дублируем.
  const music =
    stage.type === 'photos' &&
    post.imageLayout === 'slideshow' &&
    stage.photos.length > 1
      ? post.media.find((m) => m.kind === 'audio' && ready(m))
      : undefined;
  const audios = post.media.filter(
    (m) =>
      m.kind === 'audio' &&
      ready(m) &&
      m.id !== music?.id &&
      !(stage.type === 'audio' && stage.media.id === m.id),
  );
  const files = post.media.filter((m) => m.kind === 'file');
  const links = post.embeds.filter((e) => !e.playerUrl);
  if (
    !videos.length &&
    !embeds.length &&
    !photos.length &&
    !audios.length &&
    !files.length &&
    !links.length
  )
    return null;

  return (
    <div className={s.materials}>
      {(videos.length > 0 || embeds.length > 0) && (
        <section>
          <h3 className={s.matTitle}>{t('Ещё видео')}</h3>
          <div className={s.videoGrid}>
            {videos.map((m) =>
              m.status === 'ready' ? (
                <VideoPlayer key={m.id} media={m} className={s.inlineVideo} />
              ) : (
                <div key={m.id} className={s.pending}>
                  {m.status === 'errored'
                    ? t('Видео не удалось обработать')
                    : t('Видео обрабатывается')}
                </div>
              ),
            )}
            {embeds.map((e) => (
              <EmbedPlayer key={e.id} embed={e} />
            ))}
          </div>
        </section>
      )}
      {photos.length > 0 && (
        <section>
          <h3 className={s.matTitle}>{t('Фото')}</h3>
          <div className={s.photoGrid}>
            {photos.map((m) => (
              <a
                key={m.id}
                href={m.url!}
                target="_blank"
                rel="noopener noreferrer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url!} alt="" loading="lazy" />
              </a>
            ))}
          </div>
        </section>
      )}
      {audios.length > 0 && (
        <section>
          <h3 className={s.matTitle}>
            {stage.type === 'audio' ? t('Ещё аудио') : t('Аудио')}
          </h3>
          <div className={s.list}>
            {audios.map((m) => (
              <AudioPlayer key={m.id} media={m} />
            ))}
          </div>
        </section>
      )}
      {files.length > 0 && (
        <section>
          <h3 className={s.matTitle}>{t('Файлы')}</h3>
          <div className={s.list}>
            {files.map((m) => (
              <FileRow key={m.id} media={m} />
            ))}
          </div>
        </section>
      )}
      {links.length > 0 && (
        <section>
          <h3 className={s.matTitle}>{t('Ссылки')}</h3>
          <div className={s.list}>
            {links.map((e) => (
              <LinkRow key={e.id} embed={e} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
