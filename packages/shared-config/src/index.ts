export const RIXOS_SAFETY_DEFAULTS = {
  REAL_MONEY_OPERATIONS_ENABLED: false,
  BSC_CHAIN_ID: 56,
  USDT_CONTRACT_ADDRESS: '0x55d398326f99059fF775485246999027B3197955',
} as const;

export function isRealMoneyOperationsEnabled(
  envValue: string | undefined = process.env.REAL_MONEY_OPERATIONS_ENABLED,
): boolean {
  return envValue === 'true';
}
