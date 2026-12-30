import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env';

const s3Client = new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY
  }
});

const s3PresignClient =
  env.S3_PUBLIC_ENDPOINT && env.S3_PUBLIC_ENDPOINT !== env.S3_ENDPOINT
    ? new S3Client({
        region: env.S3_REGION,
        endpoint: env.S3_PUBLIC_ENDPOINT,
        forcePathStyle: env.S3_FORCE_PATH_STYLE,
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY
        }
      })
    : s3Client;

function sanitizeFileName(fileName: string): string {
  const cleaned = fileName
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.length > 0 ? cleaned : 'document.pdf';
}

export interface PdfUploadPresignResult {
  uploadUrl: string;
  pdfKey: string;
  expiresInSeconds: number;
}

export async function createChapterPdfUploadUrl(params: {
  courseId: string;
  chapterId: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}): Promise<PdfUploadPresignResult> {
  const safeName = sanitizeFileName(params.fileName);
  const pdfKey = `courses/${params.courseId}/chapters/${params.chapterId}/${randomUUID()}-${safeName}`;
  const expiresInSeconds = 300;

  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: pdfKey,
    ContentType: params.contentType,
    ContentLength: params.fileSizeBytes
  });

  const uploadUrl = await getSignedUrl(s3PresignClient, command, {
    expiresIn: expiresInSeconds,
    signableHeaders: new Set(['content-length', 'content-type'])
  });

  return {
    uploadUrl,
    pdfKey,
    expiresInSeconds
  };
}

export async function createChapterPdfDownloadUrl(pdfKey: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: pdfKey
  });

  return getSignedUrl(s3PresignClient, command, {
    expiresIn: 600
  });
}

const MAX_OBJECT_DOWNLOAD_BYTES = 25 * 1024 * 1024;

export async function downloadObjectBuffer(
  objectKey: string,
  maxBytes: number = MAX_OBJECT_DOWNLOAD_BYTES
): Promise<Buffer> {
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: objectKey
  });

  const response = await s3Client.send(command);
  if (!response.Body) {
    throw new Error(`Object ${objectKey} returned an empty stream`);
  }
  if (typeof response.ContentLength === 'number' && response.ContentLength > maxBytes) {
    throw new Error(`Object ${objectKey} exceeds maximum allowed size of ${maxBytes} bytes`);
  }

  const bytes = await response.Body.transformToByteArray();
  if (bytes.byteLength > maxBytes) {
    throw new Error(`Object ${objectKey} exceeds maximum allowed size of ${maxBytes} bytes`);
  }
  return Buffer.from(bytes);
}

export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function deleteObjectBestEffort(objectKey: string | null | undefined): Promise<void> {
  if (!objectKey?.trim()) {
    return;
  }
  try {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: objectKey
      })
    );
  } catch {
    return;
  }
}