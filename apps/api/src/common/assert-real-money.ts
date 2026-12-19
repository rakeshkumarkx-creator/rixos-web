import { ServiceUnavailableException } from '@nestjs/common';
import { isFinancialSandboxAllowed } from '@rixos/shared-config';

/**
 * Central financial-safety gate. Financial write operations may execute ONLY
 * inside the isolated simulation sandbox (flag on + non-production +
 * local/dev/test database). Production is always blocked, regardless of the
 * flag. Throwing here rolls back the caller's transaction, so no partial
 * ledger/wallet state can be written.
 */
export function assertRealMoneyEnabled(): void {
  if (!isFinancialSandboxAllowed()) {
    throw new ServiceUnavailableException(
      'Financial operations are disabled outside the isolated development sandbox. ' +
        'REAL_MONEY_OPERATIONS_ENABLED must be true in a non-production environment ' +
        'with a local test/dev/scratch database.',
    );
  }
}
