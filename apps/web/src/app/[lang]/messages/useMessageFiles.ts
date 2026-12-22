'use client';

import { useEffect, useRef, useState } from 'react';
import {
  isAllowedMediaType,
  MAX_MEDIA_PER_MESSAGE,
  MEDIA_LIMITS,
  mediaKindForFile,
  type MediaKind,
  type MediaView,
  type UploadTicket,
} from '@crevo/shared';
import { api, errorText, putFile } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { audioDuration } from '../studio/post/PostEditor';

export type MessageFile = {
  key: string;
  kind: MediaKind;
  name: string;
  preview?: string;
  /** Доля загрузки; undefined, когда файл уже на сервере. */
  progress?: number;
  media?: MediaView;
  error?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Файлы сообщения. Отправленное сообщение не меняется, поэтому отправить можно, только когда
 * все файлы готовы (видео дождалось обработки).
 */
export function useMessageFiles() {
  const t = useT();
  const [files, setFiles] = useState<MessageFile[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patch = (key: string, p: Partial<MessageFile>) =>
    setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...p } : f)));

  async function upload(file: File) {
    const { kind, contentType } = mediaKindForFile(file.type, file.name);
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setFiles((list) => [
      ...list,
      {
        key,
        kind,
        name: file.name,
        preview: kind === 'image' ? URL.createObjectURL(file) : undefined,
        progress: 0,
      },
    ]);
    const fail = (error: string) => patch(key, { error, progress: undefined });
    if (!isAllowedMediaType(kind, contentType, file.name))
      return fail(t('Такие файлы загружать нельзя'));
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
          contentType,
          sizeBytes: file.size,
          fileName: file.name,
          durationSec: kind === 'audio' ? await audioDuration(file) : undefined,
        },
      });
      patch(key, { media: ticket.media });
      await putFile(ticket.upload.url, file, ticket.upload.headers, (p) =>
        patch(key, { progress: p }),
      );
      let media = await api<MediaView>(`/media/${ticket.media.id}/complete`, {
        method: 'POST',
        auth: true,
      });
      patch(key, { media, progress: undefined });
      while (media.status === 'processing' && alive.current) {
        await sleep(3000);
        media = await api<MediaView>(`/media/${media.id}`, { auth: true });
        patch(key, { media });
      }
      if (media.status === 'errored') fail(t('Не удалось обработать файл'));
    } catch (err) {
      fail(errorText(err));
    }
  }

  function add(list: FileList | File[]) {
    for (const f of [...list].slice(0, MAX_MEDIA_PER_MESSAGE - files.length))
      void upload(f);
  }

  function remove(f: MessageFile) {
    setFiles((list) => list.filter((x) => x.key !== f.key));
    if (f.preview) URL.revokeObjectURL(f.preview);
    if (f.media)
      void api(`/media/${f.media.id}`, { method: 'DELETE', auth: true }).catch(
        () => undefined,
      );
  }

  /** После отправки: файлы теперь принадлежат сообщению. */
  function clear() {
    for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
    setFiles([]);
  }

  return {
    files,
    add,
    remove,
    clear,
    full: files.length >= MAX_MEDIA_PER_MESSAGE,
    ready: files.every((f) => f.media?.status === 'ready' && !f.error),
    ids: files.flatMap((f) => (f.media ? [f.media.id] : [])),
  };
}
