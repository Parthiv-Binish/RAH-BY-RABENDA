import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { fileTypeFromBuffer } from 'file-type';
import { config } from '../../config.js';

const enabled = Boolean(config.MEDIA_S3_BUCKET && config.MEDIA_S3_ACCESS_KEY_ID && config.MEDIA_S3_SECRET_ACCESS_KEY);
const client = enabled ? new S3Client({
  region: config.MEDIA_S3_REGION,
  ...(config.MEDIA_S3_ENDPOINT ? { endpoint: config.MEDIA_S3_ENDPOINT, forcePathStyle: true } : {}),
  credentials: {
    accessKeyId: config.MEDIA_S3_ACCESS_KEY_ID!,
    secretAccessKey: config.MEDIA_S3_SECRET_ACCESS_KEY!,
  },
}) : null;

export type UploadedObject = { contentType: string | undefined; contentLength: number | undefined; detectedContentType: string | undefined };

export function mediaStorageEnabled(): boolean {
  return enabled && client !== null;
}

function bucketName(): string {
  if (!client || !config.MEDIA_S3_BUCKET) throw new Error('Media object storage is not configured');
  return config.MEDIA_S3_BUCKET;
}

export async function createMediaUploadUrl(key: string, contentType: string): Promise<string> {
  if (!client) throw new Error('Media object storage is not configured');
  return getSignedUrl(client, new PutObjectCommand({
    Bucket: bucketName(), Key: key, ContentType: contentType,
  }), { expiresIn: config.MEDIA_UPLOAD_URL_TTL_SECONDS });
}

export async function inspectMediaObject(key: string): Promise<UploadedObject> {
  if (!client) throw new Error('Media object storage is not configured');
  const head = await client.send(new HeadObjectCommand({ Bucket: bucketName(), Key: key }));
  if (!head.ContentLength || head.ContentLength > 10 * 1024 * 1024) {
    return { contentType: head.ContentType, contentLength: head.ContentLength, detectedContentType: undefined };
  }
  const result = await client.send(new GetObjectCommand({ Bucket: bucketName(), Key: key }));
  const body = result.Body;
  if (!body) return { contentType: result.ContentType, contentLength: result.ContentLength, detectedContentType: undefined };
  const bytes = await body.transformToByteArray();
  const detected = await fileTypeFromBuffer(bytes);
  return {
    contentType: result.ContentType,
    contentLength: result.ContentLength,
    detectedContentType: detected?.mime,
  };
}

export async function deleteMediaObject(key: string): Promise<void> {
  if (!client) throw new Error('Media object storage is not configured');
  await client.send(new DeleteObjectCommand({ Bucket: bucketName(), Key: key }));
}

export async function publicMediaUrl(key: string): Promise<string> {
  if (config.MEDIA_PUBLIC_BASE_URL) {
    const base = config.MEDIA_PUBLIC_BASE_URL.replace(/\\/$/, '');
    const encodedKey = key.split('/').map((part) => encodeURIComponent(part)).join('/');
    return `${base}/${encodedKey}`;
  }
  if (!client) throw new Error('Public media URL is unavailable until object storage or a CDN is configured');
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucketName(), Key: key }), {
    expiresIn: config.MEDIA_SIGNED_GET_URL_TTL_SECONDS,
  });
}
