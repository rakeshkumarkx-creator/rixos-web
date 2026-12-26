import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { parseNonNegativeUsdt4 } from '../packages/capping.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';
import { SystemSettingsService } from '../system-settings/system-settings.service';

const P2P_TRANSFER_SETTING_KEY = 'P2P_TRANSFER_ENABLED';
const P2P_MIN_TRANSFER_SCALED = 10n * 10_000n; // 10.0000 USDT
const P2P_BATCH_TYPE = 'MEMBER_P2P_TRANSFER';

@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
    @Optional() private readonly settingsService?: SystemSettingsService,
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
      p2pTransferEnabled: await this.isP2PTransferEnabled(),
      updatedAt: wallet.updatedAt,
    };
  }

  /**
   * Owner-controlled kill switch for member-to-member (P2P) transfers.
   * DB setting wins over env; when neither is set the feature is ON
   * (owner decision, Dec 2026).
   */
  async isP2PTransferEnabled(): Promise<boolean> {
    const raw = this.settingsService
      ? await this.settingsService.getSetting(P2P_TRANSFER_SETTING_KEY)
      : process.env[P2P_TRANSFER_SETTING_KEY]?.trim() || null;
    if (raw === null || raw.trim() === '') return true;
    return raw.trim().toLowerCase() === 'true';
  }

  private async resolveP2PReceiver(
    identifier: string,
    client: Prisma.TransactionClient = this.prisma as unknown as Prisma.TransactionClient,
  ) {
    const raw = identifier?.trim() ?? '';
    if (!raw) return null;
    return client.user.findFirst({
      where: {
        OR: [
          { referralCode: raw },
          { referralCode: raw.toUpperCase() },
          { username: raw },
          { username: raw.toLowerCase() },
        ],
      },
      select: { id: true, username: true, referralCode: true, isActive: true, role: true },
    });
  }

  async lookupP2PReceiver(senderId: string, identifier: string) {
    if (!(await this.isP2PTransferEnabled())) {
      return { enabled: false, receiver: null, isSelf: false };
    }
    const receiver = await this.resolveP2PReceiver(identifier);
    if (!receiver) return { enabled: true, receiver: null, isSelf: false };
    if (receiver.id === senderId) return { enabled: true, receiver: null, isSelf: true };
    if (!receiver.isActive || receiver.role !== Role.MEMBER) {
      return { enabled: true, receiver: null, isSelf: false };
    }
    return {
      enabled: true,
      receiver: { username: receiver.username, referralCode: receiver.referralCode },
      isSelf: false,
    };
  }

  /**
   * Instant internal transfer from the sender's Main wallet to another
   * member's Main wallet, settled as one balanced double-entry batch.
   * No transaction PIN and no fee (owner decision). The caller supplies an
   * idempotency key per transfer intent; a replay returns the original
   * result without moving money twice.
   */
  async transferP2P(
    senderId: string,
    params: { receiver: string; amountUsdt: string; idempotencyKey: string },
  ) {
    assertRealMoneyEnabled();
    if (!(await this.isP2PTransferEnabled())) {
      throw new BadRequestException('P2P transfer is currently disabled.');
    }
    const idem = params.idempotencyKey?.trim();
    if (!idem) {
      throw new BadRequestException('idempotencyKey is required.');
    }
    let scaled: bigint;
    try {
      scaled = parsePositiveUsdt4(params.amountUsdt);
    } catch {
      throw new BadRequestException('Invalid amount.');
    }
    if (scaled < P2P_MIN_TRANSFER_SCALED) {
      throw new BadRequestException('Minimum transfer is 10 USDT.');
    }
    const amountStr = formatUsdt4(scaled);
    const fullIdempotencyKey = `p2p-transfer:${idem}`;

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const sender = await tx.user.findUnique({
        where: { id: senderId },
        select: { id: true, username: true },
      });
      if (!sender) {
        throw new BadRequestException('Sender member not found.');
      }

      const receiver = await this.resolveP2PReceiver(params.receiver, tx);
      if (!receiver) {
        throw new BadRequestException('Receiver member not found.');
      }
      if (receiver.id === senderId) {
        throw new BadRequestException('You cannot transfer to yourself.');
      }
      if (!receiver.isActive || receiver.role !== Role.MEMBER) {
        throw new BadRequestException('Receiver member is not available for transfers.');
      }

      await this.ensureWallet(senderId, tx);
      await this.ensureWallet(receiver.id, tx);

      // Lock both user rows in a deterministic order to avoid deadlocks.
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        const lockIds = [senderId, receiver.id].sort();
        for (const lockId of lockIds) {
          await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${lockId} FOR UPDATE`;
        }
      }

      const senderAccount = `WALLET:${senderId}:MAIN_USDT`;
      const receiverAccount = `WALLET:${receiver.id}:MAIN_USDT`;

      const existing = await tx.doubleEntryBatch.findUnique({
        where: { idempotencyKey: fullIdempotencyKey },
        include: { entries: true },
      });
      if (existing) {
        const matches = existing.entries.some(
          (e) => e.debitAccount === senderAccount && e.amount.toString() === amountStr,
        );
        if (!matches) {
          throw new ConflictException('This transfer key was already used for a different transfer.');
        }
        const senderWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: senderId } });
        return {
          deduplicated: true,
          amountUsdt: amountStr,
          receiver: { username: receiver.username, referralCode: receiver.referralCode },
          senderMainBalanceAfter: senderWallet.mainUsdtBalance.toString(),
        };
      }

      const senderWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: senderId } });
      const currentScaled = parseNonNegativeUsdt4(senderWallet.mainUsdtBalance.toString());
      if (currentScaled < scaled) {
        throw new BadRequestException(
          `Insufficient Main wallet balance (${formatUsdt4(currentScaled)}) for transfer of ${amountStr}.`,
        );
      }

      const ledgerResult = await this.doubleEntryService.recordBatch(
        {
          batchType: P2P_BATCH_TYPE,
          referenceType: 'P2P_TRANSFER',
          referenceId: receiver.id,
          idempotencyKey: fullIdempotencyKey,
          actorId: senderId,
          reason: `P2P transfer ${amountStr} USDT from ${sender.username} to ${receiver.username}`,
          entries: [
            { debitAccount: senderAccount, amount: amountStr },
            { creditAccount: receiverAccount, amount: amountStr },
          ],
        },
        tx,
      );
      if (ledgerResult.deduplicated) {
        const current = await tx.wallet.findUniqueOrThrow({ where: { userId: senderId } });
        return {
          deduplicated: true,
          amountUsdt: amountStr,
          receiver: { username: receiver.username, referralCode: receiver.referralCode },
          senderMainBalanceAfter: current.mainUsdtBalance.toString(),
        };
      }

      const updatedSender = await tx.wallet.update({
        where: { userId: senderId },
        data: { mainUsdtBalance: { decrement: amountStr } },
      });
      await tx.wallet.update({
        where: { userId: receiver.id },
        data: { mainUsdtBalance: { increment: amountStr } },
      });

      await tx.auditLog.create({
        data: {
          actorId: senderId,
          action: 'P2P_TRANSFER',
          targetType: 'User',
          targetId: receiver.id,
          beforeState: { senderMainUsdtBalance: formatUsdt4(currentScaled) },
          afterState: {
            receiverId: receiver.id,
            receiverUsername: receiver.username,
            receiverReferralCode: receiver.referralCode,
            amountUsdt: amountStr,
            senderMainUsdtBalance: updatedSender.mainUsdtBalance.toString(),
            idempotencyKey: fullIdempotencyKey,
          },
        },
      });

      return {
        deduplicated: false,
        amountUsdt: amountStr,
        receiver: { username: receiver.username, referralCode: receiver.referralCode },
        senderMainBalanceAfter: updatedSender.mainUsdtBalance.toString(),
      };
    });
  }

  async listMyP2PTransfers(userId: string) {
    const myAccount = `WALLET:${userId}:MAIN_USDT`;
    const batches = await this.prisma.doubleEntryBatch.findMany({
      where: {
        batchType: P2P_BATCH_TYPE,
        OR: [
          { entries: { some: { debitAccount: myAccount } } },
          { entries: { some: { creditAccount: myAccount } } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { entries: { orderBy: { lineNumber: 'asc' } } },
    });

    const counterpartyIds = new Set<string>();
    for (const batch of batches) {
      for (const entry of batch.entries) {
        for (const account of [entry.debitAccount, entry.creditAccount]) {
          if (account && account.startsWith('WALLET:') && account.endsWith(':MAIN_USDT')) {
            const ownerId = account.slice('WALLET:'.length, -':MAIN_USDT'.length);
            if (ownerId && ownerId !== userId) counterpartyIds.add(ownerId);
          }
        }
      }
    }
    const counterparties = counterpartyIds.size
      ? await this.prisma.user.findMany({
          where: { id: { in: [...counterpartyIds] } },
          select: { id: true, username: true, referralCode: true },
        })
      : [];
    const byId = new Map(counterparties.map((u) => [u.id, u]));

    return batches.map((batch) => {
      const sent = batch.entries.some((e) => e.debitAccount === myAccount);
      const counterpartyAccount = batch.entries
        .map((e) => e.creditAccount ?? e.debitAccount)
        .find((a) => a && a !== myAccount) ?? null;
      const counterpartyId = counterpartyAccount?.startsWith('WALLET:')
        ? counterpartyAccount.slice('WALLET:'.length, -':MAIN_USDT'.length)
        : null;
      const cp = counterpartyId ? byId.get(counterpartyId) : undefined;
      return {
        id: batch.id,
        direction: sent ? 'SENT' : 'RECEIVED',
        amountUsdt: batch.totalDebit.toString(),
        counterparty: cp
          ? { username: cp.username, referralCode: cp.referralCode }
          : null,
        createdAt: batch.createdAt,
      };
    });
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
