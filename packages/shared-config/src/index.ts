export const RIXOS_SAFETY_DEFAULTS = {
  REAL_MONEY_OPERATIONS_ENABLED: false,
  BSC_CHAIN_ID: 56,
  USDT_CONTRACT_ADDRESS: '0x55d398326f99059fF775485246999027B3197955',
} as const;

export function isRealMoneyOperationsEnabled(
  envValue: string | undefined =
    process.env.REAL_MONEY_OPERATIONS_ENABLED ??
    // Browser bundles only inline NEXT_PUBLIC_* vars; accept it as a display fallback.
    process.env.NEXT_PUBLIC_REAL_MONEY_OPERATIONS_ENABLED,
): boolean {
  return envValue === 'true';
}

/**
 * Financial operations may run ONLY inside the isolated simulation sandbox:
 * flag true AND non-production environment AND a local/dev/test database.
 * Production (NODE_ENV=production) is always blocked, regardless of the flag.
 * When DATABASE_URL is unset (unit/mocked contexts in non-production), the
 * host/db checks are skipped — there is no database to protect there.
 */
export function isFinancialSandboxAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.REAL_MONEY_OPERATIONS_ENABLED !== 'true') return false;
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv === 'production') return false;
  if (nodeEnv !== 'development' && nodeEnv !== 'test') return false;
  const dbUrl = env.DATABASE_URL?.trim();
  if (!dbUrl) return true;
  try {
    const parsed = new URL(dbUrl);
    if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') return false;
    const dbName = parsed.pathname.replace(/^\/+/, '');
    return /(^|[_-])(test|scratch|dev)([_-]|$)/i.test(dbName);
  } catch {
    return false;
  }
}
