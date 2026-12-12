import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * MongoDB-compatible soft-delete filter: matches documents where deletedAt is
 * explicitly null OR unset (omitted from the document).
 */
export const notDeleted = {
  AND: [{ OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }] }],
};
