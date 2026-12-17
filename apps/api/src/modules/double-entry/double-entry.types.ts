export interface JournalLineInput {
  debitAccount?: string | null;
  creditAccount?: string | null;
  amount: string;
}

export interface CreateDoubleEntryBatchInput {
  batchType: string;
  referenceType: string;
  referenceId: string;
  idempotencyKey: string;
  actorId: string;
  reason?: string;
  ipAddress?: string;
  entries: JournalLineInput[];
}

export interface DoubleEntryBatchResult<TBatch = unknown> {
  batch: TBatch;
  deduplicated: boolean;
}

const SCALE_4 = 10_000n;
// PostgreSQL DECIMAL(18, 4) max value: 99,999,999,999,999.9999 (10^18 - 1 scaled units)
export const MAX_DECIMAL_18_4_SCALED = 10n ** 18n - 1n;
const AMOUNT_REGEX = /^\d+(\.\d{1,4})?$/;

/**
 * Parses a strictly string-based positive USDT amount (up to 4 decimal places)
 * into scaled BigInt units (10^-4), enforcing PostgreSQL DECIMAL(18, 4) bounds.
 */
export function parsePositiveUsdt4(value: string): bigint {
  if (typeof value !== 'string') {
    throw new Error('Invalid USDT amount: must be a decimal string (e.g. "100.0000").');
  }

  const raw = value.trim();
  if (!AMOUNT_REGEX.test(raw)) {
    throw new Error(`Invalid USDT amount "${raw}": must be a positive decimal string with at most 4 decimals.`);
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = fracPart.padEnd(4, '0');
  const scaled = BigInt(wholePart) * SCALE_4 + BigInt(paddedFrac);

  if (scaled <= 0n) {
    throw new Error(`Invalid USDT amount "${raw}": must be greater than 0.`);
  }

  if (scaled > MAX_DECIMAL_18_4_SCALED) {
    throw new Error(`Invalid USDT amount "${raw}": exceeds PostgreSQL DECIMAL(18,4) maximum.`);
  }

  return scaled;
}

/**
 * Formats scaled BigInt units (10^-4) back to a fixed 4-decimal string for Prisma Decimal(18, 4).
 */
export function formatUsdt4(scaled: bigint): string {
  if (scaled < 0n || scaled > MAX_DECIMAL_18_4_SCALED) {
    throw new Error('Scaled amount is out of PostgreSQL DECIMAL(18,4) range.');
  }
  const whole = scaled / SCALE_4;
  const frac = (scaled % SCALE_4).toString().padStart(4, '0');
  return `${whole.toString()}.${frac}`;
}
