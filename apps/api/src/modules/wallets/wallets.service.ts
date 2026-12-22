import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { DoubleEntryService } from '../double-entry/double-entry.service';

@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
  ) {}

  async ensureWallet(userId: string, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    return client.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  async getWalletSummary(userId: string) {
    const wallet = await this.ensureWallet(userId);
    const account =
      typeof this.prisma.user?.findUnique === 'function'
        ? await this.prisma.user.findUnique({
            where: { id: userId },
            select: { transactionPasswordHash: true },
          })
        : null;
    return {
      userId: wallet.userId,
      mainUsdtBalance: wallet.mainUsdtBalance.toString(),
      personalRoiWallet: wallet.personalRoiWallet.toString(),
      directLevelWallet: wallet.directLevelWallet.toString(),
      differentialWallet: wallet.differentialWallet.toString(),
      sameRankExtraWallet: wallet.sameRankExtraWallet.toString(),
      rewardPoolWallet: wallet.rewardPoolWallet.toString(),
      blockedDifferential: wallet.blockedDifferential.toString(),
      totalDeposited: wallet.totalDeposited.toString(),
      totalWithdrawn: wallet.totalWithdrawn.toString(),
      earningWithdrawn: ((wallet as unknown as { earningWithdrawn?: { toString(): string } }).earningWithdrawn ?? { toString: () => '0' }).toString(),
      transactionPasswordSet: Boolean(account?.transactionPasswordHash),
      updatedAt: wallet.updatedAt,
    };
  }

  /**
   * Credits Wallet.mainUsdtBalance & totalDeposited from a verified BEP-20 deposit
   * and records the balanced DEPOSIT_CREDIT DoubleEntryBatch inside the caller's tx.
   */
  async creditMainUsdtFromDeposit(
    params: {
      userId: string;
      depositId: string;
      amountUsdt: string;
      actorId: string;
      txHash: string;
    },
    tx: Prisma.TransactionClient,
  ) {
    assertRealMoneyEnabled();
    await this.ensureWallet(params.userId, tx);

    const ledgerResult = await this.doubleEntryService.recordBatch(
      {
        batchType: 'DEPOSIT_CREDIT',
        referenceType: 'DEPOSIT_REQUEST',
        referenceId: params.depositId,
        idempotencyKey: `deposit:credit:${params.depositId}`,
        actorId: params.actorId,
        reason: `Verified BEP-20 USDT deposit ${params.txHash}`,
        entries: [
          {
            debitAccount: 'SYSTEM:BSC_TREASURY',
            amount: params.amountUsdt,
          },
          {
            creditAccount: `WALLET:${params.userId}:MAIN_USDT`,
            amount: params.amountUsdt,
          },
        ],
      },
      tx,
    );

    if (ledgerResult.deduplicated) {
      const existingWallet = await tx.wallet.findUniqueOrThrow({
        where: { userId: params.userId },
      });
      return { wallet: existingWallet, ledgerResult };
    }

    const wallet = await tx.wallet.update({
      where: { userId: params.userId },
      data: {
        mainUsdtBalance: { increment: params.amountUsdt },
        totalDeposited: { increment: params.amountUsdt },
      },
    });

    return { wallet, ledgerResult };
  }
}
