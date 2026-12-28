import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { TxStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import {
  ChampionPoolService,
  computeWithdrawalSplit4,
} from '../champion-pool/champion-pool.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { parseNonNegativeUsdt4 } from '../packages/capping.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { BscRpcVerifierService } from '../deposits/bsc-rpc-verifier.service';
import { PayoutHotWalletSigner } from './payout-signer.service';
import { RIXOS_SAFETY_DEFAULTS } from '@rixos/shared-config';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';
import { verifySecretValue } from '../auth/password-hash';

const MIN_WITHDRAWAL_SCALED = 10n * 10_000n; // 10.0000 USDT

export interface AutoPayoutResult {
  skipped: boolean;
  reason?: string;
  pendingConfirmation?: boolean;
  txHash?: string;
  settlement?: unknown;
}

@Injectable()
export class WithdrawalsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WithdrawalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
    private readonly championPoolService: ChampionPoolService,
    // Optional so existing unit-test constructions stay valid; when present
    // (production wiring) and an RPC URL is configured, payout hashes are
    // verified on-chain before settlement.
    @Optional() private readonly settingsService?: SystemSettingsService,
    @Optional() private readonly bscVerifier?: BscRpcVerifierService,
    @Optional() private readonly payoutSigner?: PayoutHotWalletSigner,
  ) {}

  private readonly autoPayoutInFlight = new Set<string>();
  private payoutRetryTimer: NodeJS.Timeout | null = null;
  private payoutRetryRunning = false;

  /**
   * Retry tick for auto payouts that never settled: rows already broadcast
   * (txHash present) resume at receipt-checking so a retry can never send
   * a second payment; rows that never broadcast (transient skip at request
   * time, e.g. an RPC balance misread) are retried through the normal
   * member path with all limits/frozen checks applied.
   */
  onModuleInit() {
    if (!this.autoPayoutConfig().enabled) return;
    const intervalMs = Number(process.env.PAYOUT_RETRY_INTERVAL_MS ?? 60_000);
    this.payoutRetryTimer = setInterval(() => {
      void this.runAutoPayoutRetryTick().catch((err) => {
        this.logger.error(
          `Auto payout retry tick failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, Number.isFinite(intervalMs) && intervalMs >= 10_000 ? intervalMs : 60_000);
  }

  onModuleDestroy() {
    if (this.payoutRetryTimer) {
      clearInterval(this.payoutRetryTimer);
      this.payoutRetryTimer = null;
    }
  }

  private async runAutoPayoutRetryTick() {
    if (this.payoutRetryRunning) return;
    this.payoutRetryRunning = true;
    try {
      const systemActorId = process.env.SYSTEM_ACTOR_ID?.trim();
      if (!systemActorId) return;
      const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const twoMinutesAgo = new Date(Date.now() - 120_000);
      const stuck = await this.prisma.withdrawalRequest.findMany({
        where: {
          status: TxStatus.PENDING,
          createdAt: { gte: cutoff },
          OR: [{ txHash: { not: null } }, { createdAt: { lt: twoMinutesAgo } }],
        },
        orderBy: { createdAt: 'asc' },
        take: 10,
        select: { id: true, userId: true, txHash: true },
      });
      for (const wd of stuck) {
        const alreadySent = Boolean(wd.txHash?.trim());
        const res = await this.processAutoPayout(
          wd.id,
          alreadySent ? systemActorId : wd.userId,
          alreadySent ? { adminInitiated: true } : undefined,
        ).catch(() => null);
        if (res && !res.skipped && !res.pendingConfirmation) {
          this.logger.log(`Auto payout settled on retry for ${wd.id} (${res.txHash ?? 'no-hash'})`);
        }
      }
    } finally {
      this.payoutRetryRunning = false;
    }
  }

  async requestWithdrawal(params: {
    userId: string;
    grossAmountUsdt: string;
    toAddress: string;
    idempotencyKey: string;
    actorId: string;
    txnPassword?: string;
  }) {
    assertRealMoneyEnabled();
    if (!params.toAddress?.trim() || !params.idempotencyKey?.trim()) {
      throw new BadRequestException('toAddress and idempotencyKey are required.');
    }

    const grossScaled = parsePositiveUsdt4(params.grossAmountUsdt);
    if (grossScaled < MIN_WITHDRAWAL_SCALED) {
      throw new BadRequestException('Minimum withdrawal is 10.0000 USDT.');
    }

    const split = computeWithdrawalSplit4(formatUsdt4(grossScaled));

    const result = await runSerializableWithRetry(this.prisma, async (tx) => {
      const existing = await tx.withdrawalRequest.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) {
        return { deduplicated: true, withdrawal: existing };
      }

      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${params.userId} FOR UPDATE`;
      }

      const wallet = await tx.wallet.findUnique({
        where: { userId: params.userId },
      });

      // Transaction password (6-digit PIN) gates every withdrawal request.
      const account =
        typeof tx.user?.findUnique === 'function'
          ? await tx.user.findUnique({
              where: { id: params.userId },
              select: { transactionPasswordHash: true, isWithdrawalFrozen: true },
            })
          : null;
      if (account?.isWithdrawalFrozen) {
        throw new BadRequestException(
          'Withdrawals are blocked for this account. Please contact support.',
        );
      }
      // (tx.user is always present on the real Prisma client; the typeof
      // guard only keeps legacy unit-test doubles without a user table working.)
      if (typeof tx.user?.findUnique === 'function' && !account?.transactionPasswordHash) {
        throw new BadRequestException(
          'Transaction password is not set. Please set it from Profile > Security before withdrawing.',
        );
      }
      if (typeof tx.user?.findUnique === 'function' && !params.txnPassword) {
        throw new BadRequestException('Transaction password is required for withdrawal.');
      }
      if (account?.transactionPasswordHash && !verifySecretValue(params.txnPassword ?? '', account.transactionPasswordHash)) {
        throw new BadRequestException('Invalid transaction password.');
      }

      // Withdrawable balance = main wallet + all earning sub-wallets
      // (blocked differential excluded). Debit waterfall order
      // (earning first, main wallet last):
      // PERSONAL_ROI -> DIRECT_LEVEL -> DIFFERENTIAL ->
      // SAME_RANK_EXTRA -> REWARD_POOL -> MAIN_USDT. A later rejection
      // refunds the full gross amount to MAIN_USDT (see
      // rejectWithdrawal), so the member's total withdrawable balance
      // is conserved either way.
      const buckets = [
        { field: 'personalRoiWallet', account: 'PERSONAL_ROI' },
        { field: 'directLevelWallet', account: 'DIRECT_LEVEL' },
        { field: 'differentialWallet', account: 'DIFFERENTIAL' },
        { field: 'sameRankExtraWallet', account: 'SAME_RANK_EXTRA' },
        { field: 'rewardPoolWallet', account: 'REWARD_POOL' },
        { field: 'mainUsdtBalance', account: 'MAIN_USDT' },
      ] as const;
      let totalAvailableScaled = 0n;
      let remainingScaled = grossScaled;
      const debits: Array<{ field: string; account: string; amount: string }> = [];
      for (const bucket of buckets) {
        const rawBalance = wallet
          ? (wallet as unknown as Record<string, unknown>)[bucket.field]
          : undefined;
        const balanceScaled =
          rawBalance === undefined || rawBalance === null
            ? 0n
            : parseNonNegativeUsdt4(rawBalance as never);
        totalAvailableScaled += balanceScaled;
        if (remainingScaled > 0n && balanceScaled > 0n) {
          const take = balanceScaled < remainingScaled ? balanceScaled : remainingScaled;
          debits.push({ field: bucket.field, account: bucket.account, amount: formatUsdt4(take) });
          remainingScaled -= take;
        }
      }
      if (remainingScaled > 0n) {
        throw new BadRequestException(
          `Insufficient balance (${formatUsdt4(totalAvailableScaled)} < ${split.grossAmountUsdt}).`,
        );
      }

      await this.doubleEntryService.recordBatch(
        {
          batchType: 'WITHDRAWAL_HOLD',
          referenceType: 'WITHDRAWAL_REQUEST',
          referenceId: params.idempotencyKey,
          idempotencyKey: `wd:hold:${params.idempotencyKey}`,
          actorId: params.actorId,
          reason: `Hold ${split.grossAmountUsdt} USDT for withdrawal (90/5/5 split)`,
          entries: [
            ...debits.map((d) => ({
              debitAccount: `WALLET:${params.userId}:${d.account}`,
              amount: d.amount,
            })),
            {
              creditAccount: 'TREASURY:WITHDRAWAL_ESCROW',
              amount: split.grossAmountUsdt,
            },
          ],
        },
        tx,
      );

      const walletDecrements: Record<string, { decrement: string }> = {};
      for (const d of debits) {
        walletDecrements[d.field] = { decrement: d.amount };
      }
      await tx.wallet.update({
        where: { userId: params.userId },
        data: walletDecrements as never,
      });

      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:WITHDRAWAL_ESCROW' },
        update: { balance: { increment: split.grossAmountUsdt } },
        create: {
          accountKey: 'TREASURY:WITHDRAWAL_ESCROW',
          balance: split.grossAmountUsdt,
        },
      });

      const withdrawal = await tx.withdrawalRequest.create({
        data: {
          userId: params.userId,
          grossAmount: split.grossAmountUsdt,
          netUserAmount: split.netUserAmountUsdt,
          companyFee: split.companyFeeUsdt,
          poolFee: split.poolFeeUsdt,
          toAddress: params.toAddress.trim(),
          idempotencyKey: params.idempotencyKey,
          status: 'PENDING',
        },
      });

      return { deduplicated: false, withdrawal, split };
    });

    // Full-auto path (flag-gated, limits below): eligible requests are paid
    // by the hot wallet without any admin touch, 24x7. Anything ineligible
    // simply stays PENDING for the normal admin manual payout flow.
    if (!result.deduplicated) {
      void this.processAutoPayout(result.withdrawal.id, params.userId).catch(() => undefined);
    }
    return result;
  }

  private autoPayoutConfig() {
    const parseCap = (value: string | undefined, fallback: string): bigint => {
      try {
        return parsePositiveUsdt4(value?.trim() || fallback);
      } catch {
        return parsePositiveUsdt4(fallback);
      }
    };
    return {
      signerConfigured: Boolean(
        this.payoutSigner && process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY?.trim(),
      ),
      enabled:
        process.env.PAYOUT_AUTO_ENABLED?.trim() === 'true' &&
        Boolean(this.payoutSigner) &&
        Boolean(process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY?.trim()),
      maxPerTxScaled: parseCap(process.env.PAYOUT_AUTO_MAX_PER_TX_USDT, '1000'),
      dailyLimitScaled: parseCap(process.env.PAYOUT_AUTO_DAILY_LIMIT_USDT, '5000'),
    };
  }

  /**
   * Fully automatic payout for eligible withdrawals (Phase 2/3):
   * member request (auto mode) or explicit admin action (adminInitiated)
   * -> hot wallet broadcasts the net USDT payout -> on-chain receipt is
   * verified -> the existing settlement path completes the withdrawal.
   * Never throws for business reasons: ineligible/failed attempts return
   * { skipped: true, reason } and leave the request PENDING for the manual
   * admin flow. A broadcast hash is persisted BEFORE verification so a
   * retry resumes from receipt-checking instead of sending a second payment.
   */
  async processAutoPayout(
    withdrawalId: string,
    actorId: string,
    opts?: { adminInitiated?: boolean },
  ): Promise<AutoPayoutResult> {
    const cfg = this.autoPayoutConfig();
    const adminInitiated = opts?.adminInitiated === true;
    const skip = (reason: string): AutoPayoutResult => {
      this.logger.warn(`Auto payout skipped for ${withdrawalId}: ${reason}`);
      return { skipped: true, reason };
    };
    if (!adminInitiated && !cfg.enabled) return skip('auto-disabled');
    if (!cfg.signerConfigured) return skip('hot-wallet-not-configured');
    if (this.autoPayoutInFlight.has(withdrawalId)) {
      return skip('already-in-flight');
    }
    this.autoPayoutInFlight.add(withdrawalId);
    try {
      const wd = await this.prisma.withdrawalRequest.findUnique({
        where: { id: withdrawalId },
        include: {
          user: { select: { id: true, isActive: true, isWithdrawalFrozen: true } },
        },
      });
      if (!wd) return skip('not-found');
      if (wd.status === 'COMPLETED') {
        return { skipped: true, reason: 'already-completed', txHash: wd.txHash ?? undefined };
      }
      if (wd.status !== 'PENDING') return skip(`status-${wd.status}`);

      const member = (wd as { user?: { isActive?: boolean; isWithdrawalFrozen?: boolean } }).user;
      if (!adminInitiated && member && (!member.isActive || member.isWithdrawalFrozen)) {
        return skip('member-inactive-or-frozen');
      }

      const netStr = formatUsdt4(parsePositiveUsdt4(wd.netUserAmount.toString()));
      const netScaled = parsePositiveUsdt4(netStr);

      if (!adminInitiated) {
        // Owner decision (Dec 2026): there is no first-withdrawal manual
        // gate — every withdrawal within the auto limits pays automatically,
        // including a member's very first one. Per-tx and daily caps plus
        // the bound address + Txn PIN at request time remain the controls.
        if (netScaled > cfg.maxPerTxScaled) return skip('above-per-tx-limit');
        const dayStart = new Date();
        dayStart.setUTCHours(0, 0, 0, 0);
        const todayAgg = await this.prisma.withdrawalRequest.aggregate({
          where: { userId: wd.userId, status: 'COMPLETED', processedAt: { gte: dayStart } },
          _sum: { netUserAmount: true },
        });
        const todayScaled = todayAgg?._sum?.netUserAmount
          ? parseNonNegativeUsdt4(todayAgg._sum.netUserAmount.toString())
          : 0n;
        if (todayScaled + netScaled > cfg.dailyLimitScaled) {
          return skip('above-daily-limit');
        }
      }

      let txHash = wd.txHash?.trim().toLowerCase() || '';
      if (!txHash) {
        // Balance checks only gate a NEW broadcast. When resuming settlement
        // for an already-broadcast payout (retry tick), the funds have left
        // the wallet already and must not block receipt verification.
        const balances = await this.payoutSigner!.getBalances();
        if (Number(balances.usdt) < Number(netStr)) {
          return skip('hot-wallet-insufficient-usdt');
        }
        if (Number(balances.bnb) <= 0) {
          return skip('hot-wallet-insufficient-bnb');
        }

        const sent = await this.payoutSigner!.sendUsdtPayout({
          toAddress: wd.toAddress,
          amountUsdt: netStr,
        });
        txHash = sent.txHash.toLowerCase();
        await this.prisma.withdrawalRequest.update({
          where: { id: wd.id },
          data: { txHash },
        });
      }

      if (this.bscVerifier && this.settingsService) {
        const rpcUrl = (await this.settingsService.getSetting('BSC_RPC_URL'))?.trim();
        if (rpcUrl) {
          try {
            const chainId = await this.settingsService.getNumberSetting(
              'BSC_CHAIN_ID',
              RIXOS_SAFETY_DEFAULTS.BSC_CHAIN_ID,
            );
            const contract =
              (await this.settingsService.getSetting('USDT_CONTRACT_ADDRESS')) ??
              RIXOS_SAFETY_DEFAULTS.USDT_CONTRACT_ADDRESS;
            await this.bscVerifier.verifyPayoutTransfer({
              rpcUrl,
              expectedChainId: chainId,
              usdtContractAddress: contract,
              txHash,
              expectedToAddress: wd.toAddress,
              expectedAmountUsdt: netStr,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (/receipt not found/i.test(msg)) {
              return { skipped: false, pendingConfirmation: true, txHash };
            }
            this.logger.warn(`Auto payout verification failed for ${withdrawalId}: ${msg}`);
            return { skipped: true, reason: 'verification-failed', txHash };
          }
        }
      }

      const settlement = await this.approveWithdrawal({
        withdrawalId: wd.id,
        adminId: actorId,
        txHash,
      });
      return { skipped: false, txHash, settlement };
    } catch (err) {
      this.logger.warn(
        `Auto payout failed for ${withdrawalId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { skipped: true, reason: 'auto-payout-error' };
    } finally {
      this.autoPayoutInFlight.delete(withdrawalId);
    }
  }

  /**
   * Settles a PENDING withdrawal:
   * - 90% Member Receives (HOT_WALLET)
   * - 5% Leadership Champion Pool (CHAMPION_POOL + ChampionPoolContribution)
   * - 5% Company/System Fee (COMPANY_FEE)
   */
  async approveWithdrawal(params: {
    withdrawalId: string;
    adminId: string;
    txHash?: string;
    autoPayout?: boolean;
    now?: Date;
  }) {
    assertRealMoneyEnabled();
    const now = params.now ?? new Date();
    const normalizedTxHash = params.txHash?.trim().toLowerCase() ?? '';

    // Admin-triggered auto-send: server signs/broadcasts from the payout hot
    // wallet, verifies the receipt, then settles through the manual path.
    if (!normalizedTxHash && params.autoPayout) {
      const auto = await this.processAutoPayout(params.withdrawalId, params.adminId, {
        adminInitiated: true,
      });
      if (auto.settlement) return auto.settlement as never;
      if (auto.pendingConfirmation) {
        throw new BadRequestException(
          `Payout sent (${auto.txHash}), waiting for on-chain confirmation.`,
        );
      }
      throw new BadRequestException(
        `Auto payout is not available for this withdrawal (${auto.reason ?? 'unavailable'}). Send the payout manually and approve with its transaction hash.`,
      );
    }

    // Optional on-chain proof check (only when verifier + RPC are configured):
    // a recorded hash must be a real USDT payout to this member for the net amount.
    if (this.bscVerifier && this.settingsService && normalizedTxHash) {
      const existingWd = await this.prisma.withdrawalRequest.findUnique({
        where: { id: params.withdrawalId },
      });
      if (existingWd && existingWd.status === 'PENDING') {
        const rpcUrl = (await this.settingsService.getSetting('BSC_RPC_URL'))?.trim();
        if (rpcUrl) {
          const chainId = await this.settingsService.getNumberSetting('BSC_CHAIN_ID', RIXOS_SAFETY_DEFAULTS.BSC_CHAIN_ID);
          const contract =
            (await this.settingsService.getSetting('USDT_CONTRACT_ADDRESS')) ??
            RIXOS_SAFETY_DEFAULTS.USDT_CONTRACT_ADDRESS;
          await this.bscVerifier.verifyPayoutTransfer({
            rpcUrl,
            expectedChainId: chainId,
            usdtContractAddress: contract,
            txHash: normalizedTxHash,
            expectedToAddress: existingWd.toAddress,
            expectedAmountUsdt: existingWd.netUserAmount.toString(),
          });
        } else {
          this.logger.warn('BSC_RPC_URL not configured; withdrawal payout verified by format + duplicate check only.');
        }
      }
    }

    return runSerializableWithRetry(this.prisma, async (tx) => {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "WithdrawalRequest" WHERE id = ${params.withdrawalId} FOR UPDATE`;
      }

      const wd = await tx.withdrawalRequest.findUnique({
        where: { id: params.withdrawalId },
      });
      if (!wd) {
        throw new NotFoundException(`WithdrawalRequest ${params.withdrawalId} not found.`);
      }
      if (wd.status === 'COMPLETED') {
        return { deduplicated: true, withdrawal: wd };
      }
      if (wd.status !== 'PENDING') {
        throw new ConflictException(`Cannot approve withdrawal in status ${wd.status}.`);
      }

      // Manual payout proof: a valid, unused BSC txHash is required before
      // this withdrawal may be marked COMPLETED.
      if (!/^0x[0-9a-f]{64}$/.test(normalizedTxHash)) {
        throw new BadRequestException(
          'A valid BSC transaction hash (0x + 64 hex chars) is required. Send the USDT payout from the company wallet first, then approve with its transaction hash.',
        );
      }
      const duplicateTx = await tx.withdrawalRequest.findFirst({
        where: { txHash: normalizedTxHash, NOT: { id: wd.id } },
        select: { id: true },
      });
      if (duplicateTx) {
        throw new ConflictException('Transaction hash already recorded for another withdrawal.');
      }

      const grossStr = formatUsdt4(parsePositiveUsdt4(wd.grossAmount.toString()));
      const netStr = formatUsdt4(parsePositiveUsdt4(wd.netUserAmount.toString()));
      const companyStr = formatUsdt4(parsePositiveUsdt4(wd.companyFee.toString()));
      const poolStr = formatUsdt4(parsePositiveUsdt4(wd.poolFee.toString()));

      await this.doubleEntryService.recordBatch(
        {
          batchType: 'WITHDRAWAL_SETTLEMENT',
          referenceType: 'WITHDRAWAL_REQUEST',
          referenceId: wd.id,
          idempotencyKey: `wd:settle:${wd.id}`,
          actorId: params.adminId,
          reason: `Settle withdrawal ${wd.id}: 90% (${netStr}) / 5% Pool (${poolStr}) / 5% Fee (${companyStr})`,
          entries: [
            { debitAccount: 'TREASURY:WITHDRAWAL_ESCROW', amount: grossStr },
            { creditAccount: 'TREASURY:HOT_WALLET', amount: netStr },
            { creditAccount: 'TREASURY:COMPANY_FEE', amount: companyStr },
            { creditAccount: 'TREASURY:CHAMPION_POOL', amount: poolStr },
          ],
        },
        tx,
      );

      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:WITHDRAWAL_ESCROW' },
        update: { balance: { decrement: grossStr } },
        create: { accountKey: 'TREASURY:WITHDRAWAL_ESCROW', balance: '0.0000' },
      });
      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:HOT_WALLET' },
        update: { balance: { increment: netStr } },
        create: { accountKey: 'TREASURY:HOT_WALLET', balance: netStr },
      });
      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:COMPANY_FEE' },
        update: { balance: { increment: companyStr } },
        create: { accountKey: 'TREASURY:COMPANY_FEE', balance: companyStr },
      });
      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:CHAMPION_POOL' },
        update: { balance: { increment: poolStr } },
        create: { accountKey: 'TREASURY:CHAMPION_POOL', balance: poolStr },
      });

      const poolResult = await this.championPoolService.recordWithdrawalContribution(
        {
          withdrawalId: wd.id,
          poolFeeUsdt: poolStr,
          idempotencyKey: `pool-contrib:${wd.id}`,
          now,
        },
        tx,
      );

      // Withdrawn counters: increment ONCE here, only on the PENDING ->
      // COMPLETED transition (COMPLETED dedup returns above, REJECTED
      // refunds never reach settlement). The earning-sourced portion is
      // derived from the WITHDRAWAL_HOLD batch debits recorded at request
      // time (all buckets except MAIN_USDT), so it stays exact even for
      // requests created before this counter existed.
      const EARNING_WALLET_ACCOUNTS = new Set([
        'PERSONAL_ROI',
        'DIRECT_LEVEL',
        'DIFFERENTIAL',
        'SAME_RANK_EXTRA',
        'REWARD_POOL',
      ]);
      let earningWithdrawnScaled = 0n;
      const holdBatch =
        typeof tx.doubleEntryBatch?.findUnique === 'function'
          ? await tx.doubleEntryBatch.findUnique({
              where: { idempotencyKey: `wd:hold:${wd.idempotencyKey}` },
              include: { entries: true },
            })
          : null;
      for (const entry of holdBatch?.entries ?? []) {
        const account = entry.debitAccount ?? '';
        const bucket = account.slice(account.lastIndexOf(':') + 1);
        if (EARNING_WALLET_ACCOUNTS.has(bucket)) {
          earningWithdrawnScaled += parseNonNegativeUsdt4(entry.amount.toString());
        }
      }
      const grossScaled = parsePositiveUsdt4(grossStr);
      if (earningWithdrawnScaled > grossScaled) {
        earningWithdrawnScaled = grossScaled;
      }
      const earningWithdrawnStr = formatUsdt4(earningWithdrawnScaled);

      if (typeof tx.wallet?.update === 'function') {
        await tx.wallet.update({
          where: { userId: wd.userId },
          data: {
            totalWithdrawn: { increment: grossStr },
            ...(earningWithdrawnScaled > 0n
              ? { earningWithdrawn: { increment: earningWithdrawnStr } }
              : {}),
          } as never,
        });
      }

      const updated = await tx.withdrawalRequest.update({
        where: { id: wd.id },
        data: {
          status: 'COMPLETED',
          txHash: normalizedTxHash,
          reviewedByAdminId: params.adminId,
          processedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.adminId,
          action: 'WITHDRAWAL_APPROVED_90_5_5',
          targetType: 'WithdrawalRequest',
          targetId: wd.id,
          afterState: {
            grossAmount: grossStr,
            netUserAmount: netStr,
            companyFee: companyStr,
            poolFee: poolStr,
            totalWithdrawnIncrement: grossStr,
            earningWithdrawnIncrement: earningWithdrawnStr,
            txHash: normalizedTxHash,
            toAddress: wd.toAddress,
          },
          reason: `Approved withdrawal ${wd.id} with 5% Champion Pool contribution`,
        },
      });

      return { deduplicated: false, withdrawal: updated, poolResult };
    });
  }

  /**
   * Admin-only withdrawal rejection & full escrow refund:
   * - Refunds 100% of escrow-held grossAmount back to member's Wallet.mainUsdtBalance
   * - Records balanced DoubleEntryBatch (WITHDRAWAL_REFUND)
   * - Prevents double refunds / double processing via FOR UPDATE + status check
   * - Records rejection reason and admin identity in AuditLog
   * - Does NOT contribute to Champion Pool
   */
  async rejectWithdrawal(params: {
    withdrawalId: string;
    adminId: string;
    reason: string;
    now?: Date;
  }) {
    const cleanReason = params.reason?.trim();
    if (!params.withdrawalId?.trim() || !params.adminId?.trim() || !cleanReason) {
      throw new BadRequestException('withdrawalId, adminId, and rejection reason are required.');
    }

    const now = params.now ?? new Date();

    return runSerializableWithRetry(this.prisma, async (tx) => {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "WithdrawalRequest" WHERE id = ${params.withdrawalId} FOR UPDATE`;
      }

      const wd = await tx.withdrawalRequest.findUnique({
        where: { id: params.withdrawalId },
      });
      if (!wd) {
        throw new NotFoundException(`WithdrawalRequest ${params.withdrawalId} not found.`);
      }
      if (wd.status === 'REJECTED') {
        return { deduplicated: true, withdrawal: wd };
      }
      if (wd.status !== 'PENDING') {
        throw new ConflictException(`Cannot reject withdrawal in status ${wd.status}.`);
      }

      const grossStr = formatUsdt4(parsePositiveUsdt4(wd.grossAmount.toString()));

      await this.doubleEntryService.recordBatch(
        {
          batchType: 'WITHDRAWAL_REFUND',
          referenceType: 'WITHDRAWAL_REQUEST',
          referenceId: wd.id,
          idempotencyKey: `wd:refund:${wd.id}`,
          actorId: params.adminId,
          reason: `Reject withdrawal ${wd.id} and refund ${grossStr} USDT from escrow: ${cleanReason}`,
          entries: [
            { debitAccount: 'TREASURY:WITHDRAWAL_ESCROW', amount: grossStr },
            { creditAccount: `WALLET:${wd.userId}:MAIN_USDT`, amount: grossStr },
          ],
        },
        tx,
      );

      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:WITHDRAWAL_ESCROW' },
        update: { balance: { decrement: grossStr } },
        create: { accountKey: 'TREASURY:WITHDRAWAL_ESCROW', balance: '0.0000' },
      });

      await tx.wallet.update({
        where: { userId: wd.userId },
        data: { mainUsdtBalance: { increment: grossStr } },
      });

      const updated = await tx.withdrawalRequest.update({
        where: { id: wd.id },
        data: {
          status: 'REJECTED',
          reviewedByAdminId: params.adminId,
          processedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.adminId,
          action: 'WITHDRAWAL_REJECTED',
          targetType: 'WithdrawalRequest',
          targetId: wd.id,
          beforeState: { status: wd.status, grossAmount: grossStr },
          afterState: { status: 'REJECTED', refundedAmountUsdt: grossStr },
          reason: cleanReason,
        },
      });

      return { deduplicated: false, withdrawal: updated, refundedAmountUsdt: grossStr };
    });
  }

  async listMemberWithdrawals(userId: string) {
    return this.prisma.withdrawalRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async listAdminWithdrawals(status?: TxStatus) {
    return this.prisma.withdrawalRequest.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        user: { select: { username: true, referralCode: true, email: true } },
      },
    });
  }
}
