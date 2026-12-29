// Объектное хранилище для фото (и для видео в тестовом режиме без Mux).
// В проде S3-совместимое хранилище (Railway Bucket, Cloudflare R2, AWS S3);
// без настроек S3 файлы лежат на диске API, а подписанные ссылки ведут на сам API.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  DeleteObjectCommand,
  PutBucketCorsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export interface PresignedPut {
  url: string;
  headers: Record<string, string>;
}

export interface ObjectStorage {
  presignPut(key: string, contentType: string): Promise<PresignedPut>;
  /** downloadAs: отдать файл на скачивание под этим именем (Content-Disposition: attachment). */
  presignGet(key: string, ttlSec: number, downloadAs?: string): Promise<string>;
  /** Сохранить файл, который получил сам сервер (вложения писем). */
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Размер загруженного объекта или null, если его нет. */
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
}

/** Сколько живёт ссылка на загрузку файла. */
const PUT_TTL_SEC = 60 * 60;

/** Content-Disposition для скачивания: ASCII-запасное имя и полное в UTF-8 (RFC 6266). */
export function attachmentDisposition(name: string) {
  const clean = name.replace(/[\r\n"\\/]/g, '_').slice(0, 200) || 'file';
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

export class S3Storage implements ObjectStorage {
  private readonly s3: S3Client;

  constructor(
    private readonly bucket: string,
    opts: {
      endpoint?: string;
      region: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
    },
  ) {
    this.s3 = new S3Client({
      endpoint: opts.endpoint,
      region: opts.region,
      forcePathStyle: opts.forcePathStyle,
      credentials: {
        accessKeyId: opts.accessKeyId,
        secretAccessKey: opts.secretAccessKey,
      },
    });
  }

  /**
   * Браузер загружает файлы прямо в бакет, поэтому бакету нужен CORS для сайта.
   * Вызывается при старте API, если задан S3_CORS_ORIGINS; повторный вызов ничего не ломает.
   */
  async ensureCors(origins: string[]) {
    await this.s3.send(
      new PutBucketCorsCommand({
        Bucket: this.bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: origins,
              AllowedMethods: ['PUT', 'GET', 'HEAD'],
              AllowedHeaders: ['*'],
              ExposeHeaders: ['ETag'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
  }

  async presignPut(key: string, contentType: string): Promise<PresignedPut> {
    const url = await getSignedUrl(
      this.s3,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
      { expiresIn: PUT_TTL_SEC },
    );
    return { url, headers: { 'Content-Type': contentType } };
  }

  presignGet(
    key: string,
    ttlSec: number,
    downloadAs?: string,
  ): Promise<string> {
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ...(downloadAs !== undefined
          ? {
              ResponseContentDisposition: attachmentDisposition(downloadAs),
              // Файл не откроется в браузере как страница, даже если внутри HTML.
              ResponseContentType: 'application/octet-stream',
            }
          : {}),
      }),
      { expiresIn: ttlSec },
    );
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async size(key: string): Promise<number | null> {
    try {
      const head = await this.s3.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return head.ContentLength ?? 0;
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })
        .$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}

/**
 * Хранение на диске API для разработки и стенда без S3. Ссылки подписаны HMAC
 * и обслуживаются MediaLocalController (PUT и GET /media/local/:key).
 * На Railway без тома файлы пропадают при каждом деплое.
 */
export class LocalStorage implements ObjectStorage {
  constructor(
    private readonly dir: string,
    private readonly publicApiUrl: string,
    private readonly secret: string,
  ) {}

  private sign(method: 'GET' | 'PUT', key: string, exp: number) {
    return createHmac('sha256', this.secret)
      .update(`${method}\n${key}\n${exp}`)
      .digest('base64url');
  }

  private url(
    method: 'GET' | 'PUT',
    key: string,
    ttlSec: number,
    downloadAs?: string,
  ) {
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const sig = this.sign(method, key, exp);
    const dl =
      downloadAs !== undefined
        ? `&download=${encodeURIComponent(downloadAs || 'file')}`
        : '';
    return `${this.publicApiUrl}/media/local/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}${dl}`;
  }

  verify(method: 'GET' | 'PUT', key: string, exp: string, sig: string) {
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || expNum < Date.now() / 1000) return false;
    const expected = Buffer.from(this.sign(method, key, expNum));
    const given = Buffer.from(String(sig));
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /** Ключи вида creators/<id>/<id>.jpg; на диске без подпапок и без «..». */
  pathFor(key: string) {
    if (!/^[\w./-]+$/.test(key) || key.includes('..')) {
      throw new Error(`Bad storage key: ${key}`);
    }
    return resolve(this.dir, key.replaceAll('/', '__'));
  }

  presignPut(key: string, contentType: string): Promise<PresignedPut> {
    return Promise.resolve({
      url: this.url('PUT', key, PUT_TTL_SEC),
      headers: { 'Content-Type': contentType },
    });
  }

  presignGet(
    key: string,
    ttlSec: number,
    downloadAs?: string,
  ): Promise<string> {
    return Promise.resolve(this.url('GET', key, ttlSec, downloadAs));
  }

  async write(key: string, body: Readable, maxBytes: number) {
    await mkdir(this.dir, { recursive: true });
    let total = 0;
    const limit = async function* (src: Readable) {
      for await (const chunk of src) {
        total += (chunk as Buffer).length;
        if (total > maxBytes) throw new Error('too_large');
        yield chunk as Buffer;
      }
    };
    const path = this.pathFor(key);
    try {
      await pipeline(body, limit, createWriteStream(path));
    } catch (err) {
      await rm(path, { force: true });
      throw err;
    }
  }

  async put(key: string, body: Buffer): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.pathFor(key), body);
  }

  read(key: string) {
    return createReadStream(this.pathFor(key));
  }

  async size(key: string): Promise<number | null> {
    try {
      return (await stat(this.pathFor(key))).size;
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}
