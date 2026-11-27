import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import AppError from '../utils/AppError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const localRoot = path.resolve(serverRoot, env.uploadDir);

/** Strip anything that could escape the target folder or break a URL. */
export const sanitizeFileName = (originalName = 'file') => {
  const ext = path.extname(originalName).toLowerCase().slice(0, 10);
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'file';
  return `${base}${ext}`;
};

export const buildKey = (folder, originalName) => {
  const safeFolder = String(folder || 'misc').replace(/[^a-zA-Z0-9-_]/g, '');
  return `${safeFolder}/${crypto.randomUUID()}-${sanitizeFileName(originalName)}`;
};

export const getStorageDriver = () => (env.storageDriver === 's3' ? 's3' : 'local');

/** Read the bytes whether Multer used memoryStorage (buffer) or diskStorage (path). */
const readBytes = async (file) => {
  if (!file) throw AppError.badRequest('No file provided');
  if (file.buffer) return file.buffer;
  if (file.path) return fs.readFile(file.path);
  throw AppError.badRequest('Uploaded file has no content');
};

// --------------------------------------------------------------------- local
const saveLocal = async (file, folder) => {
  const key = buildKey(folder, file.originalname);
  const target = path.join(localRoot, key);

  // Defence in depth: never write outside the uploads root.
  if (!target.startsWith(localRoot + path.sep)) {
    throw AppError.badRequest('Invalid upload path');
  }

  await fs.mkdir(path.dirname(target), { recursive: true });
  const bytes = await readBytes(file);
  await fs.writeFile(target, bytes);

  return { url: `/uploads/${key}`, key, provider: 'local', size: bytes.length };
};

// ------------------------------------------------------------------------ s3
let s3Client = null;

const assertS3Configured = () => {
  const { bucket, accessKeyId, secretAccessKey } = env.s3;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new AppError(
      500,
      'STORAGE_NOT_CONFIGURED',
      'STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY',
    );
  }
};

export const getS3Client = () => {
  if (s3Client) return s3Client;
  assertS3Configured();

  s3Client = new S3Client({
    region: env.s3.region,
    ...(env.s3.endpoint ? { endpoint: env.s3.endpoint } : {}),
    forcePathStyle: env.s3.forcePathStyle,
    credentials: {
      accessKeyId: env.s3.accessKeyId,
      secretAccessKey: env.s3.secretAccessKey,
    },
  });
  return s3Client;
};

/** Only used by tests, so a mocked client can be injected. */
export const __setS3Client = (client) => {
  s3Client = client;
};

const publicUrlFor = (key) => {
  if (env.s3.publicBaseUrl) return `${env.s3.publicBaseUrl.replace(/\/$/, '')}/${key}`;
  if (env.s3.endpoint) return `${env.s3.endpoint.replace(/\/$/, '')}/${env.s3.bucket}/${key}`;
  return `https://${env.s3.bucket}.s3.${env.s3.region}.amazonaws.com/${key}`;
};

const saveS3 = async (file, folder) => {
  const client = getS3Client();
  const key = buildKey(folder, file.originalname);
  const bytes = await readBytes(file);

  await client.send(
    new PutObjectCommand({
      Bucket: env.s3.bucket,
      Key: key,
      Body: bytes,
      ContentType: file.mimetype || 'application/octet-stream',
      ContentLength: bytes.length,
      // R2 and most S3-compatible providers reject per-object ACLs; the bucket
      // policy handles public read instead.
      Metadata: {
        originalname: encodeURIComponent(file.originalname || ''),
      },
    }),
  );

  return { url: publicUrlFor(key), key, provider: 's3', size: bytes.length };
};

// ------------------------------------------------------------------- public
/**
 * Persist an uploaded file.
 * @returns {Promise<{url: string, key: string, provider: 'local'|'s3', size: number}>}
 */
export const saveFile = async (file, folder = 'misc') => {
  if (!file) throw AppError.badRequest('No file provided');
  if (!file.originalname) throw AppError.badRequest('Uploaded file has no name');

  return getStorageDriver() === 's3' ? saveS3(file, folder) : saveLocal(file, folder);
};

/** Delete by the URL we handed out (local path or public S3 URL). */
export const deleteFile = async (fileUrl) => {
  if (!fileUrl) return { deleted: false, reason: 'empty' };

  // Local: /uploads/<folder>/<name>
  if (fileUrl.startsWith('/uploads/')) {
    const relative = fileUrl.replace(/^\/uploads\//, '');
    const target = path.join(localRoot, relative);
    if (!target.startsWith(localRoot + path.sep)) {
      return { deleted: false, reason: 'outside-root' };
    }
    try {
      await fs.unlink(target);
      return { deleted: true, provider: 'local' };
    } catch (err) {
      if (err.code === 'ENOENT') return { deleted: false, reason: 'not-found' };
      throw err;
    }
  }

  // Remote: derive the object key from the configured public base (or the URL path)
  if (getStorageDriver() === 's3' || /^https?:\/\//.test(fileUrl)) {
    let key = null;
    if (env.s3.publicBaseUrl && fileUrl.startsWith(env.s3.publicBaseUrl)) {
      key = fileUrl.slice(env.s3.publicBaseUrl.replace(/\/$/, '').length + 1);
    } else {
      const url = new URL(fileUrl);
      key = decodeURIComponent(url.pathname.replace(/^\//, ''));
      if (key.startsWith(`${env.s3.bucket}/`)) key = key.slice(env.s3.bucket.length + 1);
    }
    if (!key) return { deleted: false, reason: 'unparseable' };

    try {
      await getS3Client().send(new DeleteObjectCommand({ Bucket: env.s3.bucket, Key: key }));
      return { deleted: true, provider: 's3', key };
    } catch (err) {
      return { deleted: false, reason: err.name || 's3-error' };
    }
  }

  return { deleted: false, reason: 'unsupported' };
};

export default { saveFile, deleteFile, getStorageDriver, sanitizeFileName, buildKey, getS3Client, __setS3Client };
