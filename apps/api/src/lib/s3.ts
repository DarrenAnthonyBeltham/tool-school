import { randomUUID } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

  const uploadUrl = await getSignedUrl(s3Client, command, {
    expiresIn: expiresInSeconds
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

  return getSignedUrl(s3Client, command, {
    expiresIn: 600
  });
}

export async function downloadObjectBuffer(objectKey: string): Promise<Buffer> {
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: objectKey
  });

  const response = await s3Client.send(command);
  if (!response.Body) {
    throw new Error(`Object ${objectKey} returned an empty stream`);
  }

  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}