import { prisma } from '../config/prisma.js';
import { sendSuccess } from '../utils/response.js';
import asyncHandler from '../utils/asyncHandler.js';

const startedAt = Date.now();

/** GET /api/v1/health - liveness + a real database round-trip. */
export const health = asyncHandler(async (_req, res) => {
  let database = 'down';
  let latencyMs = null;
  try {
    const t0 = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    latencyMs = Date.now() - t0;
    database = 'up';
  } catch {
    database = 'down';
  }

  const payload = {
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    dbLatencyMs: latencyMs,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version ?? '1.0.0',
  };

  return sendSuccess(res, payload, 'Service healthy', database === 'up' ? 200 : 503);
});

export default { health };
