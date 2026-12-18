import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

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
      this.prisma.user.count(),
      this.prisma.user.count({ where: { isActive: true } }),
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
}
