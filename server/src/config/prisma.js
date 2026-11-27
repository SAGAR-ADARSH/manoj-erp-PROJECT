import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

// One client per process. Re-used by services and by tests (which import app.js).
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__mcaPrisma ??
  new PrismaClient({
    log: env.nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.nodeEnv !== 'production') {
  globalForPrisma.__mcaPrisma = prisma;
}

export default prisma;
