import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import pino from 'pino';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { notFoundHandler, errorHandler } from './middlewares/error.js';
import { apiLimiter } from './middlewares/rateLimit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverRoot, '..');

export const logger = pino({
  level: env.isTest ? 'silent' : env.logLevel,
  base: { service: 'mca-erp-api' },
});

export const createApp = () => {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    }),
  );

  app.use(
    cors({
      origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
        customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : 'info'),
      }),
    );
  }

  // Uploaded files: served statically, but never sniffed or cached as HTML.
  const uploadsDir = path.resolve(serverRoot, env.uploadDir);
  fs.mkdirSync(path.join(uploadsDir, 'submissions'), { recursive: true });
  fs.mkdirSync(path.join(uploadsDir, 'assignments'), { recursive: true });
  fs.mkdirSync(path.join(uploadsDir, 'notes'), { recursive: true });
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('Cache-Control', 'private, max-age=3600');
      },
    }),
  );

  app.use('/api/v1', apiLimiter, routes);

  app.get('/', (_req, res) =>
    res.json({
      success: true,
      data: { name: 'MCA Academic ERP API', version: '1.0.0', docs: '/api/v1/health' },
      message: 'API is running',
    }),
  );

  // Optional: serve the vanilla-JS frontend from the same origin (no CORS needed).
  if (fs.existsSync(path.join(repoRoot, 'index.html'))) {
    app.use(express.static(repoRoot, { extensions: ['html'], index: 'index.html' }));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default createApp;
