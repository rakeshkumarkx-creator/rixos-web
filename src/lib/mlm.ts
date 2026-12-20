export interface PackageTier {
  name: "Starter" | "Bronze" | "Silver" | "Platinum" | "Diamond";
  amount: number;
  dailyRoiPct: number;
  excellenceReward: number;
}

export const PACKAGE_TIERS: PackageTier[] = [
  { name: "Starter", amount: 100, dailyRoiPct: 0.4, excellenceReward: 25 },
  { name: "Bronze", amount: 500, dailyRoiPct: 0.45, excellenceReward: 100 },
  { name: "Silver", amount: 1000, dailyRoiPct: 0.5, excellenceReward: 200 },
  { name: "Platinum", amount: 2500, dailyRoiPct: 0.6, excellenceReward: 500 },
  { name: "Diamond", amount: 5000, dailyRoiPct: 0.7, excellenceReward: 1000 },
];

export const SUBSCRIPTION_PRICE = 30;
export const MIN_DEPOSIT_USDT = 100;
export const MIN_WITHDRAWAL_USDT = 10;
export const WITHDRAWAL_FEE_PCT = 10;

export const GENERATION_LEVEL_RATES: number[] = [
  15, // L1
  10, // L2
  7,  // L3
  5,  // L4
  4,  // L5
  4,  // L6
  3,  // L7
  3,  // L8
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, // L9-19
  1, 1, // L20-21
];

export interface RankTier {
  rank: number;
  name: string;
  volume: number;
  reward: number;
}

export const RANK_TIERS: RankTier[] = [
  { rank: 1, name: "Crypto Initiate", volume: 500, reward: 10 },
  { rank: 2, name: "Digital Vanguard", volume: 1000, reward: 20 },
  { rank: 3, name: "Chain Architect", volume: 2500, reward: 50 },
  { rank: 4, name: "Block Commander", volume: 5000, reward: 100 },
  { rank: 5, name: "Token Sovereign", volume: 10000, reward: 200 },
  { rank: 6, name: "Quantum Captain", volume: 25000, reward: 500 },
  { rank: 7, name: "Nexus Strategist", volume: 50000, reward: 1000 },
  { rank: 8, name: "Cyber Titan", volume: 100000, reward: 2000 },
  { rank: 9, name: "Blockchain Oracle", volume: 250000, reward: 5000 },
  { rank: 10, name: "Crypto Dominator", volume: 500000, reward: 10000 },
  { rank: 11, name: "Neural Overlord", volume: 1500000, reward: 25000 },
  { rank: 12, name: "Infinity Guardian", volume: 5000000, reward: 75000 },
  { rank: 13, name: "Galactic Chancelor", volume: 20000000, reward: 200000 },
  { rank: 14, name: "Crypto Immortal", volume: 60000000, reward: 600000 },
  { rank: 15, name: "Omniverse Legend", volume: 200000000, reward: 2000000 },
];

export function unlockedLevelsForDirects(directCount: number): number {
  if (directCount <= 0) return 0;
  if (directCount >= 10) return 21;
  return directCount * 2;
}
