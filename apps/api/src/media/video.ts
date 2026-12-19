// Видео: Mux (Direct Upload + подписанное воспроизведение, без DRM по решению владельца).
// Без ключей Mux работает тестовый режим: видео хранится как обычный файл в ObjectStorage.
import { createHmac, createSign, timingSafeEqual } from 'node:crypto';

export const VIDEO_PROVIDER = Symbol('VIDEO_PROVIDER');

export interface VideoPlayback {
  streamUrl: string;
  posterUrl: string;
}

export interface MuxConfig {
  tokenId: string;
  tokenSecret: string;
  webhookSecret: string;
  signingKeyId: string;
  /** Приватный ключ подписи из Mux: PEM, как есть или в base64. */
  signingPrivateKey: string;
  /** Откуда браузер загружает файл (CORS у Mux). */
  corsOrigin: string;
}

export interface VideoProvider {
  readonly kind: 'mux' | 'file';
}

/** Тестовый режим: видео загружается в ObjectStorage и отдаётся файлом целиком. */
export class FileVideoProvider implements VideoProvider {
  readonly kind = 'file' as const;
}

const MUX_API = 'https://api.mux.com';
/** Какие MP4-копии просим у Mux для скачивания, в порядке предпочтения. */
export const DOWNLOAD_RENDITIONS = ['720p', '480p'] as const;

export class MuxVideoProvider implements VideoProvider {
  readonly kind = 'mux' as const;
  private readonly privateKey: string;

  constructor(
    private readonly cfg: MuxConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    const raw = cfg.signingPrivateKey.trim();
    this.privateKey = raw.startsWith('-----')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8');
  }

  private async call<T>(method: string, path: string, body?: unknown) {
    const auth = Buffer.from(
      `${this.cfg.tokenId}:${this.cfg.tokenSecret}`,
    ).toString('base64');
    const res = await this.fetchImpl(`${MUX_API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(
        `Mux ${method} ${path}: ${res.status} ${await res.text()}`,
      );
    }
    return res.status === 204 || res.status === 404
      ? null
      : ((await res.json()) as T);
  }

  /** Создаёт Direct Upload; mediaId уходит в passthrough и возвращается в вебхуках. */
  async createUpload(mediaId: string) {
    const res = await this.call<{ data: { id: string; url: string } }>(
      'POST',
      '/video/v1/uploads',
      {
        cors_origin: this.cfg.corsOrigin,
        new_asset_settings: {
          playback_policies: ['signed'],
          passthrough: mediaId,
          // MP4-копии для скачивания в приложение. 480p на случай, если исходник меньше 720p (Mux не увеличивает).
          static_renditions: DOWNLOAD_RENDITIONS.map((resolution) => ({
            resolution,
          })),
        },
      },
    );
    if (!res) throw new Error('Mux upload not created');
    return { uploadId: res.data.id, url: res.data.url };
  }

  async deleteAsset(assetId: string) {
    await this.call('DELETE', `/video/v1/assets/${assetId}`);
  }

  async cancelUpload(uploadId: string) {
    await this.call('PUT', `/video/v1/uploads/${uploadId}/cancel`).catch(
      () => undefined, // уже завершена или отменена
    );
  }

  /**
   * Прямой эфир: ключ для OBS, подписанный playback id и запись в ассет (тоже подписанный).
   * passthrough = id эфира у нас. reconnect_window: сигнал пропал меньше чем на минуту — эфир продолжается.
   */
  async createLiveStream(liveId: string) {
    const res = await this.call<{
      data: {
        id: string;
        stream_key: string;
        playback_ids?: { id: string; policy: string }[];
      };
    }>('POST', '/video/v1/live-streams', {
      playback_policies: ['signed'],
      passthrough: liveId,
      latency_mode: 'low',
      reconnect_window: 60,
      new_asset_settings: {
        playback_policies: ['signed'],
        passthrough: liveId,
      },
    });
    if (!res) throw new Error('Mux live stream not created');
    const playback = res.data.playback_ids?.find((p) => p.policy === 'signed');
    if (!playback) throw new Error('Mux live stream has no signed playback id');
    return {
      liveStreamId: res.data.id,
      streamKey: res.data.stream_key,
      playbackId: playback.id,
    };
  }

  /** Автор нажал «Завершить»: Mux сразу закрывает запись и сообщает плеерам, что эфир окончен. */
  async completeLiveStream(liveStreamId: string) {
    await this.call('PUT', `/video/v1/live-streams/${liveStreamId}/complete`);
  }

  /** Эфир окончен: ключ больше не принимает сигнал (один эфир = один ключ). */
  async disableLiveStream(liveStreamId: string) {
    await this.call('PUT', `/video/v1/live-streams/${liveStreamId}/disable`);
  }

  async deleteLiveStream(liveStreamId: string) {
    await this.call('DELETE', `/video/v1/live-streams/${liveStreamId}`);
  }

  /** Новый ключ трансляции, если старый попал в чужие руки. */
  async resetStreamKey(liveStreamId: string) {
    const res = await this.call<{ data: { stream_key: string } }>(
      'POST',
      `/video/v1/live-streams/${liveStreamId}/reset-stream-key`,
    );
    if (!res) throw new Error('Mux live stream not found');
    return res.data.stream_key;
  }

  /** JWT RS256 для подписанного воспроизведения: aud v = видео, t = картинка-превью. */
  private token(playbackId: string, aud: 'v' | 't', exp: number) {
    const enc = (o: object) =>
      Buffer.from(JSON.stringify(o)).toString('base64url');
    const head = enc({ alg: 'RS256', typ: 'JWT', kid: this.cfg.signingKeyId });
    const body = enc({ sub: playbackId, aud, exp, kid: this.cfg.signingKeyId });
    const sig = createSign('RSA-SHA256')
      .update(`${head}.${body}`)
      .sign(this.privateKey, 'base64url');
    return `${head}.${body}.${sig}`;
  }

  playback(playbackId: string, expiresAt: Date): VideoPlayback {
    const exp = Math.floor(expiresAt.getTime() / 1000);
    return {
      streamUrl: `https://stream.mux.com/${playbackId}.m3u8?token=${this.token(playbackId, 'v', exp)}`,
      posterUrl: `https://image.mux.com/${playbackId}/thumbnail.jpg?token=${this.token(playbackId, 't', exp)}`,
    };
  }

  /** MP4-копии для видео, загруженных до появления скачивания. Уже созданные Mux отклонит: это не ошибка. */
  async requestDownloadRenditions(assetId: string) {
    for (const resolution of DOWNLOAD_RENDITIONS) {
      await this.call('POST', `/video/v1/assets/${assetId}/static-renditions`, {
        resolution,
      }).catch(() => undefined);
    }
  }

  /** Подписанная ссылка на MP4-файл для скачивания (тот же токен, что у потока). */
  downloadUrl(playbackId: string, rendition: string, expiresAt: Date) {
    const exp = Math.floor(expiresAt.getTime() / 1000);
    return `https://stream.mux.com/${playbackId}/${rendition}.mp4?token=${this.token(playbackId, 'v', exp)}`;
  }

  /** Заголовок mux-signature: "t=<unix>,v1=<hex hmac sha256 от `${t}.${body}`>". */
  verifyWebhook(rawBody: Buffer, header: string | undefined, now = Date.now()) {
    if (!header) return false;
    const parts = Object.fromEntries(
      header.split(',').map((p) => p.split('=', 2) as [string, string]),
    );
    const t = Number(parts.t);
    // Защита от повтора старого запроса: не старше 5 минут.
    if (!parts.v1 || !Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) {
      return false;
    }
    const expected = createHmac('sha256', this.cfg.webhookSecret)
      .update(`${parts.t}.`)
      .update(rawBody)
      .digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(parts.v1);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
