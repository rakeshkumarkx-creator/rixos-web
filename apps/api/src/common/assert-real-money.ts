import { ServiceUnavailableException } from '@nestjs/common';
import { isRealMoneyAllowed } from '@rixos/shared-config';

/**
 * Central financial-safety gate. Financial write operations may execute only
 * when REAL_MONEY_OPERATIONS_ENABLED=true AND either:
 *  - production opt-in: NODE_ENV=production with DATABASE_URL configured, or
 *  - isolated dev/test sandbox (non-production + local test/dev database).
 * Throwing here rolls back the caller's transaction, so no partial
 * ledger/wallet state can be written.
 */
export function assertRealMoneyEnabled(): void {
  if (!isRealMoneyAllowed()) {
    throw new ServiceUnavailableException(
      'Financial operations are disabled. Set REAL_MONEY_OPERATIONS_ENABLED=true ' +
        'and run with NODE_ENV=production (with DATABASE_URL) for go-live, or use ' +
        'the isolated development sandbox (non-production + local test/dev database).',
    );
  }
}
