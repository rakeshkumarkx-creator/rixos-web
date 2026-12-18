import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';

const DIRECT_REFERRAL_BPS = 500n; // 5.00%

export function computeDirectReferralAmount4(packageAmountUsdt: string): string {
  const pkgScaled = parsePositiveUsdt4(packageAmountUsdt);
  const directScaled = (pkgScaled * DIRECT_REFERRAL_BPS) / 10_000n;
  return formatUsdt4(directScaled);
}

@Injectable()
export class DirectIncomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  /**
   * Credits 5% Direct Referral Income to the sponsor when a direct member
   * activates or upgrades a package (calculated on qualifying USDT amount).
   */
  async creditDirectOnActivation(
    params: {
      memberPackageId: string;
      downlineUserId: string;
      packageAmountUsdt: string;
      actorId: string;
    },
    existingTx?: Prisma.TransactionClient,
  ) {
    if (!params.memberPackageId?.trim() || !params.downlineUserId?.trim()) {
      throw new BadRequestException('memberPackageId and downlineUserId are required.');
    }

    const client = existingTx ?? this.prisma;
    const downline = await client.user.findUnique({
      where: { id: params.downlineUserId },
      select: { id: true, sponsorId: true },
    });

    if (!downline?.sponsorId) {
      return { skipped: true, reason: 'No sponsor' };
    }

    const sponsor = await client.user.findUnique({
      where: { id: downline.sponsorId },
      select: { id: true, isActive: true, activeDirectCount: true },
    });
    if (!sponsor || !sponsor.isActive) {
      return { skipped: true, reason: 'Sponsor inactive or not found' };
    }

    const directAmountStr = computeDirectReferralAmount4(params.packageAmountUsdt);
    const lockKey = `direct:${params.memberPackageId}`;

    const capResult = await this.cappingService.applyIncomeWithCap(
      {
        userId: sponsor.id,
        uplineId: sponsor.id,
        downlineId: params.downlineUserId,
        memberPackageId: params.memberPackageId,
        incomeType: 'DIRECT_REFERRAL',
        targetWalletField: 'directLevelWallet',
        requestedAmountUsdt: directAmountStr,
        lockKey,
        actorId: params.actorId,
        reason: `5% Direct Referral from ${params.downlineUserId} package ${params.memberPackageId}`,
      },
      existingTx,
    );

    return {
      skipped: false,
      sponsorId: sponsor.id,
      requestedUsdt: directAmountStr,
      capResult,
    };
  }
}
