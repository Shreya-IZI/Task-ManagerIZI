import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

export interface StoredFileResult {
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  url: string;
}

let s3Client: S3Client | null = null;

function getS3Client(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY || '',
        secretAccessKey: env.S3_SECRET_KEY || '',
      },
    });
  }
  return s3Client;
}

export async function storeUploadedFile(
  file: Express.Multer.File,
  folder: string
): Promise<StoredFileResult> {
  const ext = path.extname(file.originalname).toLowerCase();
  const safeBase = path
    .basename(file.originalname, ext)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeBase}${ext}`;
  const storageKey = `${folder}/${uniqueName}`;

  if (env.STORAGE_DRIVER === 's3' && env.S3_ACCESS_KEY && env.S3_SECRET_KEY) {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
        Body: file.buffer,
        ContentType: file.mimetype,
      })
    );
    const endpoint = (env.S3_ENDPOINT || '').replace(/\/$/, '');
    const url = endpoint ? `${endpoint}/${env.S3_BUCKET}/${storageKey}` : `s3://${env.S3_BUCKET}/${storageKey}`;
    return {
      fileName: uniqueName,
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageKey,
      url,
    };
  }

  const targetDir = path.resolve(env.UPLOAD_DIR, folder);
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, uniqueName);
  await fs.writeFile(targetPath, file.buffer);

  return {
    fileName: uniqueName,
    originalName: file.originalname,
    mimeType: file.mimetype,
    sizeBytes: file.size,
    storageKey,
    url: `/uploads/${storageKey}`,
  };
}
