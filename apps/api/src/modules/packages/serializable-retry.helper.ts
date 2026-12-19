import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export const MAX_SERIALIZATION_RETRIES = 3;

export function isSerializationError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const errObj = error as {
    code?: string;
    message?: string;
    meta?: { code?: string };
  };
  if (
    errObj.code === 'P2034' ||
    errObj.meta?.code === '40001' ||
    errObj.meta?.code === '40P01'
  ) {
    return true;
  }
  if (
    typeof errObj.message === 'string' &&
    (errObj.message.includes('deadlock detected') ||
      errObj.message.includes('write conflict or a deadlock'))
  ) {
    return true;
  }
  if (
    typeof errObj.message === 'string' &&
    errObj.message.includes('could not serialize access')
  ) {
    return true;
  }
  return false;
}

export async function runSerializableWithRetry<T>(
  prisma: PrismaService,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await prisma.$transaction((tx) => fn(tx), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      attempt += 1;
      if (!isSerializationError(error) || attempt >= MAX_SERIALIZATION_RETRIES) {
        throw error;
      }
    }
  }
}
