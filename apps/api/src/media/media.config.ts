import { resolve } from 'node:path';
import { LocalStorage, type ObjectStorage, S3Storage } from './storage.js';
import { FileVideoProvider, MuxVideoProvider } from './video.js';

const env = (name: string) => process.env[name]?.trim() || undefined;

export function publicApiUrl() {
  return (
    env('PUBLIC_API_URL') ?? `http://localhost:${env('PORT') ?? 4000}`
  ).replace(/\/$/, '');
}

/** S3, если заданы S3_BUCKET и ключи; иначе диск API (разработка, стенд без хранилища). */
export function createObjectStorage(): ObjectStorage {
  const bucket = env('S3_BUCKET');
  const accessKeyId = env('S3_ACCESS_KEY_ID');
  const secretAccessKey = env('S3_SECRET_ACCESS_KEY');
  if (bucket && accessKeyId && secretAccessKey) {
    return new S3Storage(bucket, {
      endpoint: env('S3_ENDPOINT'),
      region: env('S3_REGION') ?? 'auto',
      accessKeyId,
      secretAccessKey,
      forcePathStyle: env('S3_FORCE_PATH_STYLE') === 'true',
    });
  }
  return new LocalStorage(
    resolve(env('MEDIA_LOCAL_DIR') ?? '.media'),
    publicApiUrl(),
    env('JWT_SECRET') ?? 'dev-only-change-me',
  );
}

/** Mux, если заданы все ключи; иначе тестовый режим (видео как обычный файл). */
export function createVideoProvider() {
  const tokenId = env('MUX_TOKEN_ID');
  const tokenSecret = env('MUX_TOKEN_SECRET');
  const webhookSecret = env('MUX_WEBHOOK_SECRET');
  const signingKeyId = env('MUX_SIGNING_KEY_ID');
  const signingPrivateKey = env('MUX_SIGNING_PRIVATE_KEY');
  if (
    tokenId &&
    tokenSecret &&
    webhookSecret &&
    signingKeyId &&
    signingPrivateKey
  ) {
    return new MuxVideoProvider({
      tokenId,
      tokenSecret,
      webhookSecret,
      signingKeyId,
      signingPrivateKey,
      corsOrigin: env('WEB_ORIGIN') ?? '*',
    });
  }
  return new FileVideoProvider();
}
