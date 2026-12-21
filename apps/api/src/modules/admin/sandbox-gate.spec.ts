import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { isFinancialSandboxAllowed } from '@rixos/shared-config';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';

/**
 * P1 §8 sandbox & security: production financial operations must stay blocked;
 * the flag alone is never sufficient outside the isolated dev/test sandbox.
 * Runs against mocked env only — no real database or funds involved.
 */
describe('P1 Sandbox Gate (assertRealMoneyEnabled / isFinancialSandboxAllowed)', () => {
  const KEYS = ['REAL_MONEY_OPERATIONS_ENABLED', 'NODE_ENV', 'DATABASE_URL'] as const;

  function withEnv(env: Record<string, string | undefined>, fn: () => void) {
    const saved = new Map(KEYS.map((k) => [k, process.env[k]]));
    for (const k of KEYS) {
      if (env[k] === undefined) delete process.env[k];
      else process.env[k] = env[k];
    }
    try {
      fn();
    } finally {
      for (const k of KEYS) {
        const v = saved.get(k);
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  }

  it('blocks everything when REAL_MONEY_OPERATIONS_ENABLED is not "true"', () => {
    withEnv({ REAL_MONEY_OPERATIONS_ENABLED: 'false', NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_test' }, () => {
      assert.equal(isFinancialSandboxAllowed(), false);
      assert.throws(() => assertRealMoneyEnabled(), ServiceUnavailableException);
    });
    withEnv({ REAL_MONEY_OPERATIONS_ENABLED: undefined, NODE_ENV: 'development', DATABASE_URL: undefined }, () => {
      assert.equal(isFinancialSandboxAllowed(), false);
      assert.throws(() => assertRealMoneyEnabled(), ServiceUnavailableException);
    });
  });

  it('allows production only with flag on AND DATABASE_URL configured (explicit go-live opt-in)', () => {
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@db.internal:5432/rixos_prod' },
      () => {
        // Sandbox helper stays false in production; the production gate is separate.
        assert.equal(isFinancialSandboxAllowed(), false);
        assert.doesNotThrow(() => assertRealMoneyEnabled());
      },
    );
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'production', DATABASE_URL: undefined },
      () => {
        assert.throws(() => assertRealMoneyEnabled(), ServiceUnavailableException);
      },
    );
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'false', NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@db.internal:5432/rixos_prod' },
      () => {
        assert.throws(() => assertRealMoneyEnabled(), ServiceUnavailableException);
      },
    );
  });

  it('blocks non-dev/test environments and remote databases', () => {
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'staging', DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_test' },
      () => assert.equal(isFinancialSandboxAllowed(), false),
    );
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@db.production.internal:5432/rixos_test' },
      () => assert.equal(isFinancialSandboxAllowed(), false),
    );
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_prod' },
      () => assert.equal(isFinancialSandboxAllowed(), false),
    );
  });

  it('allows only flag-on + dev/test env + local scratch database', () => {
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_stage2b_test' },
      () => {
        assert.equal(isFinancialSandboxAllowed(), true);
        assert.doesNotThrow(() => assertRealMoneyEnabled());
      },
    );
    withEnv(
      { REAL_MONEY_OPERATIONS_ENABLED: 'true', NODE_ENV: 'development', DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/rixos_dev' },
      () => assert.equal(isFinancialSandboxAllowed(), true),
    );
  });
});
