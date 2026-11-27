import fs from 'node:fs';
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

const ensureDir = (dir) => {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

const buildStorage = (subfolder) =>
  multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        cb(null, ensureDir(path.join(env.uploadDir, subfolder)));
      } catch (err) {
        cb(err);
      }
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = path
        .basename(file.originalname, ext)
        .replace(/[^a-z0-9-_]+/gi, '-')
        .slice(0, 60) || 'file';
      cb(null, `${Date.now()}-${base}${ext}`);
    },
  });

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIME.has(file.mimetype)) {
    return cb(new Error(`UNSUPPORTED_FILE_TYPE: Allowed types are PDF, DOC, DOCX, PNG, JPG`));
  }
  return cb(null, true);
};

const baseOptions = (subfolder) => ({
  storage: buildStorage(subfolder),
  limits: { fileSize: env.maxUploadBytes, files: 1 },
  fileFilter,
});

export const uploadSubmission = multer(baseOptions('submissions'));
export const uploadAssignment = multer(baseOptions('assignments'));
export const uploadNote = multer(baseOptions('notes'));
export const uploadAvatar = multer(baseOptions('avatars'));

export default { uploadSubmission, uploadAssignment, uploadNote, uploadAvatar };
