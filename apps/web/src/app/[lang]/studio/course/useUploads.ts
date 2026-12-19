'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MEDIA_LIMITS,
  type MediaKind,
  type MediaView,
  type UploadTicket,
} from '@crevo/shared';
import { api, errorText, putFile } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import type { Item } from '../post/PostEditor';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Загрузка фото и видео в редакторах курса (файлы урока, обложка курса): как в редакторе поста.
 * Файлы, уже сохранённые на сервере (saved), удаляет сохранение, а не кнопка ✕.
 */
export function useUploads() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const saved = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((list) =>
      list.map((it) => (it.key === key ? { ...it, ...p } : it)),
    );

  async function poll(key: string, mediaId: string) {
    for (let i = 0; i < 180 && alive.current; i++) {
      await sleep(i < 10 ? 3000 : 10_000);
      try {
        const m = await api<MediaView>(`/media/${mediaId}`, { auth: true });
        patch(key, { media: m });
        if (m.status === 'ready' || m.status === 'errored') return;
      } catch {
        /* сеть моргнула */
      }
    }
  }

  /** Показать уже сохранённые файлы. */
  function load(media: MediaView[]) {
    saved.current = new Set(media.map((m) => m.id));
    setItems(media.map((m) => ({ key: m.id, kind: m.kind, media: m })));
    for (const m of media) if (m.status === 'processing') void poll(m.id, m.id);
  }

  async function upload(file: File, only?: MediaKind) {
    const kind: MediaKind | null = file.type.startsWith('video/')
      ? 'video'
      : file.type.startsWith('image/')
        ? 'image'
        : null;
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const preview = URL.createObjectURL(file);
    setItems((list) => [
      ...(only ? [] : list),
      { key, kind: kind ?? 'image', preview, progress: 0 },
    ]);
    const fail = (msg: string) =>
      patch(key, { error: msg, progress: undefined });
    if (
      !kind ||
      (only && kind !== only) ||
      !(MEDIA_LIMITS[kind].contentTypes as readonly string[]).includes(
        file.type,
      )
    )
      return fail(t('Формат не поддерживается'));
    if (file.size > MEDIA_LIMITS[kind].maxBytes)
      return fail(
        t(
          'Больше {0} МБ',
          Math.round(MEDIA_LIMITS[kind].maxBytes / 1024 / 1024),
        ),
      );
    try {
      const ticket = await api<UploadTicket>('/media/uploads', {
        auth: true,
        body: {
          kind,
          contentType: file.type,
          sizeBytes: file.size,
          fileName: file.name,
        },
      });
      patch(key, { media: ticket.media });
      await putFile(ticket.upload.url, file, ticket.upload.headers, (p) =>
        patch(key, { progress: p }),
      );
      const done = await api<MediaView>(`/media/${ticket.media.id}/complete`, {
        method: 'POST',
        auth: true,
      });
      patch(key, { media: done, progress: undefined });
      if (done.status === 'processing') void poll(key, done.id);
    } catch (err) {
      fail(errorText(err));
    }
  }

  function remove(it: Item) {
    setItems((list) => list.filter((x) => x.key !== it.key));
    if (it.preview) URL.revokeObjectURL(it.preview);
    if (it.media && !saved.current.has(it.media.id))
      void api(`/media/${it.media.id}`, { method: 'DELETE', auth: true }).catch(
        () => undefined,
      );
  }

  function move(index: number, delta: number) {
    setItems((list) => {
      const next = [...list];
      const [it] = next.splice(index, 1);
      next.splice(index + delta, 0, it);
      return next;
    });
  }

  const uploading = items.some((it) => it.progress !== undefined && !it.error);
  const ids = items.flatMap((it) =>
    it.media && !it.error ? [it.media.id] : [],
  );
  /** После сохранения: текущие файлы считаются сохранёнными. */
  const markSaved = () => {
    saved.current = new Set(ids);
  };
  return { items, load, upload, remove, move, uploading, ids, markSaved };
}
