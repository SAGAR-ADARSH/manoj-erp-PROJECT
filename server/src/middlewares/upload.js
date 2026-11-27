import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';

const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
]);

const ALLOWED_EXT = new Set(['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg']);

const CSV_MIME = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain']);

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIME.has(file.mimetype)) {
    return cb(new Error('UNSUPPORTED_FILE_TYPE: Allowed types are PDF, DOC, DOCX, PNG, JPG'));
  }
  return cb(null, true);
};

const csvFileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext !== '.csv' || !CSV_MIME.has(file.mimetype)) {
    return cb(new Error('UNSUPPORTED_FILE_TYPE: Only .csv files are accepted here'));
  }
  return cb(null, true);
};

/**
 * Files are held in memory and handed to storage.service.js, which decides
 * whether they land on local disk (STORAGE_DRIVER=local) or in S3/R2 (s3).
 */
const memoryUpload = (filter) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.maxUploadBytes, files: 1 },
    fileFilter: filter,
  });

export const uploadSubmission = memoryUpload(fileFilter);
export const uploadAssignment = memoryUpload(fileFilter);
export const uploadNote = memoryUpload(fileFilter);
export const uploadAvatar = memoryUpload(fileFilter);
export const uploadCsv = memoryUpload(csvFileFilter);

export default { uploadSubmission, uploadAssignment, uploadNote, uploadAvatar, uploadCsv };
