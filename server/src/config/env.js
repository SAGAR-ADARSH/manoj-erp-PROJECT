import 'dotenv/config';

const required = (key, fallback) => {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 5000),
  databaseUrl: required('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/mca_erp?schema=public'),
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 10),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  isTest: (process.env.NODE_ENV ?? 'development') === 'test',
  isProd: (process.env.NODE_ENV ?? 'development') === 'production',
};

if (env.isProd && env.jwtSecret.startsWith('dev-only')) {
  throw new Error('JWT_SECRET must be set to a strong value in production');
}
