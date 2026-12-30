// Simple, owner-friendly words for admin screens.
// Raw codes (CREDITED, PENDING, ADMIN_ROI_BLOCK_TOGGLED...) must never be
// shown as-is; always render through these helpers.

const INCOME_STATUS: Record<string, string> = {
  CREDITED: 'Received',
  BLOCKED: 'Held back',
  REVERSED: 'Taken back',
};

const TX_STATUS: Record<string, string> = {
  PENDING: 'Waiting',
  VERIFIED: 'Done',
  COMPLETED: 'Done',
  CONFIRMED: 'Done',
  PROCESSING: 'In progress',
  SENT: 'Sent',
  CONFIRMING: 'Confirming',
  REJECTED: 'Rejected',
  FAILED: 'Failed',
  FLAGGED: 'Needs check',
  EXPIRED: 'Expired',
  ACTIVE: 'Active',
  FROZEN: 'Stopped',
  CLOSED: 'Closed',
};

function words(raw: string): string {
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
}

export function incomeStatusLabel(status: string | null | undefined): string {
  if (!status) return '—';
  return INCOME_STATUS[status] ?? words(status);
}

export function txStatusLabel(status: string | null | undefined): string {
  if (!status) return '—';
  return TX_STATUS[status] ?? words(status);
}

const AUDIT_ACTIONS: Record<string, string> = {
  ADMIN_MEMBER_STATUS_UPDATED: 'Member login turned on/off',
  ADMIN_PROFILE_UPDATED: 'Member profile updated',
  ADMIN_WITHDRAWAL_BLOCK_TOGGLED: 'Withdrawal blocked / allowed',
  ADMIN_ROI_BLOCK_TOGGLED: 'ROI blocked / allowed',
  ADMIN_MEMBER_PASSWORD_RESET: 'Member password reset',
  ADMIN_VIEW_AS_STARTED: 'Admin signed in as member',
  ADMIN_WALLET_ADJUSTED: 'Member wallet amount changed',
  ADMIN_SPONSOR_CHANGED: 'Member sponsor changed',
  P2P_TRANSFER: 'One member sent money to another member',
  AUTO_DAILY_ROI_BATCH_COMPLETED: 'Daily auto ROI paid to all members',
  DEPOSIT_VERIFIED: 'Deposit verified and money credited',
  DEPOSIT_REJECTED: 'Deposit rejected',
  WITHDRAWAL_APPROVED: 'Withdrawal approved',
  WITHDRAWAL_REJECTED: 'Withdrawal rejected',
  PACKAGE_ACTIVATED: 'Package activated',
  SETTING_UPDATED: 'Setting changed',
  CHAMPION_POOL_RELEASED: 'Champion Pool money released',
};

export function auditActionLabel(action: string | null | undefined): string {
  if (!action) return '—';
  if (AUDIT_ACTIONS[action]) return AUDIT_ACTIONS[action];
  const cleaned = action.replace(/^ADMIN_/, '').replace(/_TOGGLED$/, '');
  return words(cleaned).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

const TARGET_TYPES: Record<string, string> = {
  User: 'Member',
  Wallet: 'Wallet',
  DepositRequest: 'Deposit',
  WithdrawalRequest: 'Withdrawal',
  MemberPackage: 'Package',
  IncomeLedger: 'Income',
  SpinCycle: 'Daily income',
  DoubleEntryBatch: 'Money transfer',
  SystemSetting: 'Setting',
  SupportTicket: 'Support ticket',
  ChampionPoolCycle: 'Champion Pool',
};

export function targetTypeLabel(targetType: string | null | undefined): string {
  if (!targetType) return '—';
  return TARGET_TYPES[targetType] ?? words(targetType);
}

const KEY_LABELS: Record<string, string> = {
  isActive: 'Login active',
  isWorking: 'Package active',
  isRoiBlocked: 'ROI blocked',
  isWithdrawalFrozen: 'Withdrawal blocked',
  mainUsdtBalance: 'Main balance',
  personalRoiWallet: 'ROI wallet',
  directLevelWallet: 'Direct/Level wallet',
  differentialWallet: 'Differential wallet',
  sameRankExtraWallet: 'Same Rank wallet',
  rewardPoolWallet: 'Reward wallet',
  amountUsdt: 'Amount',
  grossAmount: 'Total (before cut)',
  netUserAmount: 'Member will receive',
  senderWalletType: 'Sent from',
  receiverWalletType: 'Received in',
  bep20WalletAddress: 'Wallet address',
  referralCode: 'Referral ID',
  username: 'Name',
  email: 'Email',
  phone: 'Phone',
  gender: 'Gender',
  differentialRankId: 'Rank',
  sponsorId: 'Sponsor',
  status: 'Status',
  txHash: 'Transaction hash',
  reason: 'Reason',
  blocked: 'Blocked',
};

export function fieldLabel(key: string): string {
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  return words(key);
}

// Hide pure-internal keys in owner-facing detail lists.
export function isInternalKey(key: string): boolean {
  return ['idempotencyKey', 'sessionId', 'passwordHash', 'transactionPasswordHash', 'hash'].includes(key);
}

export function simpleValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') {
    if (key === 'isActive') return value ? 'Yes, active' : 'No, stopped';
    if (key === 'isRoiBlocked' || key === 'isWithdrawalFrozen' || key === 'blocked') return value ? 'Yes, blocked' : 'No, allowed';
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    if (value === 'MAIN') return 'Main wallet';
    if (value === 'EARNING') return 'Earning wallet';
    if (TX_STATUS[value] || INCOME_STATUS[value]) return INCOME_STATUS[value] ?? TX_STATUS[value];
    if (/^0x[0-9a-fA-F]{40,}$/.test(value)) return `${value.slice(0, 10)}…${value.slice(-6)}`;
    return value.length > 60 ? `${value.slice(0, 57)}…` : value;
  }
  try {
    const s = JSON.stringify(value);
    return s.length > 60 ? `${s.slice(0, 57)}…` : s;
  } catch {
    return '—';
  }
}
