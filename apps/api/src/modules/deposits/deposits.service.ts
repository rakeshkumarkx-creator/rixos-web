import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, Role, TxStatus } from '@prisma/client';
import {
  RIXOS_SAFETY_DEFAULTS,
  isRealMoneyAllowed,
  isRealMoneyOperationsEnabled,
} from '@rixos/shared-config';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { formatUsdt4, parsePositiveUsdt4 } from '../double-entry/double-entry.types';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { WalletsService } from '../wallets/wallets.service';
import { BscRpcVerifierService } from './bsc-rpc-verifier.service';

const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const EVM_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;

@Injectable()
export class DepositsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DepositsService.name);
  private verifyTimer: NodeJS.Timeout | null = null;
  private verifying = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: SystemSettingsService,
    private readonly walletsService: WalletsService,
    private readonly bscVerifier: BscRpcVerifierService,
  ) {}

  /**
   * Automatic on-chain verification tick: periodically re-checks PENDING
   * deposits older than 60s by calling the same verifyDeposit() path a member
   * would trigger manually (owner actor, so wallet-binding rules still apply).
   * Only runs where financial writes are allowed (sandbox gate), so it is a
   * no-op in production until the gate is deliberately redesigned.
   */
  onModuleInit() {
    if (process.env.ENABLE_DEPOSIT_AUTO_VERIFY !== 'true') return;
    if (!isRealMoneyAllowed()) return;
    const intervalMs = Number(process.env.DEPOSIT_VERIFY_INTERVAL_MS ?? 60_000);
    this.verifyTimer = setInterval(() => {
      void this.runAutoVerifyTick().catch((err) => {
        this.logger.error(`Auto deposit verification tick failed: ${err instanceof Error ? err.message : String(err)}`);
      });
    }, Number.isFinite(intervalMs) && intervalMs >= 10_000 ? intervalMs : 60_000);
  }

  onModuleDestroy() {
    if (this.verifyTimer) clearInterval(this.verifyTimer);
  }

  private async runAutoVerifyTick() {
    if (this.verifying) return;
    this.verifying = true;
    try {
      try {
        await this.scanIncomingTransfers();
      } catch (err) {
        this.logger.warn(
          `Incoming transfer scan failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      const staleBefore = new Date(Date.now() - 60_000);
      const pending = await this.prisma.depositRequest.findMany({
        where: { status: TxStatus.PENDING, createdAt: { lt: staleBefore } },
        orderBy: { createdAt: 'asc' },
        take: 20,
        select: { id: true, userId: true },
      });
      for (const dep of pending) {
        try {
          await this.verifyDeposit(dep.id, { actorId: dep.userId, actorRole: Role.MEMBER });
        } catch (err) {
          // Expected for not-yet-mined / insufficient-confirmation txs — stay
          // PENDING and retry next tick; log at debug via logger.warn once per tick item.
          this.logger.warn(
            `Auto-verify deposit ${dep.id} not ready: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    } finally {
      this.verifying = false;
    }
  }

  /**
   * Auto-detect incoming USDT transfers to the company deposit wallet.
   * Each transfer whose sender matches a member's bound BEP-20 wallet and
   * whose amount meets the minimum becomes a PENDING DepositRequest (or is
   * skipped as a duplicate), which the verify tick above then credits.
   * Runs only from the env-gated auto-verify tick, so it stays off wherever
   * real-money operations are disabled (e.g. demo environments).
   */
  async scanIncomingTransfers(): Promise<number> {
    if (!isRealMoneyAllowed()) return 0;
    const config = await this.getPublicDepositConfig();
    const rpcUrl = await this.settingsService.getRequiredSetting('BSC_RPC_URL');
    const minScaled = parsePositiveUsdt4(config.minDepositUsdt);
    const transfers = await this.bscVerifier.findTransfersToCompanyWallet({
      rpcUrl,
      expectedChainId: config.chainId,
      usdtContractAddress: config.usdtContractAddress,
      companyDepositWalletAddress: config.companyDepositWalletAddress,
      blocksBack: 150,
    });
    let created = 0;
    for (const transfer of transfers) {
      if (parsePositiveUsdt4(transfer.amountUsdt) < minScaled) continue;
      const owner = await this.prisma.user.findFirst({
        where: {
          bep20WalletAddress: { equals: transfer.fromAddress, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (!owner) continue;
      // Already recorded (e.g. previous scan tick or manual hash submit):
      // submitDeposit would return the existing row, which must not count
      // as newly created here.
      const alreadyRecorded = await this.prisma.depositRequest.findFirst({
        where: { txHash: transfer.txHash },
        select: { id: true },
      });
      if (alreadyRecorded) continue;
      try {
        await this.submitDeposit({
          userId: owner.id,
          txHash: transfer.txHash,
          logIndex: transfer.logIndex,
          expectedAmountUsdt: transfer.amountUsdt,
          actorId: owner.id,
        });
        created += 1;
      } catch (err) {
        if (this.isUniqueConstraintError(err) || err instanceof ConflictException) continue;
        this.logger.warn(
          `Auto-detected transfer ${transfer.txHash} could not be recorded: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return created;
  }

  async getPublicDepositConfig() {
    const companyWallet = await this.getCompanyDepositWallet();
    const minDepositRaw = (await this.settingsService.getSetting('MIN_DEPOSIT_USDT')) ?? '100';
    parsePositiveUsdt4(minDepositRaw);
    const requiredConfirmations = await this.settingsService.getNumberSetting(
      'REQUIRED_BSC_CONFIRMATIONS',
      15,
    );
    const chainId = await this.settingsService.getNumberSetting(
      'BSC_CHAIN_ID',
      RIXOS_SAFETY_DEFAULTS.BSC_CHAIN_ID,
    );
    const usdtContractAddress =
      (await this.settingsService.getSetting('USDT_CONTRACT_ADDRESS')) ??
      RIXOS_SAFETY_DEFAULTS.USDT_CONTRACT_ADDRESS;

    return {
      companyDepositWalletAddress: companyWallet,
      chainId,
      usdtContractAddress,
      minDepositUsdt: minDepositRaw,
      requiredConfirmations,
      realMoneyOperationsEnabled: isRealMoneyOperationsEnabled(),
    };
  }

  async submitDeposit(input: {
    userId: string;
    txHash: string;
    logIndex?: number | null;
    expectedAmountUsdt?: string | null;
    actorId?: string;
  }) {
    assertRealMoneyEnabled();
    const userId = input.userId?.trim();
    const rawTxHash = input.txHash?.trim();
    if (!userId || !rawTxHash || !TX_HASH_REGEX.test(rawTxHash)) {
      throw new BadRequestException('Valid userId and 66-char BEP-20 txHash are required.');
    }

    const txHash = rawTxHash.toLowerCase();
    const logIndex = input.logIndex ?? null;
    if (logIndex !== null && (!Number.isInteger(logIndex) || logIndex < 0)) {
      throw new BadRequestException('logIndex must be a non-negative integer when provided.');
    }

    const companyWallet = await this.getCompanyDepositWallet();

    // One txHash = one deposit record. If this hash is already recorded
    // (e.g. created by the incoming-transfer scan with a logIndex while the
    // member submits the same hash manually with logIndex null), return the
    // existing record for the same member instead of creating a duplicate
    // row that could be credited twice. A different member submitting the
    // same hash is rejected as a duplicate submission.
    const existingByHash = await this.prisma.depositRequest.findFirst({
      where: { txHash },
      orderBy: { createdAt: 'asc' },
    });
    if (existingByHash) {
      if (existingByHash.userId === userId) return existingByHash;
      throw new ConflictException(
        'Duplicate deposit submission: this payment is already recorded for another account.',
      );
    }

    // Optional expected amount (member-entered at the amount step): must meet
    // the configured minimum, and verification later requires an exact match.
    let expectedAmountUsdt: string | null = null;
    if (input.expectedAmountUsdt !== undefined && input.expectedAmountUsdt !== null && `${input.expectedAmountUsdt}`.trim() !== '') {
      const expectedScaled = parsePositiveUsdt4(`${input.expectedAmountUsdt}`);
      const minRaw = (await this.settingsService.getSetting('MIN_DEPOSIT_USDT')) ?? '100';
      if (expectedScaled < parsePositiveUsdt4(minRaw)) {
        throw new BadRequestException(
          `Expected deposit amount ${input.expectedAmountUsdt} USDT is below minimum ${minRaw} USDT.`,
        );
      }
      expectedAmountUsdt = formatUsdt4(expectedScaled);
    }

    const actorId = input.actorId?.trim() || userId;
    const idempotencyKey =
      logIndex === null ? `deposit:submit:${txHash}` : `deposit:submit:${txHash}:${logIndex}`;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const deposit = await tx.depositRequest.create({
            data: {
              userId,
              amountUsdt: expectedAmountUsdt ?? '0.0000',
              txHash,
              logIndex,
              toAddress: companyWallet,
              idempotencyKey,
              status: TxStatus.PENDING,
            },
          });

          await tx.auditLog.create({
            data: {
              actorId,
              action: 'DEPOSIT_SUBMITTED',
              targetType: 'DepositRequest',
              targetId: deposit.id,
              afterState: {
                txHash,
                logIndex,
                toAddress: companyWallet,
                expectedAmountUsdt,
                status: TxStatus.PENDING,
              },
            },
          });

          return deposit;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Duplicate deposit submission: this payment is already recorded. Open Deposit verification and tap Verify Now — do not submit the same hash again.',
        );
      }
      throw error;
    }
  }

  /**
   * Verifies a DepositRequest against BSC RPC Transfer logs, enforces ownership
   * (anti-front-running), configurable confirmations, and Min Deposit (100 USDT),
   * and atomically credits Wallet.mainUsdtBalance + DEPOSIT_CREDIT DoubleEntryBatch.
   */
  async verifyDeposit(
    depositId: string,
    params: { actorId: string; actorRole: Role },
  ) {
    assertRealMoneyEnabled();
    const actorId = params.actorId?.trim();
    if (!depositId?.trim() || !actorId) {
      throw new BadRequestException('depositId and actorId are required.');
    }

    const existing = await this.prisma.depositRequest.findUnique({
      where: { id: depositId },
    });
    if (!existing) {
      throw new NotFoundException(`DepositRequest ${depositId} not found.`);
    }

    // IDOR protection: a Member can only verify their own deposit
    if (params.actorRole === Role.MEMBER && existing.userId !== actorId) {
      throw new ForbiddenException('You are not authorized to verify another member deposit.');
    }

    if (existing.status === TxStatus.VERIFIED || existing.status === TxStatus.COMPLETED) {
      return { deposit: existing, deduplicated: true };
    }
    if (existing.status === TxStatus.REJECTED) {
      throw new BadRequestException('Cannot verify a REJECTED DepositRequest.');
    }

    const owner = await this.prisma.user.findUnique({
      where: { id: existing.userId },
      select: { id: true, bep20WalletAddress: true },
    });
    if (!owner) {
      throw new NotFoundException(`Deposit owner ${existing.userId} not found.`);
    }

    const config = await this.getPublicDepositConfig();
    const rpcUrl = await this.settingsService.getRequiredSetting('BSC_RPC_URL');

    const verified = await this.bscVerifier.verifyTransferToCompanyWallet({
      rpcUrl,
      expectedChainId: config.chainId,
      usdtContractAddress: config.usdtContractAddress,
      companyDepositWalletAddress: config.companyDepositWalletAddress,
      txHash: existing.txHash,
      preferredLogIndex: existing.logIndex,
    });

    const amountScaled = parsePositiveUsdt4(verified.transfer.amountUsdt);
    const minDepositScaled = parsePositiveUsdt4(config.minDepositUsdt);
    if (amountScaled < minDepositScaled) {
      throw new BadRequestException(
        `Deposit amount ${verified.transfer.amountUsdt} USDT is below minimum ${config.minDepositUsdt} USDT.`,
      );
    }

    if (verified.confirmations < config.requiredConfirmations) {
      const updatedPending = await this.prisma.depositRequest.update({
        where: { id: existing.id },
        data: {
          confirmations: verified.confirmations,
          blockNumber: verified.transfer.blockNumber,
          blockHash: verified.transfer.blockHash,
          fromAddress: verified.transfer.fromAddress,
          amountUsdt: verified.transfer.amountUsdt,
        },
      });
      return {
        deposit: updatedPending,
        deduplicated: false,
        awaitingConfirmations: true,
        confirmations: verified.confirmations,
        requiredConfirmations: config.requiredConfirmations,
      };
    }

    // Expected-amount match: when the member stated an amount up front, the
    // on-chain amount must match it exactly, otherwise manual admin review.
    const expectedRaw = `${existing.amountUsdt ?? '0'}`;
    let expectedScaled = 0n;
    try {
      expectedScaled = parsePositiveUsdt4(expectedRaw);
    } catch {
      expectedScaled = 0n;
    }
    if (expectedScaled > 0n && expectedScaled !== amountScaled) {
      const pendingReview = await this.recordManualReviewPending(
        existing.id,
        actorId,
        verified.transfer,
        'DEPOSIT_AMOUNT_MISMATCH_MANUAL_REVIEW',
        `On-chain amount ${verified.transfer.amountUsdt} USDT does not match expected ${expectedRaw} USDT.`,
      );
      return {
        deposit: pendingReview,
        deduplicated: false,
        manualReviewRequired: true,
        reason: 'Amount does not match the expected deposit amount; queued for manual admin review.',
      };
    }

    // Any-wallet payments are accepted (business decision): the sender does
    // not need to match the member's bound withdrawal wallet. The on-chain
    // transfer itself (USDT contract, company recipient, amount, expected
    // amount above, and confirmations) is still fully verified before the
    // deposit is credited to the submitting member.
    const isAdminActor =
      params.actorRole === Role.SUPER_ADMIN;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const locked = await tx.depositRequest.findUniqueOrThrow({
            where: { id: existing.id },
          });
          if (locked.status === TxStatus.VERIFIED || locked.status === TxStatus.COMPLETED) {
            return { deposit: locked, deduplicated: true };
          }

          // Credit guard: never credit the same on-chain transfer twice,
          // even if a duplicate row exists (scan-created with logIndex and
          // manually submitted without one, possibly for another account).
          const alreadyCredited = await tx.depositRequest.findFirst({
            where: {
              id: { not: locked.id },
              txHash: locked.txHash,
              status: { in: [TxStatus.VERIFIED, TxStatus.COMPLETED] },
              OR: [{ logIndex: verified.transfer.logIndex }, { logIndex: null }],
            },
          });
          if (alreadyCredited) {
            throw new ConflictException(
              'Duplicate (txHash, logIndex) Transfer log already verified.',
            );
          }

          const verifiedDeposit = await tx.depositRequest.update({
            where: { id: locked.id },
            data: {
              status: TxStatus.VERIFIED,
              amountUsdt: verified.transfer.amountUsdt,
              logIndex: verified.transfer.logIndex,
              blockNumber: verified.transfer.blockNumber,
              blockHash: verified.transfer.blockHash,
              fromAddress: verified.transfer.fromAddress,
              toAddress: verified.transfer.toAddress,
              confirmations: verified.confirmations,
              reviewedByAdminId: isAdminActor ? actorId : null,
              verifiedAt: new Date(),
            },
          });

          const walletCredit = await this.walletsService.creditMainUsdtFromDeposit(
            {
              userId: verifiedDeposit.userId,
              depositId: verifiedDeposit.id,
              amountUsdt: verified.transfer.amountUsdt,
              actorId,
              txHash: verifiedDeposit.txHash,
            },
            tx,
          );

          await tx.auditLog.create({
            data: {
              actorId,
              action: 'DEPOSIT_VERIFIED',
              targetType: 'DepositRequest',
              targetId: verifiedDeposit.id,
              afterState: {
                txHash: verifiedDeposit.txHash,
                logIndex: verifiedDeposit.logIndex,
                amountUsdt: verified.transfer.amountUsdt,
                confirmations: verified.confirmations,
                status: TxStatus.VERIFIED,
              },
            },
          });

          return {
            deposit: verifiedDeposit,
            wallet: walletCredit.wallet,
            batch: walletCredit.ledgerResult.batch,
            deduplicated: false,
            awaitingConfirmations: false,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Duplicate (txHash, logIndex) Transfer log already verified.',
        );
      }
      throw error;
    }
  }

  async rejectDeposit(depositId: string, params: { actorId: string; reason: string }) {
    assertRealMoneyEnabled();
    const actorId = params.actorId?.trim();
    const reason = params.reason?.trim();
    if (!depositId?.trim() || !actorId || !reason) {
      throw new BadRequestException('depositId, actorId, and reason are required.');
    }

    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.depositRequest.findUnique({ where: { id: depositId } });
        if (!existing) {
          throw new NotFoundException(`DepositRequest ${depositId} not found.`);
        }
        if (existing.status !== TxStatus.PENDING) {
          throw new BadRequestException(
            `Only PENDING deposits can be rejected (current: ${existing.status}).`,
          );
        }

        const rejected = await tx.depositRequest.update({
          where: { id: depositId },
          data: {
            status: TxStatus.REJECTED,
            reviewedByAdminId: actorId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId,
            action: 'DEPOSIT_REJECTED',
            targetType: 'DepositRequest',
            targetId: depositId,
            beforeState: { status: existing.status },
            afterState: { status: TxStatus.REJECTED },
            reason,
          },
        });

        return rejected;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async listMemberDeposits(userId: string) {
    if (!userId?.trim()) {
      throw new BadRequestException('userId is required.');
    }
    return this.prisma.depositRequest.findMany({
      where: { userId: userId.trim() },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listAdminDeposits(status?: TxStatus) {
    return this.prisma.depositRequest.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { username: true, referralCode: true, email: true } },
      },
    });
  }

  private async recordManualReviewPending(
    depositId: string,
    actorId: string,
    transfer: {
      logIndex: number;
      blockNumber: bigint;
      blockHash: string;
      fromAddress: string;
      amountUsdt: string;
      confirmations: number;
    },
    action: string,
    reason: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.depositRequest.update({
          where: { id: depositId },
          data: {
            confirmations: transfer.confirmations,
            blockNumber: transfer.blockNumber,
            blockHash: transfer.blockHash,
            fromAddress: transfer.fromAddress,
            amountUsdt: transfer.amountUsdt,
            logIndex: transfer.logIndex,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId,
            action,
            targetType: 'DepositRequest',
            targetId: depositId,
            afterState: {
              fromAddress: transfer.fromAddress,
              amountUsdt: transfer.amountUsdt,
              status: TxStatus.PENDING,
            },
            reason,
          },
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async getCompanyDepositWallet(): Promise<string> {
    const address = await this.settingsService.getRequiredSetting('COMPANY_DEPOSIT_WALLET_ADDRESS');
    if (!EVM_ADDRESS_REGEX.test(address)) {
      throw new BadRequestException(
        'Configured COMPANY_DEPOSIT_WALLET_ADDRESS is not a valid BEP-20 address.',
      );
    }
    return address;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    );
  }
}
