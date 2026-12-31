import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Role, TxStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { formatUsdt4, parsePositiveUsdt4 } from '../double-entry/double-entry.types';
import { PackagesService } from '../packages/packages.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';
import { normalizePhone } from '../auth/phone';
import { verifySecretValue } from '../auth/password-hash';

const SYSTEM_TREASURY_ACCOUNT = 'SYSTEM:TREASURY';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly doubleEntryService: DoubleEntryService,
    @Optional() private readonly packagesService?: PackagesService,
  ) {}

  async getOverview() {
    const [
      totalUsers,
      activeUsers,
      walletAgg,
      activePackagesCount,
      activePackagesAgg,
      pendingDepositsCount,
      pendingWithdrawalsCount,
      users,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: Role.MEMBER } }),
      this.prisma.user.count({ where: { role: Role.MEMBER, isActive: true } }),
      this.prisma.wallet.aggregate({
        _sum: {
          mainUsdtBalance: true,
          totalDeposited: true,
          totalWithdrawn: true,
        },
      }),
      this.prisma.memberPackage.count({ where: { status: 'ACTIVE' } }),
      this.prisma.memberPackage.aggregate({
        where: { status: 'ACTIVE' },
        _sum: { amountUsdt: true },
      }),
      this.prisma.depositRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.withdrawalRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.user.findMany({
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          referralCode: true,
          isActive: true,
          isWorking: true,
          activeDirectCount: true,
          differentialRankId: true,
          combinedInvestmentUsdt: true,
          createdAt: true,
          wallet: {
            select: {
              mainUsdtBalance: true,
              totalDeposited: true,
              totalWithdrawn: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    return {
      stats: {
        totalUsers,
        activeUsers,
        totalDeposited: (walletAgg._sum.totalDeposited ?? 0).toString(),
        totalWithdrawn: (walletAgg._sum.totalWithdrawn ?? 0).toString(),
        totalUserMainBalances: (walletAgg._sum.mainUsdtBalance ?? 0).toString(),
        activePackagesCount,
        activePackagesVolume: (activePackagesAgg._sum?.amountUsdt ?? 0).toString(),
        pendingDepositsCount,
        pendingWithdrawalsCount,
      },
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        role: u.role,
        referralCode: u.referralCode,
        isActive: u.isActive,
        isWorking: u.isWorking,
        activeDirectCount: u.activeDirectCount,
        differentialRankId: u.differentialRankId,
        combinedInvestmentUsdt: u.combinedInvestmentUsdt.toString(),
        mainUsdtBalance: u.wallet?.mainUsdtBalance.toString() ?? '0.0000',
        totalDeposited: u.wallet?.totalDeposited.toString() ?? '0.0000',
        totalWithdrawn: u.wallet?.totalWithdrawn.toString() ?? '0.0000',
        createdAt: u.createdAt,
      })),
    };
  }

  async getDashboardSummary() {
    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const fourteenDaysAgo = new Date(todayStart.getTime() - 13 * 24 * 60 * 60 * 1000);
    const dec = (v: unknown): string =>
      v == null ? '0.0000' : formatUsdt4(parsePositiveUsdt4IfNonZero(v.toString()));

    const [
      totalUsers,
      activeUsers,
      inactiveUsers,
      blockedUsers,
      walletAgg,
      todayDepositsAgg,
      todayPackagesAgg,
      totalPackagesAgg,
      totalPackagesCount,
      incomeGroups,
      todayWithdrawalsAgg,
      totalWithdrawalsAgg,
      pendingWithdrawalsCount,
      recentPackages,
    ] = await Promise.all([
      // Member counts exclude admin accounts (SUPER_ADMIN is not a member).
      this.prisma.user.count({ where: { role: Role.MEMBER } }),
      this.prisma.user.count({ where: { role: Role.MEMBER, isActive: true } }),
      this.prisma.user.count({ where: { role: Role.MEMBER, isActive: false } }),
      this.prisma.user.count({ where: { role: Role.MEMBER, isWithdrawalFrozen: true } }),
      this.prisma.wallet.aggregate({
        _sum: {
          mainUsdtBalance: true,
          personalRoiWallet: true,
          directLevelWallet: true,
          differentialWallet: true,
          sameRankExtraWallet: true,
          rewardPoolWallet: true,
          totalDeposited: true,
          totalWithdrawn: true,
        },
      }),
      this.prisma.depositRequest.aggregate({
        where: { status: 'VERIFIED', verifiedAt: { gte: todayStart } },
        _sum: { amountUsdt: true },
      }),
      this.prisma.memberPackage.aggregate({
        where: { activatedAt: { gte: todayStart } },
        _sum: { amountUsdt: true },
      }),
      // Current investment = ACTIVE packages only. (Was: all rows ever,
      // which mixed in EXPIRED pre-reset packages and inflated the total.)
      this.prisma.memberPackage.aggregate({
        where: { status: 'ACTIVE' },
        _sum: { amountUsdt: true },
      }),
      this.prisma.memberPackage.count({ where: { status: 'ACTIVE' } }),
      this.prisma.incomeLedger.groupBy({
        by: ['incomeType'],
        where: { entryStatus: 'CREDITED' },
        _sum: { incomeAmount: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: TxStatus.COMPLETED, processedAt: { gte: todayStart } },
        _sum: { grossAmount: true, netUserAmount: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: TxStatus.COMPLETED },
        _sum: { grossAmount: true, netUserAmount: true },
      }),
      this.prisma.withdrawalRequest.count({ where: { status: TxStatus.PENDING } }),
      this.prisma.memberPackage.findMany({
        where: { activatedAt: { gte: fourteenDaysAgo } },
        select: { amountUsdt: true, activatedAt: true, userId: true },
        orderBy: { activatedAt: 'asc' },
      }),
    ]);

    const incomeByType = new Map(incomeGroups.map((g) => [g.incomeType, g._sum.incomeAmount]));
    const incomeVal = (t: string) => dec(incomeByType.get(t as never));
    const incomeKeys = [
      'PERSONAL_ROI',
      'DIRECT_REFERRAL',
      'GENERATION_LEVEL',
      'EXCELLENCE_AWARD',
      'TEAM_BUSINESS_REWARD',
      'DIFFERENTIAL_INCOME',
      'SAME_RANK_EXTRA_20',
      'CHAMPION_POOL_PAYOUT',
    ] as const;
    const totalIncomeScaled = incomeKeys.reduce(
      (acc, k) => acc + parsePositiveUsdt4IfNonZero(incomeByType.get(k as never)?.toString() ?? '0'),
      0n,
    );
    const totalInWalletsScaled =
      parsePositiveUsdt4IfNonZero(walletAgg._sum.mainUsdtBalance?.toString() ?? '0') +
      parsePositiveUsdt4IfNonZero(walletAgg._sum.personalRoiWallet?.toString() ?? '0') +
      parsePositiveUsdt4IfNonZero(walletAgg._sum.directLevelWallet?.toString() ?? '0') +
      parsePositiveUsdt4IfNonZero(walletAgg._sum.differentialWallet?.toString() ?? '0') +
      parsePositiveUsdt4IfNonZero(walletAgg._sum.sameRankExtraWallet?.toString() ?? '0') +
      parsePositiveUsdt4IfNonZero(walletAgg._sum.rewardPoolWallet?.toString() ?? '0');

    const dayMap = new Map<string, { volume: bigint; stakes: number; clients: Set<string> }>();
    for (const p of recentPackages) {
      const key = p.activatedAt.toISOString().slice(0, 10);
      const cur = dayMap.get(key) ?? { volume: 0n, stakes: 0, clients: new Set<string>() };
      cur.volume += parsePositiveUsdt4IfNonZero(p.amountUsdt.toString());
      cur.stakes += 1;
      cur.clients.add(p.userId);
      dayMap.set(key, cur);
    }
    const days: Array<{ date: string; totalVolumeUsdt: string; stakes: number; clients: number }> = [];
    let periodVolume = 0n;
    let bestDay = { date: '', volume: 0n };
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const cur = dayMap.get(key);
      const vol = cur?.volume ?? 0n;
      periodVolume += vol;
      if (vol > bestDay.volume) bestDay = { date: key, volume: vol };
      days.push({
        date: key,
        totalVolumeUsdt: formatUsdt4(vol),
        stakes: cur?.stakes ?? 0,
        clients: cur?.clients.size ?? 0,
      });
    }
    const todayVol = dayMap.get(todayStart.toISOString().slice(0, 10));

    const totalGross = parsePositiveUsdt4IfNonZero(totalWithdrawalsAgg._sum.grossAmount?.toString() ?? '0');
    const totalNet = parsePositiveUsdt4IfNonZero(totalWithdrawalsAgg._sum.netUserAmount?.toString() ?? '0');

    return {
      members: {
        total: totalUsers,
        active: activeUsers,
        inactive: inactiveUsers,
        blocked: blockedUsers,
      },
      wallets: {
        todayInFundUsdt: dec(todayDepositsAgg._sum.amountUsdt),
        totalInFundUsdt: dec(walletAgg._sum.totalDeposited),
        todayPackagesUsdt: dec(todayPackagesAgg._sum.amountUsdt),
        totalPackagesUsdt: dec(totalPackagesAgg._sum.amountUsdt),
        totalPackagesCount,
        totalInWalletsUsdt: formatUsdt4(totalInWalletsScaled),
      },
      incomes: {
        totalIncomeUsdt: formatUsdt4(totalIncomeScaled),
        personalRoiUsdt: incomeVal('PERSONAL_ROI'),
        directReferralUsdt: incomeVal('DIRECT_REFERRAL'),
        generationLevelUsdt: incomeVal('GENERATION_LEVEL'),
        excellenceAwardUsdt: incomeVal('EXCELLENCE_AWARD'),
        teamBusinessRewardUsdt: incomeVal('TEAM_BUSINESS_REWARD'),
        differentialIncomeUsdt: incomeVal('DIFFERENTIAL_INCOME'),
        sameRankExtraUsdt: incomeVal('SAME_RANK_EXTRA_20'),
        championPoolPayoutUsdt: incomeVal('CHAMPION_POOL_PAYOUT'),
      },
      withdrawals: {
        todayGrossUsdt: dec(todayWithdrawalsAgg._sum.grossAmount),
        todayNetUsdt: dec(todayWithdrawalsAgg._sum.netUserAmount),
        totalGrossUsdt: formatUsdt4(totalGross),
        totalNetUsdt: formatUsdt4(totalNet),
        totalDeductionUsdt: formatUsdt4(totalGross - totalNet),
        pendingCount: pendingWithdrawalsCount,
      },
      dailyVolume: {
        today: {
          totalVolumeUsdt: formatUsdt4(todayVol?.volume ?? 0n),
          stakes: todayVol?.stakes ?? 0,
          clients: todayVol?.clients.size ?? 0,
        },
        period14DaysUsdt: formatUsdt4(periodVolume),
        bestDay: { date: bestDay.date, totalVolumeUsdt: formatUsdt4(bestDay.volume) },
        allTime: { totalVolumeUsdt: dec(totalPackagesAgg._sum.amountUsdt), stakes: totalPackagesCount },
        days,
      },
    };
  }

  async getFundsSummary() {
    const [walletAgg, pendingDeposits, pendingWithdrawals, treasury] = await Promise.all([
      this.prisma.wallet.aggregate({
        _sum: {
          mainUsdtBalance: true,
          totalDeposited: true,
          totalWithdrawn: true,
        },
      }),
      this.prisma.depositRequest.aggregate({
        where: { status: TxStatus.PENDING },
        _count: { _all: true },
        _sum: { amountUsdt: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: TxStatus.PENDING },
        _count: { _all: true },
        _sum: { grossAmount: true },
      }),
      this.prisma.systemTreasuryWallet.findUnique({
        where: { accountKey: SYSTEM_TREASURY_ACCOUNT },
        select: { balance: true },
      }),
    ]);

    return {
      totalDeposited: (walletAgg._sum.totalDeposited ?? 0).toString(),
      totalWithdrawn: (walletAgg._sum.totalWithdrawn ?? 0).toString(),
      totalUserMainBalances: (walletAgg._sum.mainUsdtBalance ?? 0).toString(),
      pendingDepositsCount: pendingDeposits._count._all,
      pendingDepositsAmount: (pendingDeposits._sum.amountUsdt ?? 0).toString(),
      pendingWithdrawalsCount: pendingWithdrawals._count._all,
      pendingWithdrawalsAmount: (pendingWithdrawals._sum.grossAmount ?? 0).toString(),
      treasuryBalance: (treasury?.balance ?? 0).toString(),
    };
  }

  async listMembers(params: { search?: string; status?: string; limit?: number }) {
    const search = params.search?.trim();
    const limit = Math.min(Math.max(Number(params.limit) || 100, 1), 250);
    const statusFilter =
      params.status === 'active'
        ? { isActive: true }
        : params.status === 'frozen'
          ? { isActive: false }
          : {};

    const where = {
      ...statusFilter,
      ...(search
        ? {
            OR: [
              { username: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
              { referralCode: { contains: search, mode: 'insensitive' as const } },
              { id: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const users = await this.prisma.user.findMany({
      where,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        referralCode: true,
        isActive: true,
        isWorking: true,
        isWithdrawalFrozen: true,
        isRoiBlocked: true,
        activeDirectCount: true,
        differentialRankId: true,
        combinedInvestmentUsdt: true,
        bep20WalletAddress: true,
        phone: true,
        gender: true,
        profilePhotoUrl: true,
        createdAt: true,
        sponsor: {
          select: { id: true, username: true, referralCode: true },
        },
        wallet: {
          select: {
            mainUsdtBalance: true,
            personalRoiWallet: true,
            directLevelWallet: true,
            differentialWallet: true,
            sameRankExtraWallet: true,
            rewardPoolWallet: true,
            totalDeposited: true,
            totalWithdrawn: true,
          },
        },
        packages: {
          where: { status: 'ACTIVE' },
          select: { amountUsdt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    // All-time credited income per member (one groupBy, no N+1) so the
    // admin Members list shows "kitna kamaya" without opening each member.
    const incomeByMember = new Map<string, string>();
    if (users.length > 0 && typeof this.prisma.incomeLedger?.groupBy === 'function') {
      const groups = await this.prisma.incomeLedger.groupBy({
        by: ['memberId'],
        where: {
          memberId: { in: users.map((u) => u.id) },
          entryStatus: 'CREDITED',
        },
        _sum: { incomeAmount: true },
      });
      for (const g of groups) {
        incomeByMember.set(g.memberId, g._sum.incomeAmount?.toString() ?? '0.0000');
      }
    }

    return users.map((u) => {
      const activePackageUsdt = u.packages.reduce(
        (acc, p) => acc + parsePositiveUsdt4IfNonZero(p.amountUsdt.toString()),
        0n,
      );
      const earningTotalUsdt =
        parsePositiveUsdt4IfNonZero(u.wallet?.personalRoiWallet.toString() ?? '0') +
        parsePositiveUsdt4IfNonZero(u.wallet?.directLevelWallet.toString() ?? '0') +
        parsePositiveUsdt4IfNonZero(u.wallet?.differentialWallet.toString() ?? '0') +
        parsePositiveUsdt4IfNonZero(u.wallet?.sameRankExtraWallet.toString() ?? '0') +
        parsePositiveUsdt4IfNonZero(u.wallet?.rewardPoolWallet.toString() ?? '0');
      return {
        id: u.id,
        username: u.username,
        email: u.email,
        phone: u.phone,
        gender: u.gender,
        profilePhotoUrl: u.profilePhotoUrl,
        role: u.role,
        referralCode: u.referralCode,
        sponsor: u.sponsor,
        isActive: u.isActive,
        isWorking: u.isWorking,
        isWithdrawalFrozen: u.isWithdrawalFrozen,
        isRoiBlocked: u.isRoiBlocked,
        activeDirectCount: u.activeDirectCount,
        differentialRankId: u.differentialRankId,
        combinedInvestmentUsdt: u.combinedInvestmentUsdt.toString(),
        activePackageUsdt: formatUsdt4(activePackageUsdt),
        mainUsdtBalance: u.wallet?.mainUsdtBalance.toString() ?? '0.0000',
        earningTotalUsdt: formatUsdt4(earningTotalUsdt),
        totalIncomeUsdt: incomeByMember.get(u.id) ?? '0.0000',
        totalDeposited: u.wallet?.totalDeposited.toString() ?? '0.0000',
        totalWithdrawn: u.wallet?.totalWithdrawn.toString() ?? '0.0000',
        bep20WalletAddress: u.bep20WalletAddress,
        createdAt: u.createdAt,
      };
    });
  }

  async updateMemberStatus(params: {
    memberId: string;
    isActive: boolean;
    actorId: string;
    reason?: string;
  }) {
    if (typeof params.isActive !== 'boolean') {
      throw new BadRequestException('isActive boolean is required.');
    }
    if (params.memberId === params.actorId) {
      throw new BadRequestException('Super Admin cannot freeze or deactivate their own account.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: { id: true, username: true, role: true, isActive: true },
    });
    if (!user) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: { isActive: params.isActive },
        select: { id: true, username: true, role: true, isActive: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_MEMBER_STATUS_UPDATED',
          targetType: 'User',
          targetId: user.id,
          beforeState: { isActive: user.isActive },
          afterState: {
            isActive: saved.isActive,
            reason: params.reason?.trim() || null,
          },
        },
      });

      return saved;
    });

    return updated;
  }

  async updateMemberProfile(params: {
    memberId: string;
    actorId: string;
    username?: string;
    email?: string;
    phone?: string | null;
    gender?: string | null;
    bep20WalletAddress?: string | null;
    sponsorReferralCode?: string | null;
    currentPassword?: string;
  }) {
    const actor = await this.prisma.user.findUnique({
      where: { id: params.actorId },
      select: { id: true, passwordHash: true },
    });
    if (!actor) {
      throw new NotFoundException('Admin account not found.');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: {
        id: true,
        username: true,
        email: true,
        phone: true,
        gender: true,
        bep20WalletAddress: true,
        sponsorId: true,
      },
    });
    if (!target) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }

    const data: {
      username?: string;
      email?: string;
      phone?: string | null;
      gender?: string | null;
      bep20WalletAddress?: string | null;
      sponsorId?: string | null;
    } = {};

    if (params.username !== undefined) {
      const username = params.username.trim();
      if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
        throw new BadRequestException('Username must be 3-30 characters (letters, numbers, underscore).');
      }
      const clash = await this.prisma.user.findFirst({
        where: { username, NOT: { id: params.memberId } },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Username already taken.');
      data.username = username;
    }

    if (params.email !== undefined) {
      const email = params.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('Invalid email address.');
      }
      const clash = await this.prisma.user.findFirst({
        where: { email, NOT: { id: params.memberId } },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Email already taken.');
      data.email = email;
    }

    if (params.phone !== undefined) {
      const rawPhone = params.phone?.trim() || null;
      if (!rawPhone) {
        data.phone = null;
      } else {
        const normalized = normalizePhone(rawPhone);
        if (!normalized) {
          throw new BadRequestException('Invalid mobile number.');
        }
        const clash = await this.prisma.user.findFirst({
          where: { phone: normalized, NOT: { id: params.memberId } },
          select: { id: true },
        });
        if (clash) throw new BadRequestException('Mobile number already taken.');
        data.phone = normalized;
      }
    }

    if (params.gender !== undefined) {
      const g = params.gender?.trim().toUpperCase();
      data.gender = g === 'MALE' || g === 'FEMALE' ? g : null;
    }

    let walletValue: string | null | undefined;
    if (params.bep20WalletAddress !== undefined) {
      const wallet = params.bep20WalletAddress?.trim() || null;
      if (wallet && !/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
        throw new BadRequestException('Invalid BEP-20 wallet address.');
      }
      if (wallet) {
        const clash = await this.prisma.user.findFirst({
          where: {
            bep20WalletAddress: { equals: wallet, mode: 'insensitive' },
            NOT: { id: params.memberId },
          },
          select: { id: true },
        });
        if (clash) {
          throw new BadRequestException('This wallet is already linked to another account.');
        }
      }
      data.bep20WalletAddress = wallet;
      walletValue = wallet;
    }

    let sponsorValue: string | null | undefined;
    if (params.sponsorReferralCode !== undefined) {
      const code = params.sponsorReferralCode?.trim() || null;
      if (!code) {
        sponsorValue = null;
      } else {
        const sponsor = await this.prisma.user.findFirst({
          where: {
            OR: [{ referralCode: code }, { referralCode: code.toUpperCase() }],
          },
          select: { id: true, username: true, referralCode: true, sponsorId: true },
        });
        if (!sponsor) {
          throw new BadRequestException('Sponsor member not found with this Referral ID.');
        }
        if (sponsor.id === params.memberId) {
          throw new BadRequestException('A member cannot be their own sponsor.');
        }
        // Cycle guard: walking up from the new sponsor must never reach the member.
        const visited = new Set<string>([params.memberId]);
        let cursor: string | null = sponsor.id;
        let guard = 0;
        while (cursor && guard < 10000) {
          if (visited.has(cursor)) {
            throw new BadRequestException('This sponsor would create a cycle in the tree.');
          }
          visited.add(cursor);
          const next: { sponsorId: string | null } | null = await this.prisma.user.findUnique({
            where: { id: cursor },
            select: { sponsorId: true },
          });
          cursor = next?.sponsorId ?? null;
          guard += 1;
        }
        sponsorValue = sponsor.id;
      }
      data.sponsorId = sponsorValue;
    }

    const walletChanged =
      walletValue !== undefined &&
      (walletValue?.toLowerCase() ?? '') !== (target.bep20WalletAddress?.toLowerCase() ?? '');
    const sponsorChanged = sponsorValue !== undefined && sponsorValue !== target.sponsorId;
    if (walletChanged || sponsorChanged) {
      if (!params.currentPassword) {
        throw new BadRequestException(
          'Admin password confirmation is required to change wallet address or sponsor.',
        );
      }
      if (!verifySecretValue(params.currentPassword, actor.passwordHash)) {
        throw new BadRequestException('Admin password is incorrect.');
      }
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No profile fields to update.');
    }

    const beforeState: Record<string, string | null> = {};
    const afterState: Record<string, string | null> = {};
    for (const key of Object.keys(data) as Array<keyof typeof data>) {
      beforeState[key] = ((target as Record<string, unknown>)[key] as string | null) ?? null;
      afterState[key] = (data[key] ?? null) as string | null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: params.memberId },
        data,
        select: {
          id: true,
          username: true,
          email: true,
          phone: true,
          gender: true,
          bep20WalletAddress: true,
          sponsorId: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_PROFILE_UPDATED',
          targetType: 'User',
          targetId: params.memberId,
          beforeState,
          afterState,
        },
      });
      return saved;
    });

    const sponsor = updated.sponsorId
      ? await this.prisma.user.findUnique({
          where: { id: updated.sponsorId },
          select: { id: true, username: true, referralCode: true },
        })
      : null;

    return { ...updated, sponsor };
  }

  async listAccountControl(params: {
    search?: string;
    blockedOnly?: boolean;
    roiBlockedOnly?: boolean;
    limit?: number;
  }) {
    const search = params.search?.trim();
    const limit = Math.min(Math.max(Number(params.limit) || 100, 1), 250);
    const [users, blockedCount, roiBlockedCount] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          ...(params.roiBlockedOnly
            ? { isRoiBlocked: true }
            : params.blockedOnly
              ? { isWithdrawalFrozen: true }
              : {}),
          ...(search
            ? {
                OR: [
                  { username: { contains: search, mode: 'insensitive' as const } },
                  { referralCode: { contains: search, mode: 'insensitive' as const } },
                  { email: { contains: search, mode: 'insensitive' as const } },
                  { bep20WalletAddress: { contains: search, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          username: true,
          referralCode: true,
          bep20WalletAddress: true,
          isActive: true,
          isWithdrawalFrozen: true,
          isRoiBlocked: true,
          createdAt: true,
          sponsor: {
            select: { id: true, username: true, referralCode: true, bep20WalletAddress: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      this.prisma.user.count({ where: { isWithdrawalFrozen: true } }),
      this.prisma.user.count({ where: { isRoiBlocked: true } }),
    ]);
    return {
      blockedCount,
      roiBlockedCount,
      rows: users.map((u) => ({
        id: u.id,
        username: u.username,
        referralCode: u.referralCode,
        bep20WalletAddress: u.bep20WalletAddress,
        isActive: u.isActive,
        isWithdrawalFrozen: u.isWithdrawalFrozen,
        isRoiBlocked: u.isRoiBlocked,
        sponsorWalletAddress: u.sponsor?.bep20WalletAddress ?? null,
        sponsor: u.sponsor,
        createdAt: u.createdAt,
      })),
    };
  }

  async setWithdrawalBlock(params: {
    memberId: string;
    blocked: boolean;
    actorId: string;
    reason?: string;
  }) {
    if (typeof params.blocked !== 'boolean') {
      throw new BadRequestException('blocked boolean is required.');
    }
    if (params.memberId === params.actorId) {
      throw new BadRequestException('You cannot block withdrawals on your own admin account.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: { id: true, username: true, isWithdrawalFrozen: true },
    });
    if (!user) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: { isWithdrawalFrozen: params.blocked },
        select: { id: true, username: true, isWithdrawalFrozen: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_WITHDRAWAL_BLOCK_TOGGLED',
          targetType: 'User',
          targetId: user.id,
          beforeState: { isWithdrawalFrozen: user.isWithdrawalFrozen },
          afterState: {
            isWithdrawalFrozen: saved.isWithdrawalFrozen,
            reason: params.reason?.trim() || null,
          },
        },
      });
      return saved;
    });
    return updated;
  }

  async setRoiBlock(params: {
    memberId: string;
    blocked: boolean;
    actorId: string;
    reason?: string;
  }) {
    if (typeof params.blocked !== 'boolean') {
      throw new BadRequestException('blocked boolean is required.');
    }
    if (params.memberId === params.actorId) {
      throw new BadRequestException('You cannot block ROI on your own admin account.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: { id: true, username: true, isRoiBlocked: true },
    });
    if (!user) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: { isRoiBlocked: params.blocked },
        select: { id: true, username: true, isRoiBlocked: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_ROI_BLOCK_TOGGLED',
          targetType: 'User',
          targetId: user.id,
          beforeState: { isRoiBlocked: user.isRoiBlocked },
          afterState: {
            isRoiBlocked: saved.isRoiBlocked,
            reason: params.reason?.trim() || null,
          },
        },
      });
      return saved;
    });
    return updated;
  }

  async resetMemberPassword(params: {
    memberId: string;
    newPassword: string;
    actorId: string;
  }) {
    const newHash = this.authService.hashPassword(params.newPassword);
    const user = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: { id: true, username: true },
    });
    if (!user) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_MEMBER_PASSWORD_RESET',
          targetType: 'User',
          targetId: user.id,
        },
      });
    });

    return { ok: true, userId: user.id, username: user.username };
  }

  async startViewAs(params: {
    memberId: string;
    actorId: string;
    actorSessionId?: string | null;
    userAgent?: string | null;
    ipAddress?: string | null;
  }) {
    if (params.memberId === params.actorId) {
      throw new BadRequestException('Cannot View-As your own admin account.');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: params.memberId },
      select: { id: true, username: true, email: true, role: true, isActive: true },
    });

    if (!target) {
      throw new NotFoundException(`Member ${params.memberId} not found.`);
    }
    if (target.role !== Role.MEMBER) {
      throw new BadRequestException('View-As is restricted to MEMBER accounts.');
    }

    const session = await this.authService.createSession(target.id, {
      remember: true,
      impersonatedByAdminId: params.actorId,
      impersonatorSessionId: params.actorSessionId ?? null,
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        action: 'ADMIN_VIEW_AS_STARTED',
        targetType: 'User',
        targetId: target.id,
        afterState: { targetUsername: target.username, readOnly: false, fullAccess: true },
      },
    });

    return {
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      readOnly: false,
      targetUser: {
        id: target.id,
        username: target.username,
        email: target.email,
        role: target.role,
        isActive: target.isActive,
      },
    };
  }

  async adjustMemberWallet(params: {
    userId: string;
    direction: 'CREDIT' | 'DEBIT';
    amountUsdt: string;
    reason: string;
    actorId: string;
    idempotencyKey?: string;
  }) {
    assertRealMoneyEnabled();

    if (params.direction !== 'CREDIT' && params.direction !== 'DEBIT') {
      throw new BadRequestException('direction must be CREDIT or DEBIT.');
    }
    const reason = params.reason?.trim();
    if (!reason || reason.length < 3) {
      throw new BadRequestException('A descriptive reason (at least 3 chars) is required.');
    }

    const scaled = parsePositiveUsdt4(params.amountUsdt);
    const amountStr = formatUsdt4(scaled);
    const idempotencyKey =
      params.idempotencyKey?.trim() || `admin:wallet-adj:${params.userId}:${randomUUID()}`;

    return runSerializableWithRetry(this.prisma, async (tx) => {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${params.userId} FOR UPDATE`;
      }

      const user = await tx.user.findUnique({
        where: { id: params.userId },
        select: { id: true, username: true },
      });
      if (!user) {
        throw new NotFoundException(`Member ${params.userId} not found.`);
      }

      const wallet = await tx.wallet.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      });

      const currentScaled = parsePositiveUsdt4IfNonZero(wallet.mainUsdtBalance.toString());
      if (params.direction === 'DEBIT' && currentScaled < scaled) {
        throw new BadRequestException(
          `Insufficient mainUsdtBalance (${formatUsdt4(currentScaled)}) for debit of ${amountStr}.`,
        );
      }

      const nextScaled = params.direction === 'CREDIT' ? currentScaled + scaled : currentScaled - scaled;

      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: SYSTEM_TREASURY_ACCOUNT },
        create: { accountKey: SYSTEM_TREASURY_ACCOUNT, balance: '0.0000' },
        update: {},
      });

      const memberAccount = `WALLET:MAIN:${user.id}`;
      await this.doubleEntryService.recordBatch(
        {
          batchType: 'ADMIN_WALLET_ADJUSTMENT',
          referenceType: 'User',
          referenceId: user.id,
          idempotencyKey,
          actorId: params.actorId,
          reason,
          entries:
            params.direction === 'CREDIT'
              ? [
                  { debitAccount: SYSTEM_TREASURY_ACCOUNT, amount: amountStr },
                  { creditAccount: memberAccount, amount: amountStr },
                ]
              : [
                  { debitAccount: memberAccount, amount: amountStr },
                  { creditAccount: SYSTEM_TREASURY_ACCOUNT, amount: amountStr },
                ],
        },
        tx,
      );

      await tx.wallet.update({
        where: { userId: user.id },
        data: {
          mainUsdtBalance: formatUsdt4(nextScaled),
        },
      });

      await tx.systemTreasuryWallet.update({
        where: { accountKey: SYSTEM_TREASURY_ACCOUNT },
        data: {
          balance:
            params.direction === 'CREDIT'
              ? { decrement: amountStr }
              : { increment: amountStr },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'ADMIN_WALLET_ADJUSTED',
          targetType: 'Wallet',
          targetId: wallet.id,
          beforeState: { mainUsdtBalance: formatUsdt4(currentScaled) },
          afterState: {
            direction: params.direction,
            amountUsdt: amountStr,
            mainUsdtBalance: formatUsdt4(nextScaled),
            reason,
          },
        },
      });

      return {
        userId: user.id,
        username: user.username,
        direction: params.direction,
        amountUsdt: amountStr,
        mainUsdtBalance: formatUsdt4(nextScaled),
        idempotencyKey,
      };
    });
  }
  /**
   * Admin top-up + optional package activation in one call: credits the
   * member's main wallet (same audited adjustment path as wallet-adjustments)
   * and, when a plan is selected, activates that package for the member so
   * the ID becomes working/invested immediately. Idempotent per
   * idempotencyKey: a retry returns the already-activated package without
   * crediting the top-up again.
   */
  async topUpAndActivateMember(params: {
    userId: string;
    amountUsdt: string;
    planId?: string | null;
    reason: string;
    actorId: string;
    idempotencyKey?: string;
  }) {
    assertRealMoneyEnabled();

    const reason = params.reason?.trim();
    if (!reason || reason.length < 3) {
      throw new BadRequestException('A descriptive reason (at least 3 chars) is required.');
    }
    let scaled: bigint;
    try {
      scaled = parsePositiveUsdt4(params.amountUsdt);
    } catch {
      throw new BadRequestException('Invalid amountUsdt.');
    }
    const amountStr = formatUsdt4(scaled);
    const planId = params.planId?.trim() || null;
    const baseKey =
      params.idempotencyKey?.trim() || `admin:topup-activate:${params.userId}:${randomUUID()}`;

    const member = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, username: true, isActive: true },
    });
    if (!member) {
      throw new NotFoundException(`Member ${params.userId} not found.`);
    }
    // Plain top-up (main wallet credit) is allowed for any member, including
    // frozen accounts. Package activation additionally requires an active
    // account (enforced by PackagesService), so check it only on that path.
    if (planId && !member.isActive) {
      throw new BadRequestException('Member account is frozen. Activate the account first.');
    }

    if (planId) {
      if (!this.packagesService) {
        throw new BadRequestException('Package activation is unavailable.');
      }
      const existingPkg = await this.prisma.memberPackage.findUnique({
        where: { idempotencyKey: `${baseKey}:activate` },
      });
      if (existingPkg) {
        if (existingPkg.userId !== params.userId) {
          throw new BadRequestException('idempotencyKey belongs to a different member.');
        }
        return { deduplicated: true, topUp: null, memberPackage: existingPkg, capSummary: null };
      }
      const plan = await this.prisma.packagePlan.findUnique({ where: { id: planId } });
      if (!plan || !plan.isActive) {
        throw new NotFoundException('Active package plan not found.');
      }
      if (scaled < parsePositiveUsdt4(plan.amountUsdt.toString())) {
        throw new BadRequestException(
          `Top-up amount must be at least the plan amount (${plan.amountUsdt.toString()} USDT).`,
        );
      }
    }

    const topUp = await this.adjustMemberWallet({
      userId: params.userId,
      direction: 'CREDIT',
      amountUsdt: amountStr,
      reason,
      actorId: params.actorId,
      idempotencyKey: `${baseKey}:topup`,
    });

    if (!planId) {
      return { deduplicated: false, topUp, memberPackage: null, capSummary: null };
    }

    const activation = (await this.packagesService!.activatePackage({
      userId: params.userId,
      planId,
      actorId: params.actorId,
      idempotencyKey: `${baseKey}:activate`,
    })) as unknown as {
      deduplicated?: boolean;
      memberPackage: unknown;
      capSummary?: unknown;
    };

    return {
      deduplicated: activation.deduplicated ?? false,
      topUp,
      memberPackage: activation.memberPackage,
      capSummary: activation.capSummary ?? null,
    };
  }

  /**
   * Admin activates a package for a member WITHOUT taking money from the
   * member's existing balance: the exact plan amount is credited to the
   * member's main wallet from treasury (same audited top-up path) and then
   * immediately spent by the normal package activation, so the member's
   * pre-existing balance is unchanged and no financial calculation changes.
   * Idempotent per idempotencyKey (retry returns the existing package
   * without crediting again).
   */
  async activatePackageForMember(params: {
    userId: string;
    planId: string;
    reason: string;
    actorId: string;
    idempotencyKey?: string;
  }) {
    assertRealMoneyEnabled();

    const reason = params.reason?.trim();
    if (!reason || reason.length < 3) {
      throw new BadRequestException('A descriptive reason (at least 3 chars) is required.');
    }
    if (!this.packagesService) {
      throw new BadRequestException('Package activation is unavailable.');
    }
    const planId = params.planId?.trim();
    if (!planId) {
      throw new BadRequestException('planId is required.');
    }
    const baseKey =
      params.idempotencyKey?.trim() || `admin:activate-package:${params.userId}:${randomUUID()}`;

    const member = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, username: true, isActive: true },
    });
    if (!member) {
      throw new NotFoundException(`Member ${params.userId} not found.`);
    }
    if (!member.isActive) {
      throw new BadRequestException('Member account is frozen. Activate the account first.');
    }

    const existingPkg = await this.prisma.memberPackage.findUnique({
      where: { idempotencyKey: `${baseKey}:activate` },
    });
    if (existingPkg) {
      if (existingPkg.userId !== params.userId) {
        throw new BadRequestException('idempotencyKey belongs to a different member.');
      }
      return { deduplicated: true, topUp: null, memberPackage: existingPkg, capSummary: null };
    }

    const plan = await this.prisma.packagePlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Active package plan not found.');
    }
    const planAmountStr = formatUsdt4(parsePositiveUsdt4(plan.amountUsdt.toString()));

    const topUp = await this.adjustMemberWallet({
      userId: params.userId,
      direction: 'CREDIT',
      amountUsdt: planAmountStr,
      reason,
      actorId: params.actorId,
      idempotencyKey: `${baseKey}:topup`,
    });

    const activation = (await this.packagesService.activatePackage({
      userId: params.userId,
      planId,
      actorId: params.actorId,
      idempotencyKey: `${baseKey}:activate`,
    })) as unknown as {
      deduplicated?: boolean;
      memberPackage: unknown;
      capSummary?: unknown;
    };

    return {
      deduplicated: activation.deduplicated ?? false,
      topUp,
      memberPackage: activation.memberPackage,
      capSummary: activation.capSummary ?? null,
    };
  }

  /** Read-only per-member detail for the admin panel: direct members with
   * their investment/balance, plus the member's own packages with ROI
   * earned. Income totals/transactions come from IncomeReportsService. */
  async getMemberIncomeDetail(memberId: string) {
    const member = await this.prisma.user.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        username: true,
        email: true,
        phone: true,
        gender: true,
        referralCode: true,
        bep20WalletAddress: true,
        isActive: true,
        isWorking: true,
        isWithdrawalFrozen: true,
        isRoiBlocked: true,
        differentialRankId: true,
        combinedInvestmentUsdt: true,
        activeDirectCount: true,
        sponsorId: true,
        createdAt: true,
        sponsor: {
          select: { id: true, username: true, referralCode: true, bep20WalletAddress: true },
        },
        wallet: {
          select: {
            mainUsdtBalance: true,
            personalRoiWallet: true,
            directLevelWallet: true,
            differentialWallet: true,
            sameRankExtraWallet: true,
            rewardPoolWallet: true,
            totalDeposited: true,
            totalWithdrawn: true,
          },
        },
      },
    });
    if (!member) {
      throw new NotFoundException(`Member ${memberId} not found.`);
    }

    const [directsRaw, packagesRaw] = await Promise.all([
      this.prisma.user.findMany({
        where: { sponsorId: memberId },
        select: {
          id: true,
          username: true,
          email: true,
          referralCode: true,
          isActive: true,
          isWorking: true,
          combinedInvestmentUsdt: true,
          createdAt: true,
          wallet: { select: { mainUsdtBalance: true } },
          packages: { where: { status: 'ACTIVE' }, select: { amountUsdt: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
      this.prisma.memberPackage.findMany({
        where: { userId: memberId },
        include: { plan: { select: { name: true, amountUsdt: true } } },
        orderBy: { activatedAt: 'desc' },
        take: 100,
      }),
    ]);

    const directs = directsRaw.map((u) => {
      const activePackageUsdt = u.packages.reduce(
        (acc, pkg) => acc + parsePositiveUsdt4IfNonZero(pkg.amountUsdt.toString()),
        0n,
      );
      return {
        id: u.id,
        username: u.username,
        email: u.email,
        referralCode: u.referralCode,
        isActive: u.isActive,
        isWorking: u.isWorking,
        combinedInvestmentUsdt: u.combinedInvestmentUsdt.toString(),
        activePackageUsdt: formatUsdt4(activePackageUsdt),
        mainUsdtBalance: u.wallet?.mainUsdtBalance.toString() ?? '0.0000',
        createdAt: u.createdAt,
      };
    });

    const packages = packagesRaw.map((pkg) => ({
      id: pkg.id,
      planName: pkg.plan?.name ?? null,
      planAmountUsdt: pkg.plan ? pkg.plan.amountUsdt.toString() : pkg.amountUsdt.toString(),
      amountUsdt: pkg.amountUsdt.toString(),
      roiEarnedUsdt: pkg.roiEarnedUsdt.toString(),
      totalEarnedUsdt: pkg.totalEarnedUsdt.toString(),
      status: pkg.status,
      capMultiplier: pkg.capMultiplier?.toString() ?? null,
      maxCapUsdt: pkg.maxCapUsdt.toString(),
      activatedAt: pkg.activatedAt,
      nextSpinAt: pkg.nextSpinAt,
    }));

    // All-time credited income broken down by stream (guarded for unit mocks).
    let incomeByType: Array<{ incomeType: string; totalUsdt: string }> = [];
    if (typeof this.prisma.incomeLedger?.groupBy === 'function') {
      const groups = await this.prisma.incomeLedger.groupBy({
        by: ['incomeType'],
        where: { memberId: member.id, entryStatus: 'CREDITED' },
        _sum: { incomeAmount: true },
      });
      incomeByType = groups.map((g) => ({
        incomeType: String(g.incomeType),
        totalUsdt: g._sum.incomeAmount?.toString() ?? '0.0000',
      }));
    }
    const totalIncomeUsdt = formatUsdt4(
      incomeByType.reduce((acc, r) => acc + parsePositiveUsdt4IfNonZero(r.totalUsdt), 0n),
    );

    // Sponsor chain (kisne refer kiya, unke upar kaun) — cycle-guarded walk.
    const sponsorChain: Array<{ id: string; username: string; referralCode: string }> = [];
    {
      const visited = new Set<string>([member.id]);
      let cursor: string | null = (member as { sponsorId?: string | null }).sponsorId ?? member.sponsor?.id ?? null;
      let guard = 0;
      while (cursor && !visited.has(cursor) && guard < 50 && typeof this.prisma.user.findUnique === 'function') {
        visited.add(cursor);
        guard += 1;
        const up: { id: string; username: string; referralCode: string; sponsorId?: string | null } | null =
          await this.prisma.user.findUnique({
            where: { id: cursor },
            select: { id: true, username: true, referralCode: true, sponsorId: true },
          });
        if (!up) break;
        sponsorChain.push({ id: up.id, username: up.username, referralCode: up.referralCode });
        cursor = up.sponsorId ?? null;
      }
    }

    // Team size: descendants via BFS (sponsor-cycle guarded, capped).
    let directCount = directs.length;
    let teamCount = directs.length;
    if (typeof this.prisma.user.count === 'function') {
      try {
        directCount = await this.prisma.user.count({ where: { sponsorId: member.id } });
      } catch {
        /* keep directs.length */
      }
    }
    if (typeof this.prisma.user.findMany === 'function') {
      try {
        const visited = new Set<string>([member.id]);
        let frontier: string[] = directs.map((d) => d.id);
        let total = 0;
        let depth = 0;
        while (frontier.length > 0 && depth < 60 && total < 10000) {
          depth += 1;
          const kids = await this.prisma.user.findMany({
            where: { sponsorId: { in: frontier } },
            select: { id: true },
          });
          const next: string[] = [];
          for (const k of kids as Array<{ id: string }>) {
            if (visited.has(k.id)) continue;
            visited.add(k.id);
            total += 1;
            next.push(k.id);
          }
          frontier = next;
        }
        // BFS counts descendants below directs; teamCount includes directs.
        teamCount = directs.length + total;
      } catch {
        /* keep directs.length */
      }
    }

    // Recent money history of this member (read-only).
    let deposits: Array<Record<string, unknown>> = [];
    let withdrawals: Array<Record<string, unknown>> = [];
    try {
      if (typeof this.prisma.depositRequest?.findMany === 'function') {
        const rows = await this.prisma.depositRequest.findMany({
          where: { userId: member.id },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: { id: true, amountUsdt: true, status: true, txHash: true, createdAt: true },
        });
        deposits = rows.map((r: { id: string; amountUsdt: { toString(): string }; status: string; txHash: string; createdAt: Date }) => ({
          id: r.id,
          amountUsdt: r.amountUsdt.toString(),
          status: r.status,
          txHash: r.txHash,
          createdAt: r.createdAt,
        }));
      }
    } catch {
      deposits = [];
    }
    try {
      if (typeof this.prisma.withdrawalRequest?.findMany === 'function') {
        const rows = await this.prisma.withdrawalRequest.findMany({
          where: { userId: member.id },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: { id: true, grossAmount: true, netUserAmount: true, status: true, txHash: true, createdAt: true },
        });
        withdrawals = rows.map((r: { id: string; grossAmount: { toString(): string }; netUserAmount: { toString(): string }; status: string; txHash: string | null; createdAt: Date }) => ({
          id: r.id,
          grossAmount: r.grossAmount.toString(),
          netUserAmount: r.netUserAmount.toString(),
          status: r.status,
          txHash: r.txHash,
          createdAt: r.createdAt,
        }));
      }
    } catch {
      withdrawals = [];
    }

    const w = member.wallet;
    return {
      memberId: member.id,
      username: member.username,
      referralCode: member.referralCode,
      profile: {
        email: member.email ?? null,
        phone: member.phone ?? null,
        gender: member.gender ?? null,
        bep20WalletAddress: member.bep20WalletAddress ?? null,
        isActive: member.isActive ?? true,
        isWorking: member.isWorking ?? false,
        isWithdrawalFrozen: member.isWithdrawalFrozen ?? false,
        isRoiBlocked: member.isRoiBlocked ?? false,
        differentialRankId: member.differentialRankId ?? 0,
        combinedInvestmentUsdt: member.combinedInvestmentUsdt?.toString() ?? '0.0000',
        activeDirectCount: member.activeDirectCount ?? directs.length,
        createdAt: member.createdAt ?? null,
        sponsor: member.sponsor ?? null,
      },
      wallets: {
        mainUsdtBalance: w?.mainUsdtBalance.toString() ?? '0.0000',
        personalRoiWallet: w?.personalRoiWallet.toString() ?? '0.0000',
        directLevelWallet: w?.directLevelWallet.toString() ?? '0.0000',
        differentialWallet: w?.differentialWallet.toString() ?? '0.0000',
        sameRankExtraWallet: w?.sameRankExtraWallet.toString() ?? '0.0000',
        rewardPoolWallet: w?.rewardPoolWallet.toString() ?? '0.0000',
        totalDeposited: w?.totalDeposited.toString() ?? '0.0000',
        totalWithdrawn: w?.totalWithdrawn.toString() ?? '0.0000',
      },
      incomeByType,
      totalIncomeUsdt,
      sponsorChain,
      directCount,
      teamCount,
      deposits,
      withdrawals,
      directs,
      packages,
    };
  }

}

function parsePositiveUsdt4IfNonZero(value: string): bigint {
  const trimmed = value.trim();
  if (!trimmed || /^0+(\.0+)?$/.test(trimmed)) {
    return 0n;
  }
  return parsePositiveUsdt4(trimmed);
}
