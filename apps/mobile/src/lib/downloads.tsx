import { t } from './i18n';
import * as FS from 'expo-file-system/legacy';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import type { DownloadsCheck, PostDownload } from '@crevo/shared';
import { api, ApiRequestError, type FeedItem } from './api';

/**
 * Скачанные видео для просмотра без интернета.
 * Файлы лежат в папке приложения (documentDirectory/downloads), список в index.json рядом.
 * Смотреть можно до offlineUntil (не дольше подписки); при каждом выходе в сеть
 * приложение спрашивает сервер, что ещё можно смотреть, продлевает срок или удаляет файлы.
 */

export type DownloadEntry = {
  postId: string;
  title: string;
  creator: { handle: string; displayName: string; avatarUrl: string | null };
  /** Локальные файлы видео поста, по порядку. */
  files: {
    mediaId: string;
    uri: string;
    durationSec: number | null;
    width: number | null;
    height: number | null;
  }[];
  /** Локальная копия обложки, если она была. */
  posterUri: string | null;
  sizeBytes: number;
  downloadedAt: string;
  offlineUntil: string;
  /** Где зритель остановился в офлайне. */
  positionSec: number;
};

type State = {
  supported: boolean;
  entries: DownloadEntry[];
  /** Идущие загрузки: postId -> доля 0..1. */
  progress: Record<string, number>;
  download: (post: FeedItem) => Promise<void>;
  remove: (postId: string) => Promise<void>;
  /** Сверить с сервером. Без сети ничего не меняет. */
  sync: () => Promise<void>;
  savePosition: (postId: string, positionSec: number) => void;
};

const supported = Platform.OS === 'ios' || Platform.OS === 'android';
const DIR = `${FS.documentDirectory ?? ''}downloads/`;
const INDEX = `${DIR}index.json`;

export const isExpired = (e: DownloadEntry, now = Date.now()) =>
  new Date(e.offlineUntil).getTime() <= now;

async function readIndex(): Promise<DownloadEntry[]> {
  if (!supported) return [];
  try {
    const raw = await FS.readAsStringAsync(INDEX);
    return JSON.parse(raw) as DownloadEntry[];
  } catch {
    return [];
  }
}

async function writeIndex(entries: DownloadEntry[]) {
  await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(
    () => undefined,
  );
  await FS.writeAsStringAsync(INDEX, JSON.stringify(entries));
}

async function deleteFiles(postId: string) {
  await FS.deleteAsync(`${DIR}${postId}/`, { idempotent: true }).catch(
    () => undefined,
  );
}

/** При выходе из аккаунта: скачанное принадлежит аккаунту, удаляем всё. */
export async function clearAllDownloads() {
  if (!supported) return;
  await FS.deleteAsync(DIR, { idempotent: true }).catch(() => undefined);
}

const Ctx = createContext<State | null>(null);

export function DownloadsProvider({
  children,
  userId,
}: {
  children: ReactNode;
  userId: string | null;
}) {
  const [entries, setEntries] = useState<DownloadEntry[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const commit = useCallback(async (next: DownloadEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
    await writeIndex(next);
  }, []);

  const remove = useCallback(
    async (postId: string) => {
      await deleteFiles(postId);
      await commit(entriesRef.current.filter((e) => e.postId !== postId));
    },
    [commit],
  );

  const sync = useCallback(async () => {
    const list = entriesRef.current;
    if (list.length === 0) return;
    let res: DownloadsCheck;
    try {
      res = await api<DownloadsCheck>('/me/downloads/check', {
        body: { postIds: list.map((e) => e.postId) },
      });
    } catch {
      return; // нет сети: живём по сохранённым срокам
    }
    const byId = new Map(res.items.map((i) => [i.postId, i]));
    const keep: DownloadEntry[] = [];
    for (const e of list) {
      const check = byId.get(e.postId);
      if (check?.allowed && check.offlineUntil) {
        keep.push({ ...e, offlineUntil: check.offlineUntil });
      } else {
        await deleteFiles(e.postId);
      }
    }
    await commit(keep);
  }, [commit]);

  // Загрузка списка при входе и сверка с сервером. Просроченное удаляем сразу.
  useEffect(() => {
    if (!userId) return;
    void (async () => {
      const list = await readIndex();
      const alive = list.filter((e) => !isExpired(e));
      for (const e of list) if (isExpired(e)) await deleteFiles(e.postId);
      await commit(alive);
      await sync();
    })();
  }, [userId, commit, sync]);

  const download = useCallback(
    async (post: FeedItem) => {
      if (!supported)
        throw new ApiRequestError(0, 'unsupported', 'unsupported');
      if (progress[post.id] !== undefined) return;
      setProgress((p) => ({ ...p, [post.id]: 0 }));
      const folder = `${DIR}${post.id}/`;
      try {
        const ticket = await api<PostDownload>(`/posts/${post.id}/download`, {
          method: 'POST',
        });
        await FS.makeDirectoryAsync(folder, { intermediates: true });
        const files: DownloadEntry['files'] = [];
        let size = 0;
        for (const [i, item] of ticket.items.entries()) {
          const target = `${folder}${item.mediaId}.mp4`;
          const task = FS.createDownloadResumable(
            item.url,
            target,
            {},
            ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
              const part =
                totalBytesExpectedToWrite > 0
                  ? totalBytesWritten / totalBytesExpectedToWrite
                  : 0;
              setProgress((p) => ({
                ...p,
                [post.id]: (i + part) / ticket.items.length,
              }));
            },
          );
          const res = await task.downloadAsync();
          if (!res || res.status >= 400) {
            throw new ApiRequestError(
              res?.status ?? 0,
              'download_failed',
              'download_failed',
            );
          }
          const info = await FS.getInfoAsync(res.uri);
          size += info.exists ? (info.size ?? 0) : 0;
          files.push({
            mediaId: item.mediaId,
            uri: res.uri,
            durationSec: item.durationSec,
            width: item.width,
            height: item.height,
          });
        }
        // Обложка: подписанная ссылка скоро истечёт, поэтому храним копию.
        const poster = post.media.find((m) => m.posterUrl)?.posterUrl;
        let posterUri: string | null = null;
        if (poster) {
          const p = await FS.downloadAsync(poster, `${folder}poster.jpg`).catch(
            () => null,
          );
          posterUri = p && p.status < 400 ? p.uri : null;
        }
        const entry: DownloadEntry = {
          postId: post.id,
          title: post.title,
          creator: {
            handle: post.creator.handle,
            displayName: post.creator.displayName,
            avatarUrl: post.creator.avatarUrl,
          },
          files,
          posterUri,
          sizeBytes: size,
          downloadedAt: new Date().toISOString(),
          offlineUntil: ticket.offlineUntil,
          positionSec: post.stats.myProgress?.positionSec ?? 0,
        };
        await commit([
          entry,
          ...entriesRef.current.filter((e) => e.postId !== post.id),
        ]);
      } catch (err) {
        await deleteFiles(post.id);
        throw err;
      } finally {
        setProgress(({ [post.id]: _, ...rest }) => rest);
      }
    },
    [commit, progress],
  );

  const savePosition = useCallback(
    (postId: string, positionSec: number) => {
      const next = entriesRef.current.map((e) =>
        e.postId === postId ? { ...e, positionSec } : e,
      );
      void commit(next);
    },
    [commit],
  );

  const value = useMemo(
    () => ({
      supported,
      entries,
      progress,
      download,
      remove,
      sync,
      savePosition,
    }),
    [entries, progress, download, remove, sync, savePosition],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDownloads() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDownloads вне DownloadsProvider');
  return ctx;
}

export function formatSize(bytes: number) {
  if (bytes >= 1024 ** 3) return t('{0} ГБ', (bytes / 1024 ** 3).toFixed(1));
  return t('{0} МБ', Math.max(1, Math.round(bytes / 1024 ** 2)));
}
