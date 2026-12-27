import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { normalizePhone } from '../auth/phone';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { getDifferentialRankDef } from '../differential-income/differential-income.service';
import { unlockedGenerationLevels } from '../generation-income/generation-income.service';
import { CappingService, parseNonNegativeUsdt4 } from '../packages/capping.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
    @Optional() private readonly settingsService?: SystemSettingsService,
  ) {}

  async updateMyProfile(
    userId: string,
    input: { username?: string; email?: string; bep20WalletAddress?: string | null; phone?: string | null; gender?: string | null },
  ) {
    const data: { username?: string; email?: string; bep20WalletAddress?: string | null; phone?: string | null; gender?: string | null } = {};

    if (input.username !== undefined) {
      const username = input.username.trim();
      if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
        throw new BadRequestException('Username must be 3-30 characters (letters, numbers, underscore).');
      }
      const clash = await this.prisma.user.findFirst({
        where: { username, NOT: { id: userId } },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Username already taken.');
      data.username = username;
    }

    if (input.email !== undefined) {
      const email = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('Invalid email address.');
      }
      const clash = await this.prisma.user.findFirst({
        where: { email, NOT: { id: userId } },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Email already taken.');
      data.email = email;
    }

    if (input.bep20WalletAddress !== undefined) {
      const wallet = input.bep20WalletAddress?.trim() || null;
      if (wallet && !/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
        throw new BadRequestException('Invalid BEP-20 wallet address.');
      }
      if (wallet) {
        // One wallet can be bound to only one account, otherwise incoming
        // deposit scans cannot tell which member a payment belongs to.
        const clash = await this.prisma.user.findFirst({
          where: {
            bep20WalletAddress: { equals: wallet, mode: 'insensitive' },
            NOT: { id: userId },
          },
          select: { id: true },
        });
        if (clash) {
          throw new BadRequestException('This wallet is already linked to another account.');
        }
      }
      data.bep20WalletAddress = wallet;
    }

    if (input.phone !== undefined) {
      const rawPhone = input.phone?.trim() || null;
      if (!rawPhone) {
        data.phone = null;
      } else {
        const normalized = normalizePhone(rawPhone);
        if (!normalized) {
          throw new BadRequestException('Invalid mobile number.');
        }
        const clash = await this.prisma.user.findFirst({
          where: { phone: normalized, NOT: { id: userId } },
          select: { id: true },
        });
        if (clash) throw new BadRequestException('Mobile number already taken.');
        data.phone = normalized;
      }
    }

    if (input.gender !== undefined) {
      const g = input.gender?.trim().toUpperCase();
      data.gender = g === 'MALE' || g === 'FEMALE' ? g : null;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        username: true,
        email: true,
        phone: true,
        gender: true,
        profilePhotoUrl: true,
        bep20WalletAddress: true,
        referralCode: true,
      },
    });
    return updated;
  }

  async updateMyPhoto(userId: string, photoDataUrl: string) {
    const value = photoDataUrl?.trim() ?? '';
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(value)) {
      throw new BadRequestException('Profile photo must be a PNG, JPG or WEBP image.');
    }
    if (value.length > 700_000) {
      throw new BadRequestException('Profile photo is too large (max about 512 KB).');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { profilePhotoUrl: value },
      select: { id: true, username: true, profilePhotoUrl: true },
    });
    return updated;
  }

  async getMemberOverview(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        referralCode: true,
        sponsorId: true,
        bep20WalletAddress: true,
        phone: true,
        profilePhotoUrl: true,
        isActive: true,
        isWorking: true,
        activeDirectCount: true,
        differentialRankId: true,
        createdAt: true,
        gender: true,
      },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found.`);
    }

    const [capSummary, directs] = await Promise.all([
      this.cappingService.getMemberCapSummary(userId),
      this.prisma.user.findMany({
        where: { sponsorId: userId },
        select: {
          id: true,
          username: true,
          referralCode: true,
          placementSide: true,
          placementParentId: true,
          isActive: true,
          isWorking: true,
          activeDirectCount: true,
          combinedInvestmentUsdt: true,
          differentialRankId: true,
          createdAt: true,
          gender: true,
          profilePhotoUrl: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const rankInfo = getDifferentialRankDef(user.differentialRankId);

    const [announcementBanner, promoBannerImageUrl] = await Promise.all([
      this.settingsService?.getSetting('MEMBER_ANNOUNCEMENT_BANNER').catch(() => null) ?? null,
      this.settingsService?.getSetting('PROMO_BANNER_IMAGE_URL').catch(() => null) ?? null,
    ]);

    return {
      user: {
        ...user,
        unlockedGenerationLevels: unlockedGenerationLevels(user.activeDirectCount),
        rankName: rankInfo?.name ?? null,
        rankDifferentialPct: rankInfo?.roiSlabPct ?? 0,
      },
      capSummary,
      announcementBanner,
      promoBannerImageUrl,
      directs: directs.map((d) => ({
        ...d,
        combinedInvestmentUsdt: d.combinedInvestmentUsdt.toString(),
      })),
    };
  }

  /**
   * Breadth-first downline tree up to 21 generation levels.
   * Capped at 1000 nodes for bounded response size; `truncated` flags overflow.
   */
  async getTeamTree(userId: string) {
    const root = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, activeDirectCount: true },
    });
    if (!root) {
      throw new NotFoundException(`User ${userId} not found.`);
    }

    const MAX_NODES = 1000;
    const visited = new Set<string>([userId]);
    const levels: Array<{
      level: number;
      count: number;
      combinedInvestmentUsdt: string;
      members: Array<Record<string, unknown>>;
    }> = [];
    let frontier: string[] = [userId];
    let totalMembers = 0;
    let truncated = false;

    for (let level = 1; level <= 21; level += 1) {
      if (frontier.length === 0) break;
      const members = await this.prisma.user.findMany({
        where: { sponsorId: { in: frontier } },
        select: {
          id: true,
          username: true,
          referralCode: true,
          sponsorId: true,
          placementSide: true,
          placementParentId: true,
          isActive: true,
          isWorking: true,
          activeDirectCount: true,
          combinedInvestmentUsdt: true,
          differentialRankId: true,
          createdAt: true,
          gender: true,
          profilePhotoUrl: true,
          packages: { where: { status: 'ACTIVE' }, select: { amountUsdt: true } },
        },
        orderBy: { createdAt: 'asc' },
      });
      const fresh = members.filter((m) => !visited.has(m.id));
      for (const m of fresh) visited.add(m.id);
      if (fresh.length === 0) break;

      let levelCombined = 0n;
      const capped = fresh.slice(0, Math.max(0, MAX_NODES - totalMembers));
      if (capped.length < fresh.length) truncated = true;
      for (const m of capped) {
        levelCombined += parseNonNegativeUsdt4(m.combinedInvestmentUsdt);
      }
      totalMembers += capped.length;
      levels.push({
        level,
        count: capped.length,
        combinedInvestmentUsdt: formatUsdt4(levelCombined),
        members: capped.map((m) => {
          const activePackageUsdt = (m.packages ?? []).reduce(
            (acc, pkg) => acc + parseNonNegativeUsdt4(pkg.amountUsdt.toString()),
            0n,
          );
          return {
            id: m.id,
            username: m.username,
            referralCode: m.referralCode,
            sponsorId: m.sponsorId,
            placementSide: m.placementSide,
            placementParentId: m.placementParentId,
            isActive: m.isActive,
            isWorking: m.isWorking,
            activeDirectCount: m.activeDirectCount,
            combinedInvestmentUsdt: m.combinedInvestmentUsdt.toString(),
            differentialRankId: m.differentialRankId,
            createdAt: m.createdAt,
            gender: m.gender,
            profilePhotoUrl: m.profilePhotoUrl,
            rankName: getDifferentialRankDef(m.differentialRankId)?.name ?? null,
            // Investment-active (has an ACTIVE package) — distinct from
            // login-active (isActive). Team UI badges/cards use this.
            hasActivePackage: (m.packages ?? []).length > 0,
            activePackageUsdt: formatUsdt4(activePackageUsdt),
          };
        }),
      });
      if (totalMembers >= MAX_NODES) {
        truncated = true;
        break;
      }
      frontier = capped.map((m) => m.id);
    }

    return {
      rootUserId: userId,
      activeDirectCount: root.activeDirectCount,
      unlockedGenerationLevels: unlockedGenerationLevels(root.activeDirectCount),
      totalMembers,
      truncated,
      levels,
    };
  }
}
