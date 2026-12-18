import { Injectable } from '@nestjs/common';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CasinoIntegrationService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatus(userId: string) {
    const [sessions, transactions] = await Promise.all([
      this.prisma.casinoSession.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.casinoTransaction.findMany({
        where: { walletOwnerId: userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      realMoneyEnabled: isRealMoneyOperationsEnabled(),
      integrationStatus: 'PENDING_PROVIDER_CONFIG',
      sessions,
      transactions: transactions.map((tx) => ({
        ...tx,
        amount: tx.amount.toString(),
      })),
    };
  }
}
