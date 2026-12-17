export type RixosRole = 'MEMBER' | 'SUB_ADMIN' | 'SUPER_ADMIN';

export type PackageStatus = 'ACTIVE' | 'CAPPED' | 'EXPIRED';

export type TxStatus =
  | 'PENDING'
  | 'VERIFIED'
  | 'APPROVED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'REVERSED';

export type IncomeType =
  | 'PERSONAL_ROI'
  | 'DIRECT_REFERRAL'
  | 'GENERATION_LEVEL'
  | 'EXCELLENCE_AWARD'
  | 'TEAM_BUSINESS_REWARD'
  | 'DIFFERENTIAL_INCOME'
  | 'SAME_RANK_EXTRA_20'
  | 'CHAMPION_POOL_PAYOUT'
  | 'CAPPED_OVERFLOW';

export interface HealthStatusResponse {
  status: 'ok';
  service: string;
  realMoneyOperationsEnabled: boolean;
  timestamp: string;
}
