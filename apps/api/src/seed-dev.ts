/**
 * Development-only demo seed: creates demo SUPER_ADMIN + MEMBER accounts with
 * SIMULATED wallet balances against the isolated dev database.
 *
 * Hard guards (all must pass, otherwise the script refuses to run):
 *  - NODE_ENV must not be 'production'
 *  - ALLOW_DEMO_SEED must be exactly 'true'
 *  - Financial sandbox predicate must pass (flag true + localhost dev/test DB)
 *  - Demo passwords must be provided via env and must not be placeholders
 *
 * Run: pnpm --filter @rixos/api build && pnpm --filter @rixos/api seed:dev
 * (with .env.development values exported in the shell environment.)
 */
import { PrismaService } from './prisma/prisma.service';
import { AuthService } from './modules/auth/auth.service';
import { DoubleEntryService } from './modules/double-entry/double-entry.service';
import { CappingService } from './modules/packages/capping.service';
import { PackagesService } from './modules/packages/packages.service';
import { RankQualificationService } from './modules/packages/rank-qualification.service';
import { DirectIncomeService } from './modules/direct-income/direct-income.service';
import { ExcellenceAwardService } from './modules/excellence-award/excellence-award.service';
import { SystemSettingsService } from './modules/system-settings/system-settings.service';
import { isFinancialSandboxAllowed } from '@rixos/shared-config';

const DEMO_COMPANY_WALLET = '0x2222222222222222222222222222222222222222';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seed-dev refuses to run in production.');
  }
  if (process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('seed-dev requires ALLOW_DEMO_SEED=true (development only).');
  }
  if (!isFinancialSandboxAllowed()) {
    throw new Error(
      'seed-dev requires the financial sandbox: REAL_MONEY_OPERATIONS_ENABLED=true, ' +
        'NODE_ENV=development|test, and a localhost test/scratch/dev DATABASE_URL.',
    );
  }
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD?.trim();
  const memberPassword = process.env.DEMO_MEMBER_PASSWORD?.trim();
  for (const [name, value] of [
    ['DEMO_ADMIN_PASSWORD', adminPassword],
    ['DEMO_MEMBER_PASSWORD', memberPassword],
  ] as const) {
    if (!value || value.length < 8 || value.toLowerCase().startsWith('change_me')) {
      throw new Error(`${name} must be set to a non-placeholder value of at least 8 characters.`);
    }
  }

  const prisma = new PrismaService();
  try {
    await prisma.$connect();
    const auth = new AuthService(prisma);
    const settings = new SystemSettingsService(prisma);

    const admin = await prisma.user.upsert({
      where: { username: 'demo-admin' },
      update: {},
      create: {
        username: 'demo-admin',
        email: 'demo-admin@rixos.local',
        passwordHash: auth.hashPassword(adminPassword!),
        role: 'SUPER_ADMIN',
        referralCode: 'DEMOADM001',
      },
    });
    const member = await prisma.user.upsert({
      where: { username: 'demo-member' },
      update: {},
      create: {
        username: 'demo-member',
        email: 'demo-member@rixos.local',
        passwordHash: auth.hashPassword(memberPassword!),
        role: 'MEMBER',
        referralCode: 'DEMO000001',
        sponsorId: admin.id,
      },
    });

    await prisma.wallet.upsert({
      where: { userId: admin.id },
      update: {},
      create: { userId: admin.id },
    });
    await prisma.wallet.upsert({
      where: { userId: member.id },
      update: { mainUsdtBalance: '10000.0000', totalDeposited: '10000.0000' },
      create: { userId: member.id, mainUsdtBalance: '10000.0000', totalDeposited: '10000.0000' },
    });

    const starter = await prisma.packagePlan.upsert({
      where: { name: 'Starter (Demo)' },
      update: {},
      create: { name: 'Starter (Demo)', amountUsdt: '100.00', bvValue: '100.00', excellenceAward: '25.00' },
    });
    const standardPlans = [
      { name: 'Builder ($500)', amountUsdt: '500.00', bvValue: '500.00', excellenceAward: '100.00' },
      { name: 'Pro ($1,000)', amountUsdt: '1000.00', bvValue: '1000.00', excellenceAward: '200.00' },
      { name: 'Executive ($2,500)', amountUsdt: '2500.00', bvValue: '2500.00', excellenceAward: '500.00' },
      { name: 'Crown ($5,000)', amountUsdt: '5000.00', bvValue: '5000.00', excellenceAward: '1000.00' },
    ];
    for (const plan of standardPlans) {
      await prisma.packagePlan.upsert({
        where: { name: plan.name },
        update: {},
        create: plan,
      });
    }

    await settings.upsertSetting({
      key: 'COMPANY_DEPOSIT_WALLET_ADDRESS',
      value: process.env.COMPANY_DEPOSIT_WALLET_ADDRESS?.trim() || DEMO_COMPANY_WALLET,
      isSecret: false,
      actorId: admin.id,
      reason: 'Demo sandbox company deposit wallet (seed-dev)',
    });
    if (process.env.BSC_RPC_URL?.trim()) {
      await settings.upsertSetting({
        key: 'BSC_RPC_URL',
        value: process.env.BSC_RPC_URL.trim(),
        isSecret: true,
        actorId: admin.id,
        reason: 'Demo sandbox BSC RPC (seed-dev)',
      });
    }

    const doubleEntry = new DoubleEntryService(prisma);
    const capping = new CappingService(prisma, doubleEntry);
    const packages = new PackagesService(
      prisma,
      doubleEntry,
      capping,
      new RankQualificationService(prisma),
      new DirectIncomeService(prisma, capping),
      new ExcellenceAwardService(prisma, capping),
    );
    const activation = await packages.activatePackage({
      userId: member.id,
      planId: starter.id,
      idempotencyKey: 'seed:demo-member:starter',
      actorId: admin.id,
    });

    console.log(
      `Demo seed ready: admin=${admin.username} member=${member.username} ` +
        `starterPackage=${activation.memberPackage.id} deduplicated=${activation.deduplicated}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((err: unknown) => {
  console.error('seed-dev failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
